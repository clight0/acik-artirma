import { computeSquadStats } from '../game/engine.js';
import { fetchPortraitsBatch, getCachedPlayerPortrait } from '../services/sportsdb.js';
import { escapeHtml, formatTL, getInitials, ICONS } from './icons.js';

let activeBatchJob = null;

function shortName(fullName, isBattle = false) {
  const clean = (fullName || '').trim();
  if (isBattle) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0];
  return parts[parts.length - 1];
}

function buildRowsForPitch(squad, pack) {
  const matchType = pack?.matchType || 'football';
  const rows = [];
  const pushSplit = (list, labelEmpty) => {
    if (list.length === 0) {
      rows.push([{ empty: true, pos: labelEmpty }]);
    } else if (list.length <= 5) {
      rows.push(list);
    } else {
      const half = Math.ceil(list.length / 2);
      rows.push(list.slice(0, half));
      rows.push(list.slice(half));
    }
  };

  if (matchType === 'battle') {
    pushSplit(squad.filter((p) => p.pos === 'ATK'), 'ATK');
    pushSplit(squad.filter((p) => p.pos === 'MYS'), 'MYS');
    pushSplit(squad.filter((p) => p.pos === 'TEK'), 'TEK');
    pushSplit(squad.filter((p) => p.pos === 'TNK'), 'TNK');
    return rows;
  }

  if (matchType === 'basketball') {
    pushSplit(squad.filter((p) => p.pos === 'P'), 'P');
    pushSplit(squad.filter((p) => p.pos === 'UF' || p.pos === 'KF'), 'UF / KF');
    pushSplit(squad.filter((p) => p.pos === 'SG'), 'SG');
    pushSplit(squad.filter((p) => p.pos === 'OK'), 'OK');
    return rows;
  }

  if (matchType === 'esports') {
    pushSplit(squad.filter((p) => p.pos === 'ENT'), 'ENT');
    pushSplit(squad.filter((p) => p.pos === 'AWP' || p.pos === 'MID'), 'AWP / MID');
    pushSplit(squad.filter((p) => p.pos === 'IGL'), 'IGL');
    pushSplit(squad.filter((p) => p.pos === 'SUP'), 'SUP');
    return rows;
  }

  pushSplit(squad.filter((p) => p.pos === 'FOR'), 'FOR');
  pushSplit(squad.filter((p) => p.pos === 'ORT'), 'ORT');
  pushSplit(squad.filter((p) => p.pos === 'DEF'), 'DEF');
  pushSplit(squad.filter((p) => p.pos === 'KL'), 'KL');

  return rows;
}

