import {
  clearAdminToken,
  deleteAdminMessage,
  fetchAnnouncementsWithPolicy,
  getAdminToken,
  markMessagesSeen,
  normalizeUpdatePolicy,
  publishAdminMessage,
  saveAdminUpdatePolicy,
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

export function openMessageBoardModal({
  initialMessages = null,
  initialUpdatePolicy = null,
  latestReleaseVersion = '',
  onMessagesChanged,
  onPolicyChanged,
} = {}) {
  const existing = document.getElementById('message-board-backdrop');
  if (existing) existing.remove();

  let messages = Array.isArray(initialMessages) ? [...initialMessages] : [];
  let updatePolicy = normalizeUpdatePolicy(initialUpdatePolicy);
  let adminExpanded = false;
  let adminFeedback = { text: '', isError: false };
  let updateFeedback = { text: '', isError: false };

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
            <input type="checkbox" id="admin-msg-popup" checked />
            <span>Girişte pop-up olarak göster</span>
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

        <div style="border-top:1px solid var(--line);margin-top:12px;padding-top:12px;display:flex;flex-direction:column;gap:8px;">
          <div class="admin-panel-head">
            <span class="admin-panel-title">${ICONS.download}<span>Güncelleme Bildirimi</span></span>
            <span style="font-size:11px;font-weight:700;color:${updatePolicy.enabled ? 'var(--emerald-bright)' : 'var(--ink-muted)'};">
              ${updatePolicy.enabled ? `Açık · v${escapeHtml(updatePolicy.version)}${updatePolicy.mandatory ? ' (Zorunlu)' : ''}` : 'Kapalı'}
            </span>
          </div>
          <p class="admin-helper-text" style="margin:0;">
            Otomatik güncelleme bildirimi kapalıdır. Sadece buradan açtığınız sürüm için oyunculara güncelleme penceresi gösterilir.
          </p>
          <input
            type="text"
            id="admin-upd-version"
            class="board-input"
            placeholder="Sürüm (ör. ${escapeHtml(latestReleaseVersion || '3.0.3')})"
            value="${escapeHtml(updatePolicy.version || latestReleaseVersion || '')}"
            maxlength="24"
          />
          <input
            type="text"
            id="admin-upd-note"
            class="board-input"
            placeholder="Kısa güncelleme notu (isteğe bağlı)"
            value="${escapeHtml(updatePolicy.note || '')}"
            maxlength="140"
          />
          <label class="admin-check">
            <input type="checkbox" id="admin-upd-mandatory" ${updatePolicy.mandatory ? 'checked' : ''} />
            <span>Zorunlu güncelleme olsun (kapatılamaz)</span>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" id="admin-upd-enable-btn" class="btn-primary" style="padding:10px 8px;font-size:12px;">
              <span>Bildirimi Aç</span>
            </button>
            <button type="button" id="admin-upd-disable-btn" class="btn-secondary" style="padding:10px 8px;font-size:12px;">
              <span>Bildirimi Kapat</span>
            </button>
          </div>
          ${
            updateFeedback.text
              ? `<div class="admin-feedback ${updateFeedback.isError ? 'err' : 'ok'}">${escapeHtml(updateFeedback.text)}</div>`
              : ''
          }
        </div>
      </div>
    `;

    section.querySelector('#admin-logout-btn')?.addEventListener('click', () => {
      clearAdminToken();
      adminFeedback = { text: '', isError: false };
      updateFeedback = { text: '', isError: false };
      renderAdminSection();
      renderMessagesList();
    });

    section.querySelector('#admin-upd-enable-btn')?.addEventListener('click', async () => {
      const verEl = section.querySelector('#admin-upd-version');
      const noteEl = section.querySelector('#admin-upd-note');
      const mandEl = section.querySelector('#admin-upd-mandatory');
      const btn = section.querySelector('#admin-upd-enable-btn');
      if (!btn) return;
      btn.disabled = true;
      btn.textContent = 'Kaydediliyor...';
      const res = await saveAdminUpdatePolicy({
        enabled: true,
        version: verEl?.value || latestReleaseVersion || '',
        mandatory: Boolean(mandEl?.checked),
        note: noteEl?.value || '',
      });
      if (res.ok) {
        updatePolicy = res.updatePolicy;
        onPolicyChanged?.(updatePolicy);
        updateFeedback = {
          text: `v${updatePolicy.version} güncelleme bildirimi açıldı!`,
          isError: false,
        };
      } else {
        updateFeedback = { text: res.error || 'Kaydedilemedi.', isError: true };
      }
      renderAdminSection();
    });

    section.querySelector('#admin-upd-disable-btn')?.addEventListener('click', async () => {
      const btn = section.querySelector('#admin-upd-disable-btn');
      if (!btn) return;
      btn.disabled = true;
      btn.textContent = 'Kapatılıyor...';
      const res = await saveAdminUpdatePolicy({
        enabled: false,
        version: updatePolicy.version || latestReleaseVersion || '',
        mandatory: false,
        note: '',
      });
      if (res.ok) {
        updatePolicy = res.updatePolicy;
        onPolicyChanged?.(updatePolicy);
        updateFeedback = { text: 'Güncelleme bildirimi kapatıldı.', isError: false };
      } else {
        updateFeedback = { text: res.error || 'Kapatılamadı.', isError: true };
      }
      renderAdminSection();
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
      const bundle = await fetchAnnouncementsWithPolicy();
      if (!document.body.contains(backdrop)) return;
      messages = bundle.messages;
      updatePolicy = bundle.updatePolicy;
      markMessagesSeen(messages);
      onMessagesChanged?.(messages);
      onPolicyChanged?.(updatePolicy);
      renderMessagesList();
      if (adminExpanded) renderAdminSection();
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

export function openAdminMessagePopup(msg, { onOpenBoard, onClose } = {}) {
  if (!msg || !msg.id) return;
  document.getElementById('admin-popup-backdrop')?.remove();

  const meta = CATEGORY_META[msg.category] || CATEGORY_META.duyuru;
  const dateLabel = formatTrDate(msg.createdAt);

  const backdrop = document.createElement('div');
  backdrop.id = 'admin-popup-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'admin-popup-title');

  backdrop.innerHTML = `
    <div class="modal-card admin-popup-card">
      <div class="admin-popup-badge-row">
        <span class="admin-popup-icon">${ICONS.megaphone}</span>
        <span class="board-cat-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
        <span class="admin-popup-author">${escapeHtml(msg.author || 'Admin')}${dateLabel ? ` · ${escapeHtml(dateLabel)}` : ''}</span>
      </div>
      <h2 id="admin-popup-title" class="admin-popup-title">${escapeHtml(msg.title)}</h2>
      ${msg.body ? `<p class="admin-popup-body">${escapeHtml(msg.body)}</p>` : ''}
      <div class="admin-popup-actions">
        <button type="button" id="admin-popup-board-btn" class="btn-secondary admin-popup-btn">
          Tüm Duyurular
        </button>
        <button type="button" id="admin-popup-ok-btn" class="btn-primary admin-popup-btn">
          Tamam
        </button>
      </div>
    </div>
  `;

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);

  const dismiss = (openFullBoard = false) => {
    markMessagesSeen([msg]);
    backdrop.remove();
    onClose?.();
    if (openFullBoard) {
      onOpenBoard?.();
    }
  };

  backdrop.querySelector('#admin-popup-ok-btn')?.addEventListener('click', () => dismiss(false));
  backdrop.querySelector('#admin-popup-board-btn')?.addEventListener('click', () => dismiss(true));
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) dismiss(false);
  });
}
