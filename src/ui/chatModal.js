import {
  fetchChatHistory,
  getClientId,
  getCurrentAuthUid,
  loadCachedChatMessages,
  sendChatMessage,
  subscribeChatStream,
} from '../services/community.js';
import { getSavedPlayerProfile } from '../services/leaderboard.js';
import { escapeHtml, ICONS } from './icons.js';

const QUICK_EMOJIS = ['🔥', '😂', '👏', '⚽', '🏆', '💎', '😮', '💀'];

function formatTime(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export function openChatModal({ onRequireUsername } = {}) {
  const existing = document.getElementById('community-chat-backdrop');
  if (existing) existing.remove();

  const myClientId = getClientId();
  const permanentProfile = getSavedPlayerProfile();
  let messages = loadCachedChatMessages();
  let online = false;
  let lastSendAt = 0;
  let unsubscribe = () => {};

  const backdrop = document.createElement('div');
  backdrop.id = 'community-chat-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'chat-modal-title');

  backdrop.innerHTML = `
    <div class="modal-card community-modal-card chat-modal-card">
      <header class="board-header">
        <div class="board-header-meta">
          <div class="board-header-title-row">
            <h2 id="chat-modal-title" class="board-title">Genel Sohbet</h2>
            <span id="chat-status-pill" class="comm-status-pill">Bağlanıyor...</span>
          </div>
          <p class="board-sub">Tüm oyuncularla anlık sohbet</p>
        </div>
        <div class="board-header-actions">
          <button type="button" id="refresh-chat-btn" class="icon-btn icon-btn-sm" aria-label="Yenile" title="Yenile">
            ${ICONS.refresh}
          </button>
          <button type="button" id="close-chat-btn" class="icon-btn icon-btn-sm" aria-label="Kapat" title="Kapat">
            ${ICONS.close}
          </button>
        </div>
      </header>

      <div class="comm-nick-bar">
        <label for="chat-nick-input" class="comm-nick-label">Oyuncu Adın:</label>
        <input
          type="text"
          id="chat-nick-input"
          class="board-input comm-nick-input"
          placeholder="Kullanıcı adı gerekli"
          maxlength="24"
          value="${escapeHtml(permanentProfile?.displayName || '')}"
          readonly
          title="Kalıcı oyuncu adın Sıralama ekranından yönetilir"
        />
      </div>

      <div class="chat-messages-area" id="chat-messages-area"></div>
      <div id="chat-feedback" role="alert"></div>

      <div class="chat-emoji-row" aria-label="Hızlı emoji">
        ${QUICK_EMOJIS.map(
          (em) => `<button type="button" class="chat-emoji-btn" data-chat-emoji="${em}">${em}</button>`
        ).join('')}
      </div>

      <form class="chat-composer" id="chat-composer">
        <input
          type="text"
          id="chat-msg-input"
          class="board-input chat-msg-input"
          placeholder="Mesajını yaz..."
          maxlength="400"
          autocomplete="off"
        />
        <button type="submit" id="chat-send-btn" class="chat-send-btn" aria-label="Gönder">
          ${ICONS.send}
        </button>
      </form>
    </div>
  `;

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);

  const areaEl = backdrop.querySelector('#chat-messages-area');
  const feedbackEl = backdrop.querySelector('#chat-feedback');
  const statusEl = backdrop.querySelector('#chat-status-pill');
  const nickInput = backdrop.querySelector('#chat-nick-input');
  const msgInput = backdrop.querySelector('#chat-msg-input');
  const sendBtn = backdrop.querySelector('#chat-send-btn');

  const setFeedback = (text = '', isError = false) => {
    if (!feedbackEl) return;
    feedbackEl.innerHTML = text
      ? `<div class="admin-feedback ${isError ? 'err' : 'ok'}">${escapeHtml(text)}</div>`
      : '';
  };

  const updateStatus = (isLive) => {
    online = Boolean(isLive);
    if (!statusEl) return;
    statusEl.textContent = online ? 'Canlı' : 'Bağlantı yok';
    statusEl.classList.toggle('is-online', online);
  };

  const renderMessages = (scrollToBottom = true) => {
    if (!areaEl) return;
    if (!messages.length) {
      areaEl.innerHTML = `<div class="board-empty">Henüz mesaj yok. İlk mesajı sen yaz!</div>`;
      return;
    }
    const myUid = getCurrentAuthUid();
    areaEl.innerHTML = messages
      .map((m) => {
        const isMine = m.clientId === myClientId || Boolean(myUid && m.uid && m.uid === myUid);
        return `
          <div class="chat-bubble ${isMine ? 'is-mine' : 'is-other'}">
            <div class="chat-bubble-meta">
              <span class="chat-bubble-author">${escapeHtml(m.author || 'Oyuncu')}</span>
              <span class="chat-bubble-time">${escapeHtml(formatTime(m.createdAt))}</span>
            </div>
            <div class="chat-bubble-text">${escapeHtml(m.text)}</div>
          </div>
        `;
      })
      .join('');
    if (scrollToBottom) {
      areaEl.scrollTop = areaEl.scrollHeight;
    }
  };

  const close = () => {
    unsubscribe();
    backdrop.remove();
  };

  const refresh = async () => {
    const refreshBtn = backdrop.querySelector('#refresh-chat-btn');
    refreshBtn?.classList.add('is-spinning');
    try {
      const res = await fetchChatHistory();
      if (!document.body.contains(backdrop)) return;
      messages = res.messages;
      updateStatus(res.online);
      if (res.online) setFeedback('');
      renderMessages(true);
    } finally {
      refreshBtn?.classList.remove('is-spinning');
    }
  };

  backdrop.querySelector('#close-chat-btn')?.addEventListener('click', close);
  backdrop.querySelector('#refresh-chat-btn')?.addEventListener('click', refresh);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });

  backdrop.querySelectorAll('[data-chat-emoji]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!msgInput) return;
      msgInput.value = `${msgInput.value}${btn.dataset.chatEmoji}`;
      msgInput.focus();
    });
  });

  backdrop.querySelector('#chat-composer')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!msgInput || !sendBtn) return;
    if (!getSavedPlayerProfile()?.displayName) {
      setFeedback('Sohbete yazmak için önce kalıcı bir kullanıcı adı almalısın.', true);
      onRequireUsername?.();
      return;
    }
    const text = msgInput.value.trim();
    if (!text) return;
    const now = Date.now();
    if (now - lastSendAt < 1200) return;
    lastSendAt = now;

    sendBtn.disabled = true;
    setFeedback('');
    const res = await sendChatMessage({ text });
    sendBtn.disabled = false;
    if (res.ok) {
      msgInput.value = '';
      messages = res.messages;
      updateStatus(res.online);
      renderMessages(true);
    } else if (res.code === 'USERNAME_REQUIRED') {
      setFeedback(res.error, true);
      onRequireUsername?.();
    } else {
      updateStatus(false);
      setFeedback(res.error || 'Mesaj gönderilemedi.', true);
    }
    msgInput.focus();
  });

  renderMessages(true);
  refresh();
  unsubscribe = subscribeChatStream(
    (_msg, merged) => {
      if (!document.body.contains(backdrop)) return;
      messages = merged;
      renderMessages(true);
    },
    (isLive) => {
      if (document.body.contains(backdrop)) updateStatus(isLive);
    }
  );
}
