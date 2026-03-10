# Workflow Automation — ChatGPT App

MCP server for ChatGPT Apps SDK. Brings Make.com, Zapier, and n8n into ChatGPT conversations.

## 12 Tools

| Platform | Tools |
|----------|-------|
| **Make.com** | `make_list_scenarios`, `make_get_scenario`, `make_run_scenario`, `make_scenario_logs`, `make_list_connections` |
| **Zapier** | `zapier_list_actions`, `zapier_execute_action` |
| **n8n** | `n8n_list_workflows`, `n8n_trigger_workflow`, `n8n_get_executions` |
| **Dashboard** | `show_dashboard` — interactive status widget |

## Setup

```bash
npm install
cp .env.example .env  # fill in API keys
npm start             # http://localhost:8787/mcp
```

## Connect to ChatGPT

1. Install [ngrok](https://ngrok.com) and expose:
   ```bash
   ngrok http 8787
   ```
2. In ChatGPT Settings > Developer Mode, create a Connector with your ngrok URL (`https://xxx.ngrok.app/mcp`)
3. Start a chat and add the connector — ChatGPT can now use your automation tools

## Test locally

```bash
npx @modelcontextprotocol/inspector@latest --server-url http://localhost:8787/mcp --transport http
```

## Env vars

| Variable | Required | Description |
|----------|----------|-------------|
| `MAKE_API_KEY` | For Make | Make.com API token |
| `MAKE_TEAM_ID` | For Make | Team ID |
| `MAKE_API_URL` | No | API base (default: `https://eu1.make.com/api/v2`) |
| `ZAPIER_NLA_API_KEY` | For Zapier | Zapier NLA API key |
| `N8N_API_KEY` | For n8n | n8n API key |
| `N8N_BASE_URL` | No | n8n instance URL (default: `http://localhost:5678`) |
| `PORT` | No | Server port (default: `8787`) |
