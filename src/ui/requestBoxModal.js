import { getAdminToken } from '../services/announcements.js';
import {
  backupRequestsToGitHub,
  fetchAllRequests,
  getLocalRequestStatuses,
  loadCachedRequests,
  setLocalRequestStatus,
  submitPlayerRequest,
} from '../services/community.js';
import { getSavedPlayerProfile } from '../services/leaderboard.js';
import { escapeHtml, ICONS } from './icons.js';

const REQUEST_CATS = {
  karakter: { label: 'Karakter / Oyuncu', cls: 'cat-etkinlik' },
  ozellik: { label: 'Yeni Özellik', cls: 'cat-guncelleme' },
  hata: { label: 'Hata Bildirimi', cls: 'cat-onemli' },
  diger: { label: 'Diğer', cls: 'cat-duyuru' },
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

export function openRequestBoxModal({ onRequireUsername } = {}) {
  const existing = document.getElementById('request-box-backdrop');
  if (existing) existing.remove();

  const permanentProfile = getSavedPlayerProfile();
  let requests = loadCachedRequests();
  let statuses = getLocalRequestStatuses();
  let feedback = { text: '', isError: false };
  let loadFailed = false;
  const isAdmin = Boolean(getAdminToken());

  const backdrop = document.createElement('div');
  backdrop.id = 'request-box-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'req-modal-title');

  backdrop.innerHTML = `
    <div class="modal-card community-modal-card request-modal-card">
      <header class="board-header">
        <div class="board-header-meta">
          <div class="board-header-title-row">
            <h2 id="req-modal-title" class="board-title">İstek Kutusu</h2>
            ${isAdmin ? `<span class="comm-status-pill is-online">Yönetici</span>` : ''}
          </div>
          <p class="board-sub">Oyuncu, karakter veya özellik önerini yaz</p>
        </div>
        <div class="board-header-actions">
          <button type="button" id="refresh-req-btn" class="icon-btn icon-btn-sm" aria-label="Yenile" title="Yenile">
            ${ICONS.refresh}
          </button>
          <button type="button" id="close-req-btn" class="icon-btn icon-btn-sm" aria-label="Kapat" title="Kapat">
            ${ICONS.close}
          </button>
        </div>
      </header>

      <div class="req-scroll-body">
        <form id="req-submit-form" class="admin-panel-box req-form-box">
          <div class="req-row-2">
            <select id="req-cat-select" class="board-select" aria-label="İstek türü">
              <option value="karakter">Karakter / Oyuncu</option>
              <option value="ozellik">Yeni Özellik</option>
              <option value="hata">Hata Bildirimi</option>
              <option value="diger">Diğer</option>
            </select>
            <input
              type="text"
              id="req-nick-input"
              class="board-input"
              placeholder="Kullanıcı adı gerekli"
              maxlength="24"
              value="${escapeHtml(permanentProfile?.displayName || '')}"
              readonly
              title="Kalıcı oyuncu adın Sıralama ekranından yönetilir"
            />
          </div>
          <input
            type="text"
            id="req-title-input"
            class="board-input"
            placeholder="Ne eklensin? (ör. Deadpool, Quaresma, yeni mod...)"
            maxlength="80"
          />
          <textarea
            id="req-body-input"
            class="board-textarea"
            placeholder="Detay veya açıklama (isteğe bağlı)..."
            rows="2"
            maxlength="500"
          ></textarea>
          <button type="submit" id="req-submit-btn" class="btn-primary admin-publish-btn">
            ${ICONS.send}
            <span>İsteği Gönder</span>
          </button>
          <div id="req-feedback"></div>
        </form>

        <div class="req-list-head">
          <span class="section-label" style="margin:0;">
            <span>Gelen İstekler (${requests.length})</span>
          </span>
          ${
            isAdmin
              ? `<button type="button" id="req-backup-btn" class="board-admin-toggle">GitHub'a Yedekle</button>`
              : ''
          }
        </div>
        <div class="board-messages-list req-list" id="req-list"></div>
      </div>
    </div>
  `;

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);

  const listEl = backdrop.querySelector('#req-list');
  const fbEl = backdrop.querySelector('#req-feedback');
  const headLabelEl = backdrop.querySelector('.req-list-head .section-label span');

  const renderFeedback = () => {
    if (!fbEl) return;
    fbEl.innerHTML = feedback.text
      ? `<div class="admin-feedback ${feedback.isError ? 'err' : 'ok'}">${escapeHtml(feedback.text)}</div>`
      : '';
  };

  const renderList = () => {
    if (headLabelEl) headLabelEl.textContent = `Gelen İstekler (${requests.length})`;
    if (!listEl) return;
    if (!requests.length) {
      listEl.innerHTML = loadFailed
        ? `<div class="board-empty">İstekler yüklenemedi. İnternet bağlantını kontrol edip yeniden dene.</div>`
        : `<div class="board-empty">Henüz istek yok. İlk öneriyi sen gönder!</div>`;
      return;
    }
    listEl.innerHTML = requests
      .map((req) => {
        const meta = REQUEST_CATS[req.category] || REQUEST_CATS.diger;
        const st = statuses[req.id] || '';
        return `
          <article class="board-msg-card req-card ${st === 'done' ? 'is-req-done' : ''}">
            <div class="board-msg-head">
              <div class="board-msg-badges">
                <span class="board-cat-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
                ${st === 'done' ? `<span class="board-pin-pill">Eklendi</span>` : ''}
              </div>
              <span class="board-msg-date">${escapeHtml(formatTrDate(req.createdAt))}</span>
            </div>
            <h3 class="board-msg-title">${escapeHtml(req.title)}</h3>
            ${req.body ? `<p class="board-msg-body">${escapeHtml(req.body)}</p>` : ''}
            <div class="req-card-foot">
              <span class="req-author">Gönderen: ${escapeHtml(req.author || 'Anonim')}</span>
              ${
                isAdmin
                  ? `<button type="button" class="req-done-btn" data-toggle-req-done="${escapeHtml(req.id)}">
                      ${st === 'done' ? 'Geri Al' : 'Eklendi İşaretle'}
                    </button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-toggle-req-done]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleReqDone;
        const next = statuses[id] === 'done' ? '' : 'done';
        statuses = setLocalRequestStatus(id, next);
        renderList();
      });
    });
  };

  const refresh = async () => {
    const refreshBtn = backdrop.querySelector('#refresh-req-btn');
    refreshBtn?.classList.add('is-spinning');
    try {
      const res = await fetchAllRequests();
      if (!document.body.contains(backdrop)) return;
      requests = res.requests;
      loadFailed = !res.online;
      renderList();
    } finally {
      refreshBtn?.classList.remove('is-spinning');
    }
  };

  backdrop.querySelector('#close-req-btn')?.addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#refresh-req-btn')?.addEventListener('click', refresh);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) backdrop.remove();
  });

  backdrop.querySelector('#req-backup-btn')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Yedekleniyor...';
    const res = await backupRequestsToGitHub(requests);
    btn.disabled = false;
    btn.textContent = "GitHub'a Yedekle";
    if (res.ok) {
      requests = res.requests;
      feedback = { text: 'Tüm istekler GitHub requests.json dosyasına yedeklendi!', isError: false };
      renderList();
    } else {
      feedback = { text: res.error || 'Yedeklenemedi.', isError: true };
    }
    renderFeedback();
  });

  backdrop.querySelector('#req-submit-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const catEl = backdrop.querySelector('#req-cat-select');
    const titleEl = backdrop.querySelector('#req-title-input');
    const bodyEl = backdrop.querySelector('#req-body-input');
    const btn = backdrop.querySelector('#req-submit-btn');
    if (!titleEl || !btn) return;

    if (!getSavedPlayerProfile()?.displayName) {
      feedback = { text: 'İstek göndermek için önce kalıcı bir kullanıcı adı almalısın.', isError: true };
      renderFeedback();
      onRequireUsername?.();
      return;
    }

    btn.disabled = true;
    const res = await submitPlayerRequest({
      category: catEl?.value || 'karakter',
      title: titleEl.value,
      body: bodyEl?.value || '',
    });
    btn.disabled = false;

    if (res.ok) {
      titleEl.value = '';
      if (bodyEl) bodyEl.value = '';
      requests = res.requests;
      loadFailed = false;
      feedback = {
        text: res.online
          ? 'İsteğin başarıyla gönderildi!'
          : 'İsteğin kaydedildi (çevrimdışı önbellekte).',
        isError: false,
      };
      renderList();
    } else if (res.code === 'USERNAME_REQUIRED') {
      feedback = { text: res.error, isError: true };
      onRequireUsername?.();
    } else {
      feedback = { text: res.error || 'İstek gönderilemedi.', isError: true };
    }
    renderFeedback();
  });

  renderList();
  refresh();
}
