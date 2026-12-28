import {
  clearAdminToken,
  deleteAdminMessage,
  fetchAnnouncements,
  getAdminToken,
  markMessagesSeen,
  publishAdminMessage,
  verifyAndSaveAdminToken,
} from '../services/announcements.js';
import { escapeHtml, ICONS } from './icons.js';

const CATEGORY_META = {
  duyuru: { label: 'Duyuru', cls: 'cat-duyuru' },
  guncelleme: { label: 'Güncelleme', cls: 'cat-guncelleme' },
  etkinlik: { label: 'Etkinlik', cls: 'cat-etkinlik' },
  onemli: { label: 'Önemli', cls: 'cat-onemli' },
};

function formatTrDate(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export function openMessageBoardModal({ initialMessages = null, onMessagesChanged } = {}) {
  const existing = document.getElementById('message-board-backdrop');
  if (existing) existing.remove();

  let messages = Array.isArray(initialMessages) ? [...initialMessages] : [];
  let adminExpanded = false;
  let adminFeedback = { text: '', isError: false };

  const backdrop = document.createElement('div');
  backdrop.id = 'message-board-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'board-modal-title');

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);

  const renderAdminSection = () => {
    const section = backdrop.querySelector('#board-admin-section');
    const toggleBtn = backdrop.querySelector('#toggle-admin-panel-btn');
    if (!section) return;

    const isAdmin = Boolean(getAdminToken());
    toggleBtn?.classList.toggle('is-admin-active', isAdmin);
    section.classList.toggle('hidden', !adminExpanded);

    if (!adminExpanded) return;

    if (!isAdmin) {
      section.innerHTML = `
        <div class="admin-panel-box">
          <div class="admin-panel-head">
            <span class="admin-panel-title">${ICONS.shield}<span>Yönetici Girişi</span></span>
          </div>
          <p class="admin-helper-text">
            Oyuncuların tamamına oyun içi mesaj göndermek için GitHub erişim anahtarınızı (Personal Access Token - Contents: Read &amp; Write) bir kez girin. Anahtar yalnızca bu cihazda saklanır.
          </p>
          <div class="admin-token-row">
            <input
              type="password"
              id="admin-token-input"
              class="board-input"
              placeholder="github_pat_..."
              autocomplete="off"
              spellcheck="false"
            />
            <button type="button" id="admin-login-btn" class="btn-mini-gold admin-login-btn">Giriş Yap</button>
          </div>
          ${
            adminFeedback.text
              ? `<div class="admin-feedback ${adminFeedback.isError ? 'err' : 'ok'}">${escapeHtml(adminFeedback.text)}</div>`
              : ''
          }
        </div>
      `;

      section.querySelector('#admin-login-btn')?.addEventListener('click', async () => {
        const input = section.querySelector('#admin-token-input');
        const btn = section.querySelector('#admin-login-btn');
        if (!input || !btn) return;
        btn.disabled = true;
        btn.textContent = '...';
        const res = await verifyAndSaveAdminToken(input.value);
        if (res.ok) {
          adminFeedback = { text: 'Yönetici girişi başarılı!', isError: false };
          renderAdminSection();
          renderMessagesList();
        } else {
          adminFeedback = { text: res.error || 'Giriş başarısız.', isError: true };
          renderAdminSection();
        }
      });
      return;
    }

    section.innerHTML = `
      <div class="admin-panel-box">
        <div class="admin-panel-head">
          <span class="admin-panel-title">${ICONS.shield}<span>Admin Mesaj Gönder</span></span>
          <button type="button" id="admin-logout-btn" class="admin-logout-btn">Çıkış</button>
        </div>
        <input
          type="text"
          id="admin-msg-title"
          class="board-input"
          placeholder="Başlık (ör. Yeni Turnuva Duyurusu)"
          maxlength="90"
        />
        <textarea
          id="admin-msg-body"
          class="board-textarea"
          placeholder="Oyunculara iletilecek mesajınızı yazın..."
          rows="3"
          maxlength="800"
        ></textarea>
        <div class="admin-options-row">
          <select id="admin-msg-category" class="board-select" aria-label="Kategori">
            <option value="duyuru">Duyuru</option>
            <option value="guncelleme">Güncelleme</option>
            <option value="etkinlik">Etkinlik</option>
            <option value="onemli">Önemli</option>
          </select>
          <label class="admin-check">
            <input type="checkbox" id="admin-msg-pinned" />
            <span>Üstte sabitle</span>
          </label>
          <label class="admin-check">
            <input type="checkbox" id="admin-msg-popup" />
            <span>Girişte otomatik aç</span>
          </label>
        </div>
        <button type="button" id="admin-publish-btn" class="btn-primary admin-publish-btn">
          ${ICONS.megaphone}
          <span>Tüm Oyunculara Gönder</span>
        </button>
        ${
          adminFeedback.text
            ? `<div class="admin-feedback ${adminFeedback.isError ? 'err' : 'ok'}">${escapeHtml(adminFeedback.text)}</div>`
            : ''
        }
      </div>
    `;

    section.querySelector('#admin-logout-btn')?.addEventListener('click', () => {
      clearAdminToken();
      adminFeedback = { text: '', isError: false };
      renderAdminSection();
      renderMessagesList();
    });

    section.querySelector('#admin-publish-btn')?.addEventListener('click', async () => {
      const titleEl = section.querySelector('#admin-msg-title');
      const bodyEl = section.querySelector('#admin-msg-body');
      const catEl = section.querySelector('#admin-msg-category');
      const pinEl = section.querySelector('#admin-msg-pinned');
      const popEl = section.querySelector('#admin-msg-popup');
      const btn = section.querySelector('#admin-publish-btn');
      if (!btn || !titleEl || !bodyEl) return;

      btn.disabled = true;
      btn.innerHTML = `${ICONS.megaphone}<span>Gönderiliyor...</span>`;

      const res = await publishAdminMessage({
        title: titleEl.value,
        body: bodyEl.value,
        category: catEl?.value || 'duyuru',
        pinned: Boolean(pinEl?.checked),
        showPopup: Boolean(popEl?.checked),
      });

      if (res.ok) {
        messages = res.messages;
        markMessagesSeen(messages);
        onMessagesChanged?.(messages);
        adminFeedback = { text: 'Mesaj tüm oyunculara yayınlandı!', isError: false };
        renderAdminSection();
        renderMessagesList();
      } else {
        adminFeedback = { text: res.error || 'Mesaj gönderilemedi.', isError: true };
        btn.disabled = false;
        btn.innerHTML = `${ICONS.megaphone}<span>Tüm Oyunculara Gönder</span>`;
        const oldFb = section.querySelector('.admin-feedback');
        if (oldFb) oldFb.remove();
        const fb = document.createElement('div');
        fb.className = 'admin-feedback err';
        fb.textContent = adminFeedback.text;
        section.querySelector('.admin-panel-box')?.appendChild(fb);
      }
    });
  };

  const renderMessagesList = () => {
    const listEl = backdrop.querySelector('#board-messages-list');
    if (!listEl) return;

    const isAdmin = Boolean(getAdminToken());
    if (!messages.length) {
      listEl.innerHTML = `
        <div class="board-empty">Henüz yayınlanmış bir duyuru bulunmuyor.</div>
      `;
      return;
    }

    listEl.innerHTML = messages
      .map((msg) => {
        const meta = CATEGORY_META[msg.category] || CATEGORY_META.duyuru;
        const dateStr = formatTrDate(msg.createdAt);
        return `
          <article class="board-msg-card ${msg.pinned ? 'is-pinned' : ''}" data-msg-id="${escapeHtml(msg.id)}">
            <div class="board-msg-head">
              <div class="board-msg-badges">
                <span class="board-cat-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
                ${msg.pinned ? `<span class="board-pin-pill">${ICONS.pin}<span>Sabit</span></span>` : ''}
              </div>
              <div class="board-msg-right">
                <span class="board-msg-date">${escapeHtml(dateStr)}</span>
                ${
                  isAdmin
                    ? `<button type="button" class="board-delete-btn" data-delete-msg="${escapeHtml(msg.id)}" aria-label="Mesajı sil" title="Sil">${ICONS.trash}</button>`
                    : ''
                }
              </div>
            </div>
            <h3 class="board-msg-title">${escapeHtml(msg.title)}</h3>
            <p class="board-msg-body">${escapeHtml(msg.body)}</p>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-delete-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteMsg;
        if (!id) return;
        btn.disabled = true;
        const res = await deleteAdminMessage(id);
        if (res.ok) {
          messages = res.messages;
          markMessagesSeen(messages);
          onMessagesChanged?.(messages);
          adminFeedback = { text: 'Mesaj silindi.', isError: false };
          renderAdminSection();
          renderMessagesList();
        } else {
          adminFeedback = { text: res.error || 'Silinemedi.', isError: true };
          btn.disabled = false;
          renderAdminSection();
        }
      });
    });
  };

  backdrop.innerHTML = `
    <div class="modal-card board-modal-card">
      <header class="board-modal-header">
        <div class="board-title-group">
          <div class="board-header-icon">${ICONS.megaphone}</div>
          <div>
            <h2 id="board-modal-title" class="modal-title board-title-sm">Mesaj Panosu</h2>
            <p class="board-sub">Admin Duyuruları</p>
          </div>
        </div>
        <div class="board-header-actions">
          <button type="button" id="refresh-board-btn" class="icon-btn icon-btn-sm" aria-label="Yenile" title="Yenile">
            ${ICONS.refresh}
          </button>
          <button type="button" id="toggle-admin-panel-btn" class="board-admin-toggle" aria-label="Yönetici paneli">
            ${ICONS.shield}
            <span>Yönetici</span>
          </button>
          <button type="button" id="close-board-btn" class="icon-btn icon-btn-sm" aria-label="Kapat" title="Kapat">
            ${ICONS.close}
          </button>
        </div>
      </header>

      <section id="board-admin-section" class="board-admin-section hidden"></section>

      <div class="board-messages-list" id="board-messages-list"></div>
    </div>
  `;

  if (messages.length > 0) {
    markMessagesSeen(messages);
    onMessagesChanged?.(messages);
  }
  renderAdminSection();
  renderMessagesList();

  const reloadMessages = async () => {
    const refreshBtn = backdrop.querySelector('#refresh-board-btn');
    refreshBtn?.classList.add('is-spinning');
    try {
      const latest = await fetchAnnouncements();
      if (!document.body.contains(backdrop)) return;
      messages = latest;
      markMessagesSeen(messages);
      onMessagesChanged?.(messages);
      renderMessagesList();
    } finally {
      refreshBtn?.classList.remove('is-spinning');
    }
  };

  backdrop.querySelector('#refresh-board-btn')?.addEventListener('click', reloadMessages);
  backdrop.querySelector('#toggle-admin-panel-btn')?.addEventListener('click', () => {
    adminExpanded = !adminExpanded;
    adminFeedback = { text: '', isError: false };
    renderAdminSection();
  });
  backdrop.querySelector('#close-board-btn')?.addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) backdrop.remove();
  });

  if (!initialMessages) {
    reloadMessages();
  }
}
