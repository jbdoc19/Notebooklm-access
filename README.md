# NotebookLM Access

A web application that lets you chat with your **Google NotebookLM** notebooks
by connecting to a NotebookLM
[MCP (Model Context Protocol)](https://modelcontextprotocol.io) server.

---

## Features

- 🔌 **MCP Client** — connects to any SSE-transport MCP server, including
  NotebookLM MCP servers
- 💬 **Chat Interface** — GitHub-style dark chat UI with typing indicator and
  code-block rendering
- 🤖 **OpenAI-powered** — uses OpenAI (configurable model) to understand your
  questions and call the right NotebookLM tools
- 🔄 **Agentic loop** — automatically executes tool calls and feeds results back
  to the model until a final answer is produced
- 💾 **Persistent settings** — MCP URL and model preference saved in
  `localStorage`

---

## Prerequisites

| Requirement | Notes |
|---|---|
| **Node.js ≥ 18** | Uses ES Modules (`"type": "module"`) |
| **OpenAI API key** | Entered in the web UI or set in `.env` |
| **NotebookLM MCP server** | Must expose an SSE endpoint (e.g. `http://localhost:8080/sse`) |

> **NotebookLM MCP Server options**
>
> Several community-built MCP servers expose NotebookLM functionality.
> Search for `notebooklm mcp server` on GitHub or check the
> [MCP Servers list](https://github.com/modelcontextprotocol/servers) for
> available implementations.

---

## Quick Start

```bash
# 1 — clone and install
git clone https://github.com/jbdoc19/Notebooklm-access.git
cd Notebooklm-access
npm install

# 2 — configure (optional — can also be set in the web UI)
cp .env.example .env
#   edit .env and set OPENAI_API_KEY and MCP_SERVER_URL

# 3 — start the server
npm start
# → http://localhost:3000
```

Open **http://localhost:3000** in your browser.

### First-time setup in the UI

1. **MCP Server URL** — enter the SSE endpoint of your NotebookLM MCP server
   (e.g. `http://localhost:8080/sse`) and click **Connect**.
2. **OpenAI API Key** — paste your `sk-…` key.
3. **Model** — choose the OpenAI model (default: `gpt-4o`).
4. Start chatting! The assistant will call NotebookLM tools automatically.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port the server listens on |
| `MCP_SERVER_URL` | *(none)* | Default MCP SSE endpoint |
| `OPENAI_API_KEY` | *(none)* | API key (can be overridden in the UI) |
| `OPENAI_MODEL` | `gpt-4o` | Default model |

Copy `.env.example` → `.env` to use these.

---

## Project Structure

```
.
├── server.js          # Express server + MCP client bridge
├── public/
│   ├── index.html     # Chat UI
│   ├── app.js         # Frontend logic
│   └── style.css      # Styles (dark GitHub-like theme)
├── .env.example       # Environment variable template
└── package.json
```

---

## Development

```bash
npm run dev   # starts server with --watch (auto-restarts on file changes)
```

---

## Architecture

```
Browser (public/)
   │  REST API (fetch)
   ▼
Express server (server.js)
   │  OpenAI Chat Completions API  (with tool definitions)
   ▼
OpenAI
   │  tool_calls
   ▼
MCP Client  ──SSE──►  NotebookLM MCP Server  ──►  Google NotebookLM
```
