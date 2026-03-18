import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import OpenAI from 'openai';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// ── MCP Client State ──────────────────────────────────────────────────────────

let mcpClient = null;
let mcpTools = [];

async function connectMCP(serverUrl) {
  if (mcpClient) {
    try {
      await mcpClient.close();
    } catch (closeErr) {
      // ignore close errors — the client may already be disconnected
    }
    mcpClient = null;
    mcpTools = [];
  }

  const transport = new SSEClientTransport(new URL(serverUrl));
  const client = new Client(
    { name: 'notebooklm-web-client', version: '1.0.0' },
    { capabilities: {} },
  );

  await client.connect(transport);
  mcpClient = client;

  const { tools } = await client.listTools();
  mcpTools = tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description ?? '',
      parameters: t.inputSchema ?? { type: 'object', properties: {} },
    },
  }));

  return { toolCount: mcpTools.length, tools: mcpTools.map((t) => t.function.name) };
}

// ── OpenAI Client ─────────────────────────────────────────────────────────────

function getOpenAI(apiKey) {
  return new OpenAI({ apiKey: apiKey || process.env.OPENAI_API_KEY });
}

// ── Routes ────────────────────────────────────────────────────────────────────

// Connect to an MCP server
app.post('/api/connect', async (req, res) => {
  const { serverUrl } = req.body;
  if (!serverUrl) {
    return res.status(400).json({ error: 'serverUrl is required' });
  }
  try {
    const info = await connectMCP(serverUrl);
    res.json({ success: true, ...info });
  } catch (err) {
    res.status(500).json({ error: `Failed to connect: ${err.message}` });
  }
});

// Disconnect from the MCP server
app.post('/api/disconnect', async (_req, res) => {
  if (mcpClient) {
    try {
      await mcpClient.close();
    } catch (closeErr) {
      // ignore close errors — the client may already be disconnected
    }
    mcpClient = null;
    mcpTools = [];
  }
  res.json({ success: true });
});

// Get current connection status and available tools
app.get('/api/status', (_req, res) => {
  res.json({
    connected: mcpClient !== null,
    tools: mcpTools.map((t) => ({
      name: t.function.name,
      description: t.function.description,
    })),
  });
});

// Chat endpoint — sends user messages to OpenAI with MCP tools
app.post('/api/chat', async (req, res) => {
  const { messages, apiKey, model } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  const resolvedApiKey = apiKey || process.env.OPENAI_API_KEY;
  if (!resolvedApiKey) {
    return res.status(400).json({ error: 'OpenAI API key is required' });
  }

  const openai = getOpenAI(resolvedApiKey);
  const resolvedModel = model || process.env.OPENAI_MODEL || 'gpt-4o';
  const tools = mcpClient ? mcpTools : undefined;

  try {
    // Agentic loop: keep calling OpenAI until no more tool calls are requested
    const conversationMessages = [...messages];
    let finalResponse = null;

    while (true) {
      const params = {
        model: resolvedModel,
        messages: conversationMessages,
      };
      if (tools && tools.length > 0) {
        params.tools = tools;
        params.tool_choice = 'auto';
      }

      const completion = await openai.chat.completions.create(params);
      const choice = completion.choices[0];

      if (choice.finish_reason === 'tool_calls' && choice.message.tool_calls) {
        conversationMessages.push(choice.message);

        // Execute each tool call via the MCP client
        for (const toolCall of choice.message.tool_calls) {
          let toolResult;
          try {
            const args = JSON.parse(toolCall.function.arguments || '{}');
            const result = await mcpClient.callTool({
              name: toolCall.function.name,
              arguments: args,
            });
            toolResult = JSON.stringify(result.content ?? result);
          } catch (err) {
            toolResult = JSON.stringify({ error: err.message });
          }

          conversationMessages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: toolResult,
          });
        }
        // Continue the loop so OpenAI can process the tool results
        continue;
      }

      finalResponse = choice.message.content;
      break;
    }

    res.json({ response: finalResponse, messages: conversationMessages });
  } catch (err) {
    res.status(500).json({ error: `Chat error: ${err.message}` });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`NotebookLM Access server running at http://localhost:${PORT}`);
  console.log('Configure your MCP server URL and OpenAI API key in the web interface.');
});
