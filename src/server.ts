/**
 * Workflow Automation — ChatGPT App MCP Server
 *
 * Exposes Make.com, Zapier, and n8n tools + dashboard widget to ChatGPT.
 * Uses SSE transport per OpenAI Apps SDK pattern.
 *
 * Usage:
 *   npm start                    # http://localhost:8787/mcp
 *   ngrok http 8787              # expose for ChatGPT
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL, fileURLToPath } from "node:url";

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  type CallToolRequest,
  type ListResourcesRequest,
  type ListToolsRequest,
  type ReadResourceRequest,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import * as svc from "./services.js";

// ---------------------------------------------------------------------------
// Widget HTML
// ---------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, "..", "assets");

function loadWidget(name: string): string {
  const p = path.join(ASSETS_DIR, `${name}.html`);
  if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  return `<div style="padding:16px;font-family:sans-serif">Widget "${name}" — build assets first.</div>`;
}

const WIDGET_URI = "ui://widget/workflow-dashboard.html";
const widgetHtml = loadWidget("workflow-dashboard");

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const tools: Tool[] = [
  // -- Make.com --
  {
    name: "make_list_scenarios",
    title: "List Make.com Scenarios",
    description: "List automation scenarios from Make.com. Returns id, name, isEnabled, scheduling.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max results (default 20)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
    _meta: { "openai/outputTemplate": WIDGET_URI },
  },
  {
    name: "make_get_scenario",
    title: "Get Make.com Scenario Details",
    description: "Get full details of a Make.com scenario by ID.",
    inputSchema: {
      type: "object",
      properties: {
        scenario_id: { type: "number", description: "Scenario ID" },
      },
      required: ["scenario_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "make_run_scenario",
    title: "Run Make.com Scenario",
    description: "Trigger a Make.com scenario. Optionally pass data payload.",
    inputSchema: {
      type: "object",
      properties: {
        scenario_id: { type: "number", description: "Scenario ID to run" },
        data: { type: "object", description: "Optional payload", additionalProperties: true },
      },
      required: ["scenario_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "make_scenario_logs",
    title: "Make.com Scenario Logs",
    description: "Get recent execution logs for a Make.com scenario.",
    inputSchema: {
      type: "object",
      properties: {
        scenario_id: { type: "number", description: "Scenario ID" },
        limit: { type: "number", description: "Max log entries (default 10)" },
      },
      required: ["scenario_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "make_list_connections",
    title: "List Make.com Connections",
    description: "List integration connections in Make.com.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max results (default 20)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },

  // -- Zapier --
  {
    name: "zapier_list_actions",
    title: "List Zapier Actions",
    description: "List all available Zapier NLA actions with IDs and descriptions.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
    _meta: { "openai/outputTemplate": WIDGET_URI },
  },
  {
    name: "zapier_execute_action",
    title: "Execute Zapier Action",
    description: "Execute a Zapier NLA action using natural language instructions.",
    inputSchema: {
      type: "object",
      properties: {
        action_id: { type: "string", description: "Zapier action ID" },
        instructions: { type: "string", description: "Natural language instruction" },
      },
      required: ["action_id", "instructions"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: false },
  },

  // -- n8n --
  {
    name: "n8n_list_workflows",
    title: "List n8n Workflows",
    description: "List workflows from n8n instance.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max results (default 20)" },
        active_only: { type: "boolean", description: "Only active workflows" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
    _meta: { "openai/outputTemplate": WIDGET_URI },
  },
  {
    name: "n8n_trigger_workflow",
    title: "Trigger n8n Workflow",
    description: "Trigger an n8n workflow via its webhook URL.",
    inputSchema: {
      type: "object",
      properties: {
        webhook_url: { type: "string", description: "Full n8n webhook URL" },
        payload: { type: "object", description: "JSON payload", additionalProperties: true },
      },
      required: ["webhook_url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: false },
  },
  {
    name: "n8n_get_executions",
    title: "Get n8n Executions",
    description: "Get recent n8n workflow executions.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max results (default 10)" },
        workflow_id: { type: "string", description: "Filter by workflow ID" },
        status: { type: "string", enum: ["success", "error", "waiting"] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },

  // -- Dashboard --
  {
    name: "show_dashboard",
    title: "Show Workflow Dashboard",
    description: "Show an interactive dashboard with Make.com, Zapier, and n8n status overview.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
    _meta: {
      "openai/outputTemplate": WIDGET_URI,
      "openai/toolInvocation/invoking": "Loading dashboard...",
      "openai/toolInvocation/invoked": "Dashboard ready.",
    },
  },
];

// ---------------------------------------------------------------------------
// Tool executor
// ---------------------------------------------------------------------------

async function executeTool(name: string, args: Record<string, unknown>) {
  try {
    switch (name) {
      // Make.com
      case "make_list_scenarios":
        return { data: await svc.makeListScenarios(args.limit as number) };
      case "make_get_scenario":
        return { data: await svc.makeGetScenario(args.scenario_id as number) };
      case "make_run_scenario":
        return { data: await svc.makeRunScenario(args.scenario_id as number, args.data as any) };
      case "make_scenario_logs":
        return { data: await svc.makeScenarioLogs(args.scenario_id as number, args.limit as number) };
      case "make_list_connections":
        return { data: await svc.makeListConnections(args.limit as number) };

      // Zapier
      case "zapier_list_actions":
        return { data: await svc.zapierListActions() };
      case "zapier_execute_action":
        return { data: await svc.zapierExecuteAction(args.action_id as string, args.instructions as string, args.params as any) };

      // n8n
      case "n8n_list_workflows":
        return { data: await svc.n8nListWorkflows(args.limit as number, args.active_only as boolean) };
      case "n8n_trigger_workflow":
        return { data: await svc.n8nTriggerWorkflow(args.webhook_url as string, args.payload as any) };
      case "n8n_get_executions":
        return { data: await svc.n8nGetExecutions(args.limit as number, args.workflow_id as string, args.status as string) };

      // Dashboard
      case "show_dashboard": {
        const status: Record<string, string> = {};
        status.make = process.env.MAKE_API_KEY ? "configured" : "not configured";
        status.zapier = process.env.ZAPIER_NLA_API_KEY ? "configured" : "not configured";
        status.n8n = process.env.N8N_API_KEY ? "configured" : "not configured";
        return { data: { services: status } };
      }

      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (e: any) {
    return { error: e.message ?? String(e) };
  }
}

// ---------------------------------------------------------------------------
// MCP Server factory
// ---------------------------------------------------------------------------

function createMcpServer(): Server {
  const server = new Server(
    { name: "workflow-automation", version: "1.0.0" },
    { capabilities: { resources: {}, tools: {} } },
  );

  // Resources — widget HTML
  server.setRequestHandler(ListResourcesRequestSchema, async (_req: ListResourcesRequest) => ({
    resources: [{
      uri: WIDGET_URI,
      name: "Workflow Dashboard",
      description: "Interactive dashboard for Make.com, Zapier, n8n",
      mimeType: "text/html+skybridge",
    }],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (req: ReadResourceRequest) => {
    if (req.params.uri !== WIDGET_URI) throw new Error(`Unknown resource: ${req.params.uri}`);
    return {
      contents: [{
        uri: WIDGET_URI,
        mimeType: "text/html+skybridge",
        text: widgetHtml,
      }],
    };
  });

  // Tools
  server.setRequestHandler(ListToolsRequestSchema, async (_req: ListToolsRequest) => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (req: CallToolRequest) => {
    const { name, arguments: args } = req.params;
    const result = await executeTool(name, args ?? {});

    if (result.error) {
      return {
        content: [{ type: "text" as const, text: `Error: ${result.error}` }],
        isError: true,
      };
    }

    return {
      content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }],
      structuredContent: result.data,
    };
  });

  return server;
}

// ---------------------------------------------------------------------------
// HTTP + SSE transport
// ---------------------------------------------------------------------------

type Session = { server: Server; transport: SSEServerTransport };
const sessions = new Map<string, Session>();

const SSE_PATH = "/mcp";
const POST_PATH = "/mcp/messages";

async function handleSse(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const server = createMcpServer();
  const transport = new SSEServerTransport(POST_PATH, res);
  const id = transport.sessionId;
  sessions.set(id, { server, transport });
  transport.onclose = async () => { sessions.delete(id); await server.close(); };
  transport.onerror = (err) => console.error("SSE error", err);
  try { await server.connect(transport); }
  catch (err) { sessions.delete(id); console.error("SSE connect failed", err); if (!res.headersSent) res.writeHead(500).end("SSE failed"); }
}

async function handlePost(req: IncomingMessage, res: ServerResponse, url: URL) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  const id = url.searchParams.get("sessionId");
  if (!id) { res.writeHead(400).end("Missing sessionId"); return; }
  const session = sessions.get(id);
  if (!session) { res.writeHead(404).end("Unknown session"); return; }
  try { await session.transport.handlePostMessage(req, res); }
  catch (err) { console.error("Post failed", err); if (!res.headersSent) res.writeHead(500).end("Failed"); }
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

const port = Number(process.env.PORT ?? 8787);

const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  if (!req.url) { res.writeHead(400).end("Missing URL"); return; }
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);

  // CORS preflight
  if (req.method === "OPTIONS" && (url.pathname === SSE_PATH || url.pathname === POST_PATH)) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
    });
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === SSE_PATH) { await handleSse(res); return; }
  if (req.method === "POST" && url.pathname === POST_PATH) { await handlePost(req, res, url); return; }

  // Health check
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      name: "workflow-automation",
      status: "ok",
      mcp: `http://localhost:${port}${SSE_PATH}`,
    }));
    return;
  }

  res.writeHead(404).end("Not Found");
});

httpServer.on("clientError", (err, socket) => {
  console.error("Client error", err);
  socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

httpServer.listen(port, () => {
  console.log(`Workflow Automation MCP server listening on http://localhost:${port}`);
  console.log(`  SSE stream: GET http://localhost:${port}${SSE_PATH}`);
  console.log(`  Messages:   POST http://localhost:${port}${POST_PATH}?sessionId=...`);
  console.log();
  console.log("Services:");
  console.log(`  Make.com: ${process.env.MAKE_API_KEY ? "configured" : "not configured"}`);
  console.log(`  Zapier:   ${process.env.ZAPIER_NLA_API_KEY ? "configured" : "not configured"}`);
  console.log(`  n8n:      ${process.env.N8N_API_KEY ? "configured" : "not configured"}`);
});
