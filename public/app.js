let activeConvId = null;

const conversationsList = document.getElementById('conversationsList');
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const promptInput = document.getElementById('promptInput');
const btnSubmit = document.getElementById('btnSubmit');
const btnNewChat = document.getElementById('btnNewChat');
const connectionStatus = document.getElementById('connectionStatus');
const statusText = document.getElementById('statusText');
const activeChatTitle = document.getElementById('activeChatTitle');
const activeChatId = document.getElementById('activeChatId');

// Configure marked with syntax highlighting
if (window.marked) {
  marked.setOptions({
    highlight: function(code, lang) {
      if (window.hljs && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return code;
    },
    breaks: true,
  });
}

// Auto-expand textarea
promptInput.addEventListener('input', function() {
  this.style.height = 'auto';
  this.style.height = Math.min(this.scrollHeight, 140) + 'px';
});

// Handle Enter to submit (Shift+Enter for newline)
promptInput.addEventListener('keydown', function(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.dispatchEvent(new Event('submit'));
  }
});

async function loadStatus() {
  try {
    const res = await fetch('/status');
    const data = await res.json();
    if (data.ready) {
      connectionStatus.className = 'status-indicator ready';
      statusText.textContent = 'Antigravity Connected';
      activeChatId.textContent = 'Session: ' + (data.conversation_id ? data.conversation_id.slice(0, 8) : 'Active');
    } else {
      connectionStatus.className = 'status-indicator';
      statusText.textContent = 'Waiting for IDE...';
    }
  } catch (_) {
    connectionStatus.className = 'status-indicator';
    statusText.textContent = 'Server Offline';
  }
}

async function loadConversations() {
  try {
    const res = await fetch('/conversations');
    const convs = await res.json();
    conversationsList.innerHTML = '';
    convs.forEach(c => {
      const div = document.createElement('div');
      div.className = 'conv-item' + (c.active ? ' active' : '');
      div.innerHTML = `
        <div class="conv-title">${escapeHtml(c.title)}</div>
        <div class="conv-time">${new Date(c.updatedAt).toLocaleDateString()} &bull; ${c.messageCount} msgs</div>
      `;
      div.onclick = () => switchConversation(c.id, c.title);
      conversationsList.appendChild(div);
      if (c.active && !activeConvId) {
        activeConvId = c.id;
        activeChatTitle.textContent = c.title;
      }
    });
  } catch (_) {}
}

async function switchConversation(id, title) {
  activeConvId = id;
  if (title) activeChatTitle.textContent = title;
  await fetch('/conversations/switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversation_id: id })
  });
  await loadConversations();
  await loadMessages();
}

btnNewChat.onclick = async () => {
  const res = await fetch('/conversations/new', { method: 'POST' });
  const data = await res.json();
  activeConvId = data.conversation_id;
  activeChatTitle.textContent = 'New Conversation';
  chatMessages.innerHTML = `
    <div class="welcome-card">
      <h3>✨ Fresh Conversation Started</h3>
      <p>Ask Antigravity to write code, review files, debug, or solve tasks.</p>
    </div>
  `;
  await loadConversations();
  promptInput.focus();
};

async function loadMessages() {
  if (!activeConvId) return;
  try {
    const res = await fetch(`/conversations/${activeConvId}/messages`);
    const msgs = await res.json();
    chatMessages.innerHTML = '';
    if (msgs.length === 0) {
      chatMessages.innerHTML = `
        <div class="welcome-card">
          <h3>Conversation Ready</h3>
          <p>No messages yet. Type your request below.</p>
        </div>
      `;
      return;
    }
    msgs.forEach(m => appendMessage(m.text, m.role));
  } catch (_) {}
}

function appendMessage(text, role) {
  const wrapper = document.createElement('div');
  wrapper.className = `msg-wrapper ${role}`;

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  if (role === 'assistant' && window.marked) {
    bubble.innerHTML = marked.parse(text);
  } else {
    bubble.textContent = text;
  }

  wrapper.appendChild(bubble);
  chatMessages.appendChild(wrapper);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return bubble;
}

function appendSystemMessage(text) {
  const div = document.createElement('div');
  div.className = 'msg-system';
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return div;
}

function escapeHtml(str) {
  return (str || '').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

chatForm.onsubmit = async (e) => {
  e.preventDefault();
  const text = promptInput.value.trim();
  if (!text) return;

  promptInput.value = '';
  promptInput.style.height = 'auto';
  btnSubmit.disabled = true;

  appendMessage(text, 'user');
  const thinkingNotice = appendSystemMessage('Antigravity is working...');

  try {
    const res = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text })
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let accumulated = '';
    let assistantBubble = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      accumulated += decoder.decode(value, { stream: true });
      if (!assistantBubble) {
        thinkingNotice.remove();
        const wrapper = document.createElement('div');
        wrapper.className = 'msg-wrapper assistant';
        assistantBubble = document.createElement('div');
        assistantBubble.className = 'msg-bubble';
        wrapper.appendChild(assistantBubble);
        chatMessages.appendChild(wrapper);
      }
      if (window.marked) {
        assistantBubble.innerHTML = marked.parse(accumulated);
      } else {
        assistantBubble.textContent = accumulated;
      }
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  } catch (err) {
    thinkingNotice.remove();
    appendSystemMessage('❌ Error: ' + err.message);
  } finally {
    btnSubmit.disabled = false;
    promptInput.focus();
    loadConversations();
  }
};

loadStatus();
loadConversations().then(loadMessages);
setInterval(loadStatus, 5000);
