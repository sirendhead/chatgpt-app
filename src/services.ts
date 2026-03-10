/**
 * Backend service clients for Make.com, Zapier, n8n.
 * Pure HTTP calls — no framework dependency.
 */

// ---------------------------------------------------------------------------
// Make.com
// ---------------------------------------------------------------------------

function makeHeaders(): Record<string, string> {
  const key = process.env.MAKE_API_KEY ?? "";
  if (!key) throw new Error("MAKE_API_KEY not set");
  return { Authorization: `Token ${key}` };
}

function makeBase(): string {
  return (process.env.MAKE_API_URL ?? "https://eu1.make.com/api/v2").replace(/\/+$/, "");
}

function makeTeamId(): string {
  const id = process.env.MAKE_TEAM_ID ?? "";
  if (!id) throw new Error("MAKE_TEAM_ID not set");
  return id;
}

export async function makeListScenarios(limit = 20, folderId?: number) {
  const url = new URL(`${makeBase()}/scenarios`);
  url.searchParams.set("teamId", makeTeamId());
  url.searchParams.set("pg[limit]", String(Math.min(limit, 100)));
  if (folderId) url.searchParams.set("folderId", String(folderId));

  const r = await fetch(url, { headers: makeHeaders() });
  if (!r.ok) throw new Error(`Make HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  const raw = d.scenarios ?? d.data ?? [];
  return (Array.isArray(raw) ? raw : []).map((s: any) => ({
    id: s.id, name: s.name, isEnabled: s.isEnabled,
    scheduling: s.scheduling, created: s.created,
  }));
}

export async function makeGetScenario(scenarioId: number) {
  const r = await fetch(`${makeBase()}/scenarios/${scenarioId}`, { headers: makeHeaders() });
  if (!r.ok) throw new Error(`Make HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  return d.scenario ?? d;
}

export async function makeRunScenario(scenarioId: number, data?: Record<string, unknown>) {
  const h = { ...makeHeaders(), "Content-Type": "application/json" };
  const r = await fetch(`${makeBase()}/scenarios/${scenarioId}/run`, {
    method: "POST", headers: h, body: data ? JSON.stringify(data) : undefined,
  });
  if (!r.ok) throw new Error(`Make HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  try { return await r.json(); } catch { return { response: (await r.text()).slice(0, 2000) }; }
}

export async function makeScenarioLogs(scenarioId: number, limit = 10) {
  const url = new URL(`${makeBase()}/scenarios/${scenarioId}/logs`);
  url.searchParams.set("pg[limit]", String(Math.min(limit, 100)));
  const r = await fetch(url, { headers: makeHeaders() });
  if (!r.ok) throw new Error(`Make HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  const raw = d.scenarioLogs ?? d.data ?? [];
  return (Array.isArray(raw) ? raw : []).map((l: any) => ({
    id: l.id, status: l.status, duration: l.duration,
    operations: l.operations, timestamp: l.timestamp ?? l.created,
  }));
}

export async function makeListConnections(limit = 20) {
  const url = new URL(`${makeBase()}/connections`);
  url.searchParams.set("teamId", makeTeamId());
  url.searchParams.set("pg[limit]", String(Math.min(limit, 100)));
  const r = await fetch(url, { headers: makeHeaders() });
  if (!r.ok) throw new Error(`Make HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  const raw = d.connections ?? d.data ?? [];
  return (Array.isArray(raw) ? raw : []).map((c: any) => ({
    id: c.id, name: c.name, accountName: c.accountName,
    accountType: c.accountType, status: c.status,
  }));
}

// ---------------------------------------------------------------------------
// Zapier NLA
// ---------------------------------------------------------------------------

const ZAPIER_BASE = "https://nla.zapier.com/api/v1";

function zapierHeaders(): Record<string, string> {
  const key = process.env.ZAPIER_NLA_API_KEY ?? "";
  if (!key) throw new Error("ZAPIER_NLA_API_KEY not set");
  return { "x-api-key": key };
}

export async function zapierListActions() {
  const r = await fetch(`${ZAPIER_BASE}/dynamic/exposed/`, { headers: zapierHeaders() });
  if (!r.ok) throw new Error(`Zapier HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  return (d.results ?? []).map((a: any) => ({
    id: a.id, description: a.description, params: a.params,
  }));
}

export async function zapierExecuteAction(actionId: string, instructions: string, params?: Record<string, unknown>) {
  const body: Record<string, unknown> = { instructions, ...params };
  const r = await fetch(`${ZAPIER_BASE}/dynamic/exposed/${actionId}/execute/`, {
    method: "POST", headers: { ...zapierHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Zapier HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  return { result: d.result ?? d, status: d.status ?? "success" };
}

// ---------------------------------------------------------------------------
// n8n
// ---------------------------------------------------------------------------

function n8nBase(): string {
  return (process.env.N8N_BASE_URL ?? "http://localhost:5678").replace(/\/+$/, "");
}

function n8nHeaders(): Record<string, string> {
  const key = process.env.N8N_API_KEY ?? "";
  if (!key) throw new Error("N8N_API_KEY not set");
  return { "X-N8N-API-KEY": key };
}

export async function n8nListWorkflows(limit = 20, activeOnly = false) {
  const url = new URL(`${n8nBase()}/api/v1/workflows`);
  url.searchParams.set("limit", String(Math.min(limit, 100)));
  if (activeOnly) url.searchParams.set("active", "true");
  const r = await fetch(url, { headers: n8nHeaders() });
  if (!r.ok) throw new Error(`n8n HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  const raw = d.data ?? d;
  return (Array.isArray(raw) ? raw : []).map((w: any) => ({
    id: w.id, name: w.name, active: w.active,
    createdAt: w.createdAt, updatedAt: w.updatedAt,
  }));
}

export async function n8nTriggerWorkflow(webhookUrl: string, payload?: Record<string, unknown>) {
  const r = await fetch(webhookUrl, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  if (!r.ok) throw new Error(`Webhook HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  try { return await r.json(); } catch { return { response: (await r.text()).slice(0, 2000) }; }
}

export async function n8nGetExecutions(limit = 10, workflowId?: string, status?: string) {
  const url = new URL(`${n8nBase()}/api/v1/executions`);
  url.searchParams.set("limit", String(Math.min(limit, 100)));
  if (workflowId) url.searchParams.set("workflowId", workflowId);
  if (status) url.searchParams.set("status", status);
  const r = await fetch(url, { headers: n8nHeaders() });
  if (!r.ok) throw new Error(`n8n HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const d = await r.json() as any;
  const raw = d.data ?? d;
  return (Array.isArray(raw) ? raw : []).map((ex: any) => ({
    id: ex.id, workflowId: ex.workflowId, status: ex.status,
    startedAt: ex.startedAt, stoppedAt: ex.stoppedAt, finished: ex.finished,
  }));
}
