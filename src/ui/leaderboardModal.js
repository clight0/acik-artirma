import {
  claimPermanentName,
  fetchLeaderboard,
  formatPlayDuration,
  formatWeekLabel,
  getLivePendingSeconds,
  getSavedPlayerProfile,
  getUtcWeekIndex,
  renamePermanentName,
  syncOwnPlayerProfile,
} from '../services/leaderboard.js';
import { escapeHtml, ICONS } from './icons.js';

function getRankBadge(rank) {
  if (rank === 1) return `<span class="lb-rank is-gold">1</span>`;
  if (rank === 2) return `<span class="lb-rank is-silver">2</span>`;
  if (rank === 3) return `<span class="lb-rank is-bronze">3</span>`;
  return `<span class="lb-rank">${rank}</span>`;
}

export function openLeaderboardModal({ initialTab = 'all', onProfileChanged } = {}) {
  document.getElementById('leaderboard-backdrop')?.remove();

  let activeTab = initialTab === 'weekly' ? 'weekly' : 'all';
  let profile = getSavedPlayerProfile();
  let renameOpen = false;
  let entries = [];
  let loading = true;
  let feedback = { text: '', isError: false };
  let listError = '';

  const backdrop = document.createElement('div');
  backdrop.id = 'leaderboard-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'lb-modal-title');

  backdrop.innerHTML = `
    <div class="modal-card community-modal-card lb-modal-card">
      <header class="board-header">
        <div class="board-header-meta">
          <div class="board-header-title-row">
            <h2 id="lb-modal-title" class="board-title">Sıralama</h2>
            <span class="comm-status-pill is-online" id="lb-week-pill">${escapeHtml(formatWeekLabel())}</span>
          </div>
          <p class="board-sub">Oyunda en çok vakit geçirenler</p>
        </div>
        <div class="board-header-actions">
          <button type="button" id="lb-refresh-btn" class="icon-btn icon-btn-sm" aria-label="Yenile" title="Yenile">
            ${ICONS.refresh}
          </button>
          <button type="button" id="lb-close-btn" class="icon-btn icon-btn-sm" aria-label="Kapat" title="Kapat">
            ${ICONS.close}
          </button>
        </div>
      </header>

      <div id="lb-profile-slot"></div>

      <div class="lb-tabs" role="tablist" aria-label="Sıralama dönemi">
        <button type="button" class="lb-tab ${activeTab === 'all' ? 'is-active' : ''}" data-lb-tab="all">
          Tüm Zamanlar
        </button>
        <button type="button" class="lb-tab ${activeTab === 'weekly' ? 'is-active' : ''}" data-lb-tab="weekly">
          Haftalık
        </button>
      </div>

      <div class="lb-list" id="lb-list"></div>
    </div>
  `;

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);

  const profileSlot = backdrop.querySelector('#lb-profile-slot');
  const listEl = backdrop.querySelector('#lb-list');
  const weekPill = backdrop.querySelector('#lb-week-pill');

  const renderProfileSlot = () => {
    if (!profileSlot) return;
    const fbHtml = feedback.text
      ? `<div class="admin-feedback ${feedback.isError ? 'err' : 'ok'}">${escapeHtml(feedback.text)}</div>`
      : '';

    if (!profile) {
      profileSlot.innerHTML = `
        <form id="lb-claim-form" class="admin-panel-box lb-claim-box">
          <div class="lb-claim-title">
            ${ICONS.crown}
            <span>Kalıcı Oyuncu Adını Seç</span>
          </div>
          <p class="lb-claim-desc">
            Hesap veya şifre gerekmez! Bu isim sadece sana özel ayrılır ve sohbetle sıralamada görünür. Daha sonra yalnızca <strong>1 kere</strong> değiştirebilirsin.
          </p>
          <div class="lb-claim-row">
            <input
              type="text"
              id="lb-name-input"
              class="board-input"
              placeholder="Ör. Ahmet_1907"
              minlength="3"
              maxlength="16"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="submit" id="lb-claim-btn" class="btn-mini-gold lb-claim-btn">Al</button>
          </div>
          ${fbHtml}
        </form>
      `;

      profileSlot.querySelector('#lb-claim-form')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const input = profileSlot.querySelector('#lb-name-input');
        const btn = profileSlot.querySelector('#lb-claim-btn');
        if (!input || !btn) return;
        btn.disabled = true;
        btn.textContent = '...';
        const res = await claimPermanentName(input.value);
        if (!document.body.contains(backdrop)) return;
        if (res.ok && res.profile) {
          profile = res.profile;
          feedback = { text: `"${profile.displayName}" ismi sana ayrıldı! Süren sayılıyor.`, isError: false };
          onProfileChanged?.(profile);
          renderProfileSlot();
          loadList();
        } else {
          feedback = { text: res.error || 'İsim alınamadı.', isError: true };
          renderProfileSlot();
        }
      });
      return;
    }

    const currentWeek = getUtcWeekIndex();
    const pending = getLivePendingSeconds();
    const myTotal = profile.totalSeconds + pending;
    const myWeekly = (profile.weekIndex === currentWeek ? profile.weeklySeconds : 0) + pending;
    const myRankIdx = entries.findIndex((e) => e.uid === profile.uid);
    const myRankText = myRankIdx >= 0 ? `#${myRankIdx + 1}` : '—';
    const canRename = profile.nameChangesLeft > 0;

    profileSlot.innerHTML = `
      <div class="lb-me-card">
        <div class="lb-me-top">
          <div class="lb-me-identity">
            <span class="lb-me-name">${escapeHtml(profile.displayName)}</span>
            <span class="lb-me-rank">${myRankText}</span>
          </div>
          ${
            canRename
              ? `<button type="button" id="lb-toggle-rename" class="board-admin-toggle">İsmi Değiştir (1 hak)</button>`
              : `<span class="lb-locked-pill">${ICONS.lock}<span>İsim kilitli</span></span>`
          }
        </div>
        <div class="lb-me-stats">
          <div class="lb-me-stat">
            <small>Toplam</small>
            <strong>${escapeHtml(formatPlayDuration(myTotal))}</strong>
          </div>
          <div class="lb-me-stat">
            <small>Bu Hafta</small>
            <strong>${escapeHtml(formatPlayDuration(myWeekly))}</strong>
          </div>
        </div>
        ${
          canRename && renameOpen
            ? `
          <form id="lb-rename-form" class="lb-rename-form">
            <input
              type="text"
              id="lb-rename-input"
              class="board-input"
              placeholder="Yeni oyuncu adın (son hakkın!)"
              minlength="3"
              maxlength="16"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="submit" id="lb-rename-btn" class="btn-mini-gold lb-claim-btn">Kaydet</button>
          </form>
        `
            : ''
        }
        ${fbHtml}
      </div>
    `;

    profileSlot.querySelector('#lb-toggle-rename')?.addEventListener('click', () => {
      renameOpen = !renameOpen;
      feedback = { text: '', isError: false };
      renderProfileSlot();
    });

    profileSlot.querySelector('#lb-rename-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const input = profileSlot.querySelector('#lb-rename-input');
      const btn = profileSlot.querySelector('#lb-rename-btn');
      if (!input || !btn) return;
      btn.disabled = true;
      btn.textContent = '...';
      const res = await renamePermanentName(input.value);
      if (!document.body.contains(backdrop)) return;
      if (res.ok && res.profile) {
        profile = res.profile;
        renameOpen = false;
        feedback = { text: `İsmin "${profile.displayName}" olarak güncellendi ve kilitlendi.`, isError: false };
        onProfileChanged?.(profile);
        renderProfileSlot();
        loadList();
      } else {
        feedback = { text: res.error || 'İsim değiştirilemedi.', isError: true };
        renderProfileSlot();
      }
    });
  };

  const renderList = () => {
    if (!listEl) return;
    if (loading) {
      listEl.innerHTML = `<div class="board-empty">Sıralama yükleniyor...</div>`;
      return;
    }
    if (listError) {
      listEl.innerHTML = `<div class="board-empty">${escapeHtml(listError)}</div>`;
      return;
    }
    if (!entries.length) {
      listEl.innerHTML = `<div class="board-empty">Bu dönemde henüz kayıt yok. İlk sıraya sen yerleş!</div>`;
      return;
    }

    const myUid = profile?.uid || '';
    listEl.innerHTML = entries
      .map((entry, idx) => {
        const rank = idx + 1;
        const isMe = Boolean(myUid && entry.uid === myUid);
        const sec = activeTab === 'weekly' ? entry.weeklySeconds : entry.totalSeconds;
        return `
          <div class="lb-row ${isMe ? 'is-me' : ''} ${rank <= 3 ? `is-top-${rank}` : ''}">
            ${getRankBadge(rank)}
            <span class="lb-row-name">${escapeHtml(entry.displayName)}${isMe ? ' <small>(Sen)</small>' : ''}</span>
            <span class="lb-row-time">${escapeHtml(formatPlayDuration(sec))}</span>
          </div>
        `;
      })
      .join('');
  };

  const loadList = async () => {
    const refreshBtn = backdrop.querySelector('#lb-refresh-btn');
    refreshBtn?.classList.add('is-spinning');
    loading = true;
    listError = '';
    renderList();

    try {
      const [synced, res] = await Promise.all([
        syncOwnPlayerProfile(),
        fetchLeaderboard(activeTab),
      ]);
      if (!document.body.contains(backdrop)) return;
      if (synced) {
        profile = synced;
      }
      if (weekPill && res.weekIndex !== undefined) {
        weekPill.textContent = formatWeekLabel(res.weekIndex);
      }
      if (res.ok) {
        entries = res.entries;
        listError = '';
      } else {
        entries = [];
        listError = res.error || 'Sıralama yüklenemedi.';
      }
    } finally {
      loading = false;
      refreshBtn?.classList.remove('is-spinning');
      if (document.body.contains(backdrop)) {
        renderProfileSlot();
        renderList();
      }
    }
  };

  backdrop.querySelector('#lb-close-btn')?.addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#lb-refresh-btn')?.addEventListener('click', loadList);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) backdrop.remove();
  });

  backdrop.querySelectorAll('[data-lb-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.lbTab === 'weekly' ? 'weekly' : 'all';
      if (next === activeTab) return;
      activeTab = next;
      backdrop.querySelectorAll('[data-lb-tab]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.lbTab === activeTab);
      });
      loadList();
    });
  });

  renderProfileSlot();
  renderList();
  loadList();
}
