/* global state */
const state = {
  connected: false,
  messages: [],    // OpenAI-format message history
  loading: false,
};

/* ── DOM refs ────────────────────────────────────────────────────────────── */
const mcpUrlInput      = document.getElementById('mcp-url');
const btnConnect       = document.getElementById('btn-connect');
const btnDisconnect    = document.getElementById('btn-disconnect');
const connectionStatus = document.getElementById('connection-status');
const openaiKeyInput   = document.getElementById('openai-key');
const openaiModelSel   = document.getElementById('openai-model');
const toolsSection     = document.getElementById('tools-section');
const toolsList        = document.getElementById('tools-list');
const messagesEl       = document.getElementById('messages');
const chatForm         = document.getElementById('chat-form');
const chatInput        = document.getElementById('chat-input');
const btnSend          = document.getElementById('btn-send');
const btnClear         = document.getElementById('btn-clear');

/* ── Persist settings in localStorage ───────────────────────────────────── */
function loadSettings() {
  mcpUrlInput.value     = localStorage.getItem('mcpUrl') || '';
  openaiKeyInput.value  = localStorage.getItem('openaiKey') || '';
  openaiModelSel.value  = localStorage.getItem('openaiModel') || 'gpt-4o';
}

function saveSettings() {
  localStorage.setItem('mcpUrl',      mcpUrlInput.value.trim());
  localStorage.setItem('openaiKey',   openaiKeyInput.value.trim());
  localStorage.setItem('openaiModel', openaiModelSel.value);
}

loadSettings();
[mcpUrlInput, openaiKeyInput, openaiModelSel].forEach((el) =>
  el.addEventListener('change', saveSettings),
);

/* ── Status badge ────────────────────────────────────────────────────────── */
function setStatus(status, label) {
  connectionStatus.className = `status-badge status-${status}`;
  connectionStatus.textContent = label;
}

/* ── MCP connect / disconnect ────────────────────────────────────────────── */
btnConnect.addEventListener('click', async () => {
  const url = mcpUrlInput.value.trim();
  if (!url) { showError('Please enter the MCP server URL.'); return; }

  setStatus('connecting', '● Connecting…');
  btnConnect.disabled = true;

  try {
    const res = await fetch('/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverUrl: url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Connection failed');

    state.connected = true;
    setStatus('connected', `● Connected (${data.toolCount} tool${data.toolCount !== 1 ? 's' : ''})`);
    btnConnect.disabled = false;
    btnDisconnect.disabled = false;
    renderTools(data.tools);
    saveSettings();
  } catch (err) {
    setStatus('disconnected', '● Disconnected');
    btnConnect.disabled = false;
    showError(err.message);
  }
});

btnDisconnect.addEventListener('click', async () => {
  await fetch('/api/disconnect', { method: 'POST' });
  state.connected = false;
  setStatus('disconnected', '● Disconnected');
  btnDisconnect.disabled = true;
  toolsSection.hidden = true;
  toolsList.innerHTML = '';
});

function renderTools(toolNames) {
  toolsList.innerHTML = '';
  if (!toolNames || toolNames.length === 0) {
    toolsSection.hidden = true;
    return;
  }
  toolNames.forEach((name) => {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(name)}</strong>`;
    toolsList.appendChild(li);
  });
  toolsSection.hidden = false;
}

/* ── Chat ────────────────────────────────────────────────────────────────── */
chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text || state.loading) return;

  const apiKey = openaiKeyInput.value.trim();
  if (!apiKey) { showError('Please enter your OpenAI API key.'); return; }

  chatInput.value = '';
  resizeTextarea();

  // Add user message to history
  state.messages.push({ role: 'user', content: text });
  appendMessage('user', text);
  const typingEl = appendTyping();

  state.loading = true;
  btnSend.disabled = true;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: state.messages,
        apiKey,
        model: openaiModelSel.value,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Chat request failed');

    // Sync full message history returned by server (includes tool calls)
    state.messages = data.messages;
    typingEl.remove();
    appendMessage('assistant', data.response);
  } catch (err) {
    typingEl.remove();
    showError(err.message);
  } finally {
    state.loading = false;
    btnSend.disabled = false;
    chatInput.focus();
  }
});

btnClear.addEventListener('click', () => {
  state.messages = [];
  messagesEl.innerHTML = '';
});

/* ── Auto-resize textarea ────────────────────────────────────────────────── */
chatInput.addEventListener('input', resizeTextarea);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

function resizeTextarea() {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 180)}px`;
}

/* ── Render helpers ──────────────────────────────────────────────────────── */
function appendMessage(role, content) {
  // Remove welcome message on first real message
  const welcome = messagesEl.querySelector('.welcome-message');
  if (welcome) welcome.remove();

  const div = document.createElement('div');
  div.className = `message ${role}`;
  div.innerHTML = `
    <div class="message-role">${role === 'user' ? 'You' : 'Assistant'}</div>
    <div class="message-content">${formatContent(content)}</div>
  `;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

function appendTyping() {
  const div = document.createElement('div');
  div.className = 'message assistant typing';
  div.innerHTML = `
    <div class="message-role">Assistant</div>
    <div class="message-content">
      <span class="dot"></span><span class="dot"></span><span class="dot"></span>
    </div>
  `;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

/** Very small markdown-ish formatter: code blocks and inline code */
function formatContent(text) {
  if (!text) return '';
  // Escape HTML first
  let html = escapeHtml(text);
  // Fenced code blocks ```lang\n...\n```
  html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
    return `<pre><code class="language-${escapeHtml(lang)}">${code}</code></pre>`;
  });
  // Inline code `...`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold **...**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return html;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ── Error toast ─────────────────────────────────────────────────────────── */
function showError(msg) {
  const existing = document.querySelector('.error-toast');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.className = 'error-toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

/* ── Check existing server status on load ────────────────────────────────── */
(async () => {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (data.connected) {
      state.connected = true;
      setStatus('connected', `● Connected (${data.tools.length} tool${data.tools.length !== 1 ? 's' : ''})`);
      btnDisconnect.disabled = false;
      renderTools(data.tools.map((t) => t.name));
    }
  } catch (statusErr) {
    // server not yet ready — ignore
  }
})();