function renderFieldSvg(isBattle) {
  if (isBattle) {
    return `
      <svg class="pitch-lines arena-lines" viewBox="0 0 360 500" preserveAspectRatio="none" aria-hidden="true">
        <rect x="14" y="14" width="332" height="472" fill="none" stroke="rgba(226,172,73,0.34)" stroke-width="2" rx="14"/>
        <line x1="14" y1="250" x2="346" y2="250" stroke="rgba(239,68,68,0.28)" stroke-width="1.8" stroke-dasharray="6 6"/>
        <circle cx="180" cy="250" r="68" fill="none" stroke="rgba(226,172,73,0.26)" stroke-width="2"/>
        <circle cx="180" cy="250" r="34" fill="none" stroke="rgba(59,196,125,0.34)" stroke-width="1.6"/>
        <polygon points="180,170 248,210 248,290 180,330 112,290 112,210" fill="none" stroke="rgba(245,241,230,0.16)" stroke-width="1.5"/>
        <circle cx="180" cy="250" r="4" fill="rgba(226,172,73,0.65)"/>
        <path d="M56 14 L56 44 L26 44" fill="none" stroke="rgba(226,172,73,0.4)" stroke-width="2"/>
        <path d="M304 14 L304 44 L334 44" fill="none" stroke="rgba(226,172,73,0.4)" stroke-width="2"/>
        <path d="M56 486 L56 456 L26 456" fill="none" stroke="rgba(226,172,73,0.4)" stroke-width="2"/>
        <path d="M304 486 L304 456 L334 456" fill="none" stroke="rgba(226,172,73,0.4)" stroke-width="2"/>
      </svg>
    `;
  }
  return `
    <svg class="pitch-lines" viewBox="0 0 360 500" preserveAspectRatio="none" aria-hidden="true">
      <rect x="14" y="14" width="332" height="472" fill="none" stroke="rgba(245,241,230,0.42)" stroke-width="2" rx="4"/>
      <line x1="14" y1="250" x2="346" y2="250" stroke="rgba(245,241,230,0.4)" stroke-width="2"/>
      <circle cx="180" cy="250" r="46" fill="none" stroke="rgba(245,241,230,0.4)" stroke-width="2"/>
      <circle cx="180" cy="250" r="3" fill="rgba(245,241,230,0.65)"/>
      <rect x="92" y="14" width="176" height="68" fill="none" stroke="rgba(245,241,230,0.38)" stroke-width="2"/>
      <rect x="132" y="14" width="96" height="24" fill="none" stroke="rgba(245,241,230,0.34)" stroke-width="2"/>
      <rect x="92" y="418" width="176" height="68" fill="none" stroke="rgba(245,241,230,0.38)" stroke-width="2"/>
      <rect x="132" y="462" width="96" height="24" fill="none" stroke="rgba(245,241,230,0.34)" stroke-width="2"/>
    </svg>
  `;
}

export function renderSquadView(container, state, selectedPlayerId, isDraftFinished, handlers) {
  if (activeBatchJob) {
    activeBatchJob.cancel();
    activeBatchJob = null;
  }

  const isBattle = state.pack?.matchType === 'battle';
  const player =
    state.players.find((p) => p.id === selectedPlayerId) || state.players[0];
  const stats = computeSquadStats(player.squad, state.pack);
  const rows = buildRowsForPitch(player.squad, state.pack);
  const isDense = rows.length >= 5;

  const clubLabel = state.pack.clubLabel || 'Kulüp';
  const countryLabel = state.pack.countryLabel || 'Ülke';
  const chemNotes = [];
  if (stats.topClub) {
    chemNotes.push(`${clubLabel} bağı: ${stats.topClub.name} (×${stats.topClub.count})`);
  }
  if (stats.topCountry) {
    chemNotes.push(`${countryLabel} uyumu: ${stats.topCountry.name} (×${stats.topCountry.count})`);
  }
  chemNotes.push(
    state.pack.unlimitedBudget
      ? `Toplam harcanan: ${formatTL(stats.totalSpent)}`
      : `Kalan bütçe: ${formatTL(player.balance ?? 0)}`
  );

  const tabsHtml = state.players
    .map(
      (p) => `
      <button
        type="button"
        class="squad-tab ${p.id === player.id ? 'active' : ''}"
        data-squad-player="${escapeHtml(p.id)}"
      >
        <span class="chip-dot" style="background:${escapeHtml(p.color)}"></span>
        <span>${escapeHtml(p.name)}</span>
      </button>
    `
    )
    .join('');

  const simCtaLabel = isBattle
    ? state.players.length === 4
      ? 'Arena Turnuvasını Başlat'
      : 'Arenada Kapış!'
    : state.players.length === 4
      ? 'Turnuvayı Simüle Et'
      : 'Maçı Simüle Et';

  const ctaHtml = isDraftFinished
    ? `
      <button type="button" id="simulate-match-btn" class="btn-primary squad-cta-btn">
        ${ICONS.play}
        <span>${simCtaLabel}</span>
      </button>
    `
    : `
      <button type="button" id="resume-auction-btn" class="btn-primary squad-cta-btn">
        ${ICONS.gavel}
        <span>Açık Artırmaya Dön</span>
      </button>
    `;

  container.innerHTML = `
    <main class="screen squad-screen" id="squad-screen">
      <header class="squad-header">
        <button
          type="button"
          id="squad-back-btn"
          class="icon-btn icon-btn-sm"
          aria-label="${escapeHtml(handlers.backLabel || (isDraftFinished ? 'Ana ekran' : 'Açık artırmaya dön'))}"
        >
          ${ICONS.back}
        </button>
        <div class="squad-header-meta">
          <div class="auction-round-kicker">${isDraftFinished ? (isBattle ? 'Ekipler Hazır!' : 'Kadrolar Hazır!') : 'Müzayede Duraklatıldı'}</div>
          <div class="auction-round-title">${escapeHtml(player.name)} · ${player.squad.length}/${state.pack.squadSize}</div>
        </div>
        <nav class="squad-tabs squad-tabs-inline" aria-label="Oyuncu kadroları">
          ${tabsHtml}
        </nav>
      </header>

      <nav class="squad-tabs squad-tabs-mobile" aria-label="Oyuncu kadroları">
        ${tabsHtml}
      </nav>

      <div class="squad-body">
        <section class="pitch-container ${isBattle ? 'is-arena' : ''}" aria-label="${isBattle ? 'Marvel ekip dizilimi' : '11 kişilik saha dizilimi'}">
          ${renderFieldSvg(isBattle)}

          <div class="pitch-formation-badge">${isBattle ? `${player.squad.length}/${state.pack.squadSize} Ekip` : escapeHtml(stats.formation)}</div>

          <div class="pitch-rows ${isDense ? 'dense-rows' : ''}">
            ${rows
              .map(
                (row) => `
              <div class="pitch-row">
                ${row
                  .map((slot) => {
                    if (slot.empty) {
                      return `
                        <div class="pitch-node">
                          <div class="pitch-disc empty">${isBattle ? '?' : escapeHtml(slot.pos)}</div>
                          <div class="pitch-player-name" style="opacity:0.55">Boş</div>
                        </div>
                      `;
                    }
                    const cached = state.pack.supportsLiveApi ? getCachedPlayerPortrait(slot) : null;
                    const src = cached?.cutout || cached?.thumb || '';
                    const isThumb = Boolean(cached && !cached.cutout && cached.thumb);
                    const primary = slot.colors?.[0] || '#1e8c54';
                    const secondary = slot.colors?.[1] || '#121814';
                    return `
                      <div class="pitch-node" data-pitch-slot-id="${escapeHtml(slot.id)}" title="${escapeHtml(slot.name)} (${escapeHtml(slot.club)})">
                        <div class="pitch-disc ${src ? 'has-photo' : ''}" style="--club-a:${escapeHtml(primary)};--club-b:${escapeHtml(secondary)};background:radial-gradient(circle at 50% 28%, ${escapeHtml(secondary)}44, ${escapeHtml(primary)} 78%);">
                          <div class="pitch-avatar-clip">
                            <span class="pitch-initials">${escapeHtml(getInitials(slot.name))}</span>
                            <img
                              class="pitch-avatar-img ${src ? 'loaded' : ''} ${isThumb ? 'is-thumb' : ''}"
                              ${src ? `src="${escapeHtml(src)}"` : ''}
                              ${cached?.fallbackThumb ? `data-fallback-src="${escapeHtml(cached.fallbackThumb)}"` : ''}
                              alt="${escapeHtml(slot.name)}"
                              decoding="async"
                            />
                          </div>
                          ${
                            isBattle
                              ? ''
                              : `<span class="pitch-rating-badge">${slot.rating}</span>
                          <span class="pitch-pos-mini">${escapeHtml(slot.pos)}</span>`
                          }
                        </div>
                        <div class="pitch-player-name">${escapeHtml(shortName(slot.name, isBattle))}</div>
                        <div class="pitch-price-tag">${(slot.paid || 0).toFixed(2)} TL</div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
              )
              .join('')}
          </div>
        </section>

        <aside class="squad-sidebar">
          <section class="squad-stats-bar" aria-label="Kadro gücü özeti">
            ${
              isBattle
                ? `
            <div class="stat-tile">
              <strong>${player.squad.length}/${state.pack.squadSize}</strong>
              <span>Ekip</span>
            </div>
            <div class="stat-tile chem">
              <strong>${stats.chemistry}</strong>
              <span>Kimya</span>
            </div>
            <div class="stat-tile">
              <strong>${stats.totalSpent.toFixed(1)}</strong>
              <span>Harcanan</span>
            </div>
            `
                : `
            <div class="stat-tile">
              <strong>${stats.avgRating || '-'}</strong>
              <span>Ort Güç</span>
            </div>
            <div class="stat-tile chem">
              <strong>${stats.chemistry}</strong>
              <span>Kimya</span>
            </div>
            <div class="stat-tile">
              <strong>${stats.balanceScore || '-'}</strong>
              <span>Denge</span>
            </div>
            <div class="stat-tile">
              <strong>${stats.totalSpent.toFixed(1)}</strong>
              <span>Harcanan</span>
            </div>
            `
            }
          </section>

          <div class="chem-notes">
            ${chemNotes.map((n) => `<span class="chem-pill">${escapeHtml(n)}</span>`).join('')}
          </div>

          <div class="squad-cta-wrap">
            ${ctaHtml}
          </div>
        </aside>
      </div>
    </main>
  `;

  container.querySelector('#squad-back-btn')?.addEventListener('click', () => {
    if (activeBatchJob) {
      activeBatchJob.cancel();
      activeBatchJob = null;
    }
    if (isDraftFinished) handlers.onHome();
    else handlers.onResume();
  });
  container.querySelector('#resume-auction-btn')?.addEventListener('click', () => {
    if (activeBatchJob) {
      activeBatchJob.cancel();
      activeBatchJob = null;
    }
    handlers.onResume();
  });
  container.querySelector('#simulate-match-btn')?.addEventListener('click', () => {
    if (activeBatchJob) {
      activeBatchJob.cancel();
      activeBatchJob = null;
    }
    handlers.onSimulate();
  });

  container.querySelectorAll('[data-squad-player]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSelectPlayer(btn.dataset.squadPlayer));
  });

  if (state.pack.supportsLiveApi && player.squad.length > 0) {
    const slotNodes = Array.from(container.querySelectorAll('[data-pitch-slot-id]'));
    slotNodes.forEach((node) => {
      const img = node.querySelector('.pitch-avatar-img');
      const disc = node.querySelector('.pitch-disc');
      if (img && img.getAttribute('src')) {
        img.addEventListener('error', () => {
          const fb = img.dataset.fallbackSrc;
          if (fb && img.getAttribute('src') !== fb) {
            img.dataset.fallbackSrc = '';
            img.src = fb;
            return;
          }
          disc?.classList.remove('has-photo');
          img.classList.remove('loaded');
        });
      }
    });

    activeBatchJob = fetchPortraitsBatch(
      player.squad,
      (item, portrait) => {
        const nextSrc = portrait?.cutout || portrait?.thumb;
        if (!nextSrc) return;
        const targetId = String(item.id);
        const node = slotNodes.find((el) => el.dataset.pitchSlotId === targetId);
        if (!node) return;
        const disc = node.querySelector('.pitch-disc');
        const img = node.querySelector('.pitch-avatar-img');
        if (!disc || !img) return;
        if (img.getAttribute('src') === nextSrc && img.classList.contains('loaded')) {
          return;
        }
        let triedFallback = false;
        img.onload = () => {
          img.classList.add('loaded');
          img.classList.toggle('is-thumb', !portrait.cutout);
          disc.classList.add('has-photo');
        };
        img.onerror = () => {
          if (!triedFallback && portrait.fallbackThumb) {
            triedFallback = true;
            img.src = portrait.fallbackThumb;
            return;
          }
          disc.classList.remove('has-photo');
          img.classList.remove('loaded');
        };
        img.src = nextSrc;
      },
      3
    );
  }
}
