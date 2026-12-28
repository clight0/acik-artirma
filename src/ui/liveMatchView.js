import { fetchPortraitsBatch, getCachedPlayerPortrait } from '../services/sportsdb.js';
import { sound } from '../services/sound.js';
import { escapeHtml, getInitials, ICONS } from './icons.js';

let activeController = null;

function shortName(fullName, isBattle = false) {
  const clean = String(fullName || '').trim();
  if (isBattle) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length <= 1) return parts[0] || '';
  return parts[parts.length - 1];
}

function pickLineupTokens(squad, side, isBattle = false) {
  const safeSquad = Array.isArray(squad) ? squad : [];
  const used = new Set();
  const pick = (pos, count) => {
    const out = [];
    for (const p of safeSquad) {
      if (out.length >= count) break;
      if (p && p.pos === pos && !used.has(p.id)) {
        used.add(p.id);
        out.push(p);
      }
    }
    return out;
  };

  let gks;
  let defs;
  let mids;
  let fwds;
  if (isBattle) {
    gks = pick('TNK', 1);
    defs = [...pick('TNK', 1), ...pick('TEK', 2)].slice(0, 2);
    mids = [...pick('MYS', 2), ...pick('TEK', 1)].slice(0, 2);
    fwds = pick('ATK', 1);
  } else {
    gks = pick('KL', 1);
    defs = pick('DEF', 2);
    mids = pick('ORT', 2);
    fwds = pick('FOR', 1);
  }

  const remaining = safeSquad.filter((p) => p && !used.has(p.id));
  const fill = (arr, target) => {
    while (arr.length < target && remaining.length > 0) {
      const next = remaining.shift();
      used.add(next.id);
      arr.push(next);
    }
  };
  fill(gks, 1);
  fill(defs, 2);
  fill(mids, 2);
  fill(fwds, 1);

  const isA = side === 'A';
  const bx = (pct) => (isA ? pct : 100 - pct);

  const slots = [
    { role: 'gk', player: gks[0] || null, x: bx(isBattle ? 11 : 8), y: 50 },
    { role: 'def0', player: defs[0] || null, x: bx(23), y: 31 },
    { role: 'def1', player: defs[1] || null, x: bx(23), y: 69 },
    { role: 'mid0', player: mids[0] || null, x: bx(38), y: 34 },
    { role: 'mid1', player: mids[1] || null, x: bx(38), y: 66 },
    { role: 'fwd', player: fwds[0] || null, x: bx(53), y: 50 },
  ];
  return slots;
}

function renderLiveStageSvg(isBattle) {
  if (isBattle) {
    return `
      <svg class="live-pitch-svg" viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true">
        <rect x="18" y="18" width="604" height="364" fill="none" stroke="rgba(226,172,73,0.38)" stroke-width="2.5" rx="14"/>
        <line x1="320" y1="18" x2="320" y2="382" stroke="rgba(239,68,68,0.34)" stroke-width="2" stroke-dasharray="8 8"/>
        <circle cx="320" cy="200" r="70" fill="none" stroke="rgba(226,172,73,0.28)" stroke-width="2.5"/>
        <circle cx="320" cy="200" r="34" fill="none" stroke="rgba(168,85,247,0.4)" stroke-width="2"/>
        <polygon points="320,126 384,163 384,237 320,274 256,237 256,163" fill="none" stroke="rgba(245,241,230,0.18)" stroke-width="1.6"/>
        <circle cx="320" cy="200" r="5" fill="rgba(226,172,73,0.75)"/>
        <rect x="18" y="110" width="76" height="180" fill="none" stroke="rgba(226,172,73,0.24)" stroke-width="2" rx="8"/>
        <rect x="546" y="110" width="76" height="180" fill="none" stroke="rgba(226,172,73,0.24)" stroke-width="2" rx="8"/>
      </svg>
    `;
  }
  return `
    <svg class="live-pitch-svg" viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true">
      <rect x="18" y="18" width="604" height="364" fill="none" stroke="rgba(245,241,230,0.44)" stroke-width="3" rx="6"/>
      <line x1="320" y1="18" x2="320" y2="382" stroke="rgba(245,241,230,0.4)" stroke-width="2.5"/>
      <circle cx="320" cy="200" r="52" fill="none" stroke="rgba(245,241,230,0.4)" stroke-width="2.5"/>
      <circle cx="320" cy="200" r="4" fill="rgba(245,241,230,0.7)"/>
      <rect x="18" y="92" width="96" height="216" fill="none" stroke="rgba(245,241,230,0.38)" stroke-width="2.5"/>
      <rect x="18" y="142" width="38" height="116" fill="none" stroke="rgba(245,241,230,0.34)" stroke-width="2"/>
      <circle cx="84" cy="200" r="3" fill="rgba(245,241,230,0.6)"/>
      <rect x="526" y="92" width="96" height="216" fill="none" stroke="rgba(245,241,230,0.38)" stroke-width="2.5"/>
      <rect x="584" y="142" width="38" height="116" fill="none" stroke="rgba(245,241,230,0.34)" stroke-width="2"/>
      <circle cx="556" cy="200" r="3" fill="rgba(245,241,230,0.6)"/>
    </svg>
  `;
}

export function stopLiveMatchView() {
  if (!activeController) return;
  activeController.cancelled = true;
  activeController.timers.forEach((id) => clearTimeout(id));
  activeController.timers = [];
  if (activeController.rafId) {
    cancelAnimationFrame(activeController.rafId);
    activeController.rafId = null;
  }
  if (activeController.portraitJob) {
    activeController.portraitJob.cancel();
    activeController.portraitJob = null;
  }
  activeController = null;
}

export function renderLiveMatchView(container, result, handlers = {}) {
  stopLiveMatchView();

  const m = result.featuredMatch;
  const isBattle = result.matchType === 'battle' || m.matchType === 'battle';
  const ctrl = {
    cancelled: false,
    finished: false,
    speed: 1,
    minute: 0,
    liveGoalsA: 0,
    liveGoalsB: 0,
    eventIndex: 0,
    timers: [],
    rafId: null,
    portraitJob: null,
  };
  activeController = ctrl;

  const schedule = (fn, baseMs) => {
    const id = setTimeout(() => {
      if (ctrl.cancelled || ctrl.finished) return;
      ctrl.timers = ctrl.timers.filter((t) => t !== id);
      fn();
    }, Math.max(40, Math.round(baseMs / ctrl.speed)));
    ctrl.timers.push(id);
    return id;
  };

  const finishOnce = () => {
    if (ctrl.finished || ctrl.cancelled) return;
    ctrl.finished = true;
    stopLiveMatchView();
    handlers.onFinish?.();
  };

  const matchEvents = Array.isArray(m.events)
    ? m.events.filter((ev) => ev.minute < 90)
    : [];
  const penEvent = Array.isArray(m.events)
    ? m.events.find((ev) => ev.minute === 120 || ev.type === 'pen')
    : null;

  const involvedPlayers = [];
  for (const ev of matchEvents) {
    if (ev.scorer) involvedPlayers.push(ev.scorer);
    if (ev.assist) involvedPlayers.push(ev.assist);
    if (ev.keeper) involvedPlayers.push(ev.keeper);
    if (ev.shooter) involvedPlayers.push(ev.shooter);
  }
  if (involvedPlayers.length > 0) {
    ctrl.portraitJob = fetchPortraitsBatch(involvedPlayers, () => {}, 3);
  }

  const tokensA = pickLineupTokens(m.playerA.squad, 'A', isBattle);
  const tokensB = pickLineupTokens(m.playerB.squad, 'B', isBattle);

  const renderTokensHtml = (tokens, team, side) =>
    tokens
      .map((slot) => {
        const label = slot.player ? shortName(slot.player.name, isBattle) : team.name;
        const rating = slot.player?.rating ?? '';
        return `
          <div
            class="live-token side-${side} role-${slot.role}"
            data-token-key="${side}-${slot.role}"
            style="left:${slot.x}%;top:${slot.y}%;--token-color:${escapeHtml(team.color)}"
          >
            <span class="live-token-dot">${escapeHtml(String(rating))}</span>
            <span class="live-token-name">${escapeHtml(label)}</span>
          </div>
        `;
      })
      .join('');

  container.innerHTML = `
    <main class="screen screen-fixed live-match-screen" id="live-match-screen">
      <header class="live-topbar">
        <div class="live-brand-wrap">
          <span class="live-pill"><span class="live-dot"></span>CANLI</span>
          <span class="live-subtitle">${
            isBattle
              ? result.isTournament
                ? 'Arena Turnuvası'
                : 'Marvel Arena Savaşı'
              : result.isTournament
                ? 'Turnuva Maçı'
                : 'Canlı Maç Yayını'
          }</span>
        </div>
        <div class="live-topbar-actions">
          <button type="button" id="live-speed-btn" class="live-ctrl-btn" aria-label="Oynatma hızı">1x</button>
          <button type="button" id="live-skip-btn" class="live-ctrl-btn live-skip-btn">Sonuca Geç</button>
        </div>
      </header>

      <div class="live-layout-grid">
        <section class="live-pitch-col" aria-label="${isBattle ? 'Canlı savaş arenası' : 'Canlı maç sahası'}">
          <div class="live-pitch-stage ${isBattle ? 'is-arena' : ''}" id="live-pitch-stage">
            ${renderLiveStageSvg(isBattle)}

            <div class="live-goal live-goal-left ${isBattle ? 'is-arena-zone' : ''}" id="live-goal-left">
              <div class="live-net" id="live-net-left"></div>
            </div>
            <div class="live-goal live-goal-right ${isBattle ? 'is-arena-zone' : ''}" id="live-goal-right">
              <div class="live-net" id="live-net-right"></div>
            </div>

            <div class="live-shot-streak" id="live-shot-streak"></div>

            <div class="live-tokens-layer" id="live-tokens-layer">
              ${renderTokensHtml(tokensA, m.playerA, 'A')}
              ${renderTokensHtml(tokensB, m.playerB, 'B')}
            </div>

            <div class="live-ball ${isBattle ? 'is-energy-orb' : ''}" id="live-ball" style="left:50%;top:50%">
              <span class="live-ball-core"></span>
            </div>

            <div class="live-carrier-badge hidden" id="live-carrier-badge"></div>
            <div class="live-action-banner hidden" id="live-action-banner"></div>

            <div class="live-goal-overlay hidden" id="live-goal-overlay" aria-live="polite">
              <div class="live-goal-card" id="live-goal-card">
                <div class="live-goal-kicker">
                  <span id="goal-ov-title">${isBattle ? 'DARBE!' : 'GOOOL!'}</span>
                  <span id="goal-ov-min" class="live-goal-min">0'</span>
                </div>
                <div class="live-goal-body">
                  <div class="live-goal-avatar" id="goal-ov-avatar">
                    <span class="live-goal-initials" id="goal-ov-initials"></span>
                    <img id="goal-ov-img" class="live-goal-img hidden" alt="" />
                  </div>
                  <div class="live-goal-meta">
                    <div class="live-goal-team" id="goal-ov-team"></div>
                    <div class="live-goal-scorer" id="goal-ov-scorer"></div>
                    <div class="live-goal-assist" id="goal-ov-assist"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="live-side-col">
          <div class="live-scoreboard" aria-label="Canlı skor">
            <div class="live-sb-row">
              <div class="live-sb-team">
                <span class="chip-dot" style="background:${escapeHtml(m.playerA.color)}"></span>
                <span class="live-sb-name">${escapeHtml(m.playerA.name)}</span>
              </div>
              <div class="live-sb-center">
                <div class="live-sb-score display-num">
                  <span id="live-score-a">0</span>
                  <span class="live-sb-sep">-</span>
                  <span id="live-score-b">0</span>
                </div>
                <span class="live-clock-pill display-num" id="live-clock-pill">${isBattle ? '01s' : "01'"}</span>
              </div>
              <div class="live-sb-team right">
                <span class="live-sb-name">${escapeHtml(m.playerB.name)}</span>
                <span class="chip-dot" style="background:${escapeHtml(m.playerB.color)}"></span>
              </div>
            </div>
            <div class="live-progress-track">
              <div class="live-progress-fill" id="live-progress-fill" style="width:0%"></div>
            </div>
          </div>

          <section class="live-feed-box" aria-label="Canlı anlatım">
            <div class="section-label"><span>Canlı Anlatım</span><span id="live-feed-status">${isBattle ? 'Arena Açıldı' : 'Başlama Vuruşu'}</span></div>
            <div class="live-feed-list" id="live-feed-list">
              <div class="live-feed-item muted">${isBattle ? 'Kozmik arena hazır, büyük kapışma başladı!' : 'Hakem düdüğü çaldı, mücadele başladı!'}</div>
            </div>
          </section>
        </section>
      </div>
    </main>
  `;

  const speedBtn = container.querySelector('#live-speed-btn');
  const skipBtn = container.querySelector('#live-skip-btn');
  const scoreAEl = container.querySelector('#live-score-a');
  const scoreBEl = container.querySelector('#live-score-b');
  const clockEl = container.querySelector('#live-clock-pill');
  const progressEl = container.querySelector('#live-progress-fill');
  const feedListEl = container.querySelector('#live-feed-list');
  const feedStatusEl = container.querySelector('#live-feed-status');
  const ballEl = container.querySelector('#live-ball');
  const streakEl = container.querySelector('#live-shot-streak');
  const carrierEl = container.querySelector('#live-carrier-badge');
  const bannerEl = container.querySelector('#live-action-banner');
  const netLeftEl = container.querySelector('#live-net-left');
  const netRightEl = container.querySelector('#live-net-right');
  const goalOverlayEl = container.querySelector('#live-goal-overlay');
  const goalCardEl = container.querySelector('#live-goal-card');
  const goalTitleEl = container.querySelector('#goal-ov-title');
  const goalMinEl = container.querySelector('#goal-ov-min');
  const goalInitialsEl = container.querySelector('#goal-ov-initials');
  const goalImgEl = container.querySelector('#goal-ov-img');
  const goalTeamEl = container.querySelector('#goal-ov-team');
  const goalScorerEl = container.querySelector('#goal-ov-scorer');
  const goalAssistEl = container.querySelector('#goal-ov-assist');

  const tokenEls = new Map();
  container.querySelectorAll('[data-token-key]').forEach((el) => {
    tokenEls.set(el.dataset.tokenKey, el);
  });

  speedBtn?.addEventListener('click', () => {
    ctrl.speed = ctrl.speed === 1 ? 2 : 1;
    speedBtn.textContent = `${ctrl.speed}x`;
    speedBtn.classList.toggle('active', ctrl.speed === 2);
  });

  skipBtn?.addEventListener('click', finishOnce);

  const setBall = (x, y, durationMs = 380) => {
    if (!ballEl) return;
    const dur = Math.max(80, Math.round(durationMs / ctrl.speed));
    ballEl.style.transitionDuration = `${dur}ms`;
    ballEl.style.left = `${x}%`;
    ballEl.style.top = `${y}%`;
  };

  const showStreak = (x1, y1, x2, y2, color = '#f2cf84') => {
    if (!streakEl) return;
    const dx = x2 - x1;
    const dy = (y2 - y1) * 0.625;
    const len = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx) * (180 / Math.PI);
    streakEl.style.left = `${x1}%`;
    streakEl.style.top = `${y1}%`;
    streakEl.style.width = `${len}%`;
    streakEl.style.transform = `translateY(-50%) rotate(${angle}deg)`;
    streakEl.style.background = `linear-gradient(90deg, transparent, ${color})`;
    streakEl.classList.remove('active');
    void streakEl.offsetWidth;
    streakEl.classList.add('active');
  };

  const setTokenPos = (key, x, y, durationMs = 420) => {
    const el = tokenEls.get(key);
    if (!el) return;
    const dur = Math.max(90, Math.round(durationMs / ctrl.speed));
    el.style.transitionDuration = `${dur}ms`;
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
  };

  const resetFormation = (shift = 0, durationMs = 460) => {
    const jitter = () => (Math.random() - 0.5) * 6;
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    setTokenPos('A-gk', 8, 50, durationMs);
    setTokenPos('A-def0', clamp(22 + shift * 0.5, 16, 36), clamp(30 + jitter(), 18, 42), durationMs);
    setTokenPos('A-def1', clamp(22 + shift * 0.5, 16, 36), clamp(70 + jitter(), 58, 82), durationMs);
    setTokenPos('A-mid0', clamp(39 + shift * 0.9, 28, 58), clamp(33 + jitter(), 20, 44), durationMs);
    setTokenPos('A-mid1', clamp(39 + shift * 0.9, 28, 58), clamp(67 + jitter(), 56, 80), durationMs);
    setTokenPos('A-fwd', clamp(54 + shift * 1.1, 40, 74), clamp(50 + jitter() * 1.8, 28, 72), durationMs);

    setTokenPos('B-gk', 92, 50, durationMs);
    setTokenPos('B-def0', clamp(78 + shift * 0.5, 64, 84), clamp(30 + jitter(), 18, 42), durationMs);
    setTokenPos('B-def1', clamp(78 + shift * 0.5, 64, 84), clamp(70 + jitter(), 58, 82), durationMs);
    setTokenPos('B-mid0', clamp(61 + shift * 0.9, 42, 72), clamp(33 + jitter(), 20, 44), durationMs);
    setTokenPos('B-mid1', clamp(61 + shift * 0.9, 42, 72), clamp(67 + jitter(), 56, 80), durationMs);
    setTokenPos('B-fwd', clamp(46 + shift * 1.1, 26, 60), clamp(50 + jitter() * 1.8, 28, 72), durationMs);
  };

  const showCarrier = (text, x, y, color = '#e2ac49') => {
    if (!carrierEl) return;
    carrierEl.textContent = text;
    carrierEl.style.left = `${Math.max(12, Math.min(88, x))}%`;
    carrierEl.style.top = `${Math.max(12, Math.min(84, y - 9))}%`;
    carrierEl.style.borderColor = color;
    carrierEl.classList.remove('hidden');
  };

  const hideCarrier = () => {
    carrierEl?.classList.add('hidden');
  };

  const showBanner = (text, variant = 'info') => {
    if (!bannerEl) return;
    bannerEl.textContent = text;
    bannerEl.className = `live-action-banner ${variant}`;
    void bannerEl.offsetWidth;
  };

  const hideBanner = () => {
    bannerEl?.classList.add('hidden');
  };

  const triggerNetRipple = (side) => {
    const net = side === 'left' ? netLeftEl : netRightEl;
    if (!net) return;
    net.classList.remove('net-ripple');
    void net.offsetWidth;
    net.classList.add('net-ripple');
  };

  const prependFeed = (ev) => {
    if (!feedListEl) return;
    const item = document.createElement('div');
    item.className = `live-feed-item ${ev.type === 'goal' ? 'is-goal' : ev.type === 'post' ? 'is-post' : ''}`;
    const minText =
      ev.minute === 120 ? (isBattle ? 'FİN' : 'PEN') : isBattle ? `${ev.minute}s` : `${ev.minute}'`;
    item.innerHTML = `
      <span class="live-feed-min">${escapeHtml(minText)}</span>
      <span class="chip-dot" style="background:${escapeHtml(ev.teamColor || '#e2ac49')}"></span>
      <span class="live-feed-text">${escapeHtml(ev.text)}</span>
    `;
    feedListEl.prepend(item);
    while (feedListEl.children.length > 4) {
      feedListEl.lastElementChild?.remove();
    }
  };

  const popScore = (side) => {
    const el = side === 'A' ? scoreAEl : scoreBEl;
    if (!el) return;
    el.classList.remove('score-pop');
    void el.offsetWidth;
    el.classList.add('score-pop');
  };

  const showGoalOverlay = (ev) => {
    if (!goalOverlayEl || !goalCardEl) return;
    const scorer = ev.scorer || { name: isBattle ? 'Kahraman' : 'Oyuncu', rating: '', pos: '' };
    const cached = getCachedPlayerPortrait(scorer);
    const src = cached?.cutout || cached?.thumb || '';

    goalCardEl.style.setProperty('--goal-accent', ev.teamColor || '#e2ac49');
    if (goalTitleEl) goalTitleEl.textContent = isBattle ? 'DARBE!' : 'GOOOL!';
    if (goalMinEl) goalMinEl.textContent = isBattle ? `${ev.minute}s` : `${ev.minute}'`;
    if (goalTeamEl) {
      goalTeamEl.textContent = ev.teamName || '';
      goalTeamEl.style.color = ev.teamColor || '#f2cf84';
    }
    if (goalScorerEl) {
      goalScorerEl.textContent = `${scorer.rating ? `${scorer.rating} ` : ''}${scorer.name}`;
    }
    if (goalAssistEl) {
      goalAssistEl.textContent = isBattle
        ? ev.assist?.name
          ? `Kombo: ${ev.assist.name}`
          : 'Özel güç saldırısı!'
        : ev.assist?.name
          ? `Asist: ${ev.assist.name}`
          : 'Klas bitiriş!';
    }
    if (goalInitialsEl) {
      goalInitialsEl.textContent = getInitials(scorer.name);
      goalInitialsEl.classList.remove('hidden');
    }
    if (goalImgEl) {
      if (src) {
        let triedFallback = false;
        goalImgEl.classList.remove('hidden');
        goalImgEl.classList.toggle('is-thumb', !cached?.cutout);
        goalImgEl.onload = () => {
          goalInitialsEl?.classList.add('hidden');
        };
        goalImgEl.onerror = () => {
          if (!triedFallback && cached?.fallbackThumb) {
            triedFallback = true;
            goalImgEl.src = cached.fallbackThumb;
            return;
          }
          goalImgEl.classList.add('hidden');
          goalInitialsEl?.classList.remove('hidden');
        };
        goalImgEl.src = src;
      } else {
        goalImgEl.classList.add('hidden');
        goalImgEl.removeAttribute('src');
      }
    }
    goalOverlayEl.classList.remove('hidden');
  };

  const hideGoalOverlay = () => {
    goalOverlayEl?.classList.add('hidden');
  };

  const runGoalSequence = (ev, onDone) => {
    const isA = ev.attackingSide === 'A';
    const xPass = isA ? 56 : 44;
    const yPass = ev.shotY < 0.5 ? 28 : 72;
    const xBox = isA ? 78 : 22;
    const yBox = 44 + (ev.shotY - 0.5) * 26;
    const xGoal = isA ? 97.5 : 2.5;
    const yGoal = Math.max(28, Math.min(72, (ev.shotY ?? 0.5) * 100));
    const gkKey = isA ? 'B-gk' : 'A-gk';
    const gkX = isA ? 93.5 : 6.5;
    const gkDiveY = ev.shotY < 0.5 ? 62 : 38;
    const atkColor = ev.teamColor || '#e2ac49';

    if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Süper Saldırı!' : 'Tehlikeli Atak!';
    resetFormation(isA ? 14 : -14, 520);

    // 1) Build-up: pass / combo setup
    const buildName = ev.assist?.name ? shortName(ev.assist.name, isBattle) : shortName(ev.scorer?.name, isBattle);
    setTokenPos(isA ? 'A-mid0' : 'B-mid0', xPass, yPass, 420);
    setBall(xPass, yPass, 340);
    showCarrier(buildName || (isBattle ? 'Kombo' : 'Atak'), xPass, yPass, atkColor);
    sound.kick();

    schedule(() => {
      setTokenPos(isA ? 'A-fwd' : 'B-fwd', xBox, yBox, 380);
      setBall(xBox, yBox, 320);
      showCarrier(shortName(ev.scorer?.name, isBattle) || (isBattle ? 'Saldırı' : 'Şut'), xBox, yBox, atkColor);
      sound.kick();
    }, 340);

    // 2) Shot / Strike!
    schedule(() => {
      showStreak(xBox, yBox, xGoal, yGoal, atkColor);
      setBall(xGoal, yGoal, 280);
      setTokenPos(gkKey, gkX, gkDiveY, 320);
      sound.kick();
    }, 680);

    // 3) Impact + Score update + Celebration Overlay
    schedule(() => {
      hideCarrier();
      triggerNetRipple(isA ? 'right' : 'left');
      sound.goal();
      if (isA) {
        ctrl.liveGoalsA += 1;
        if (scoreAEl) scoreAEl.textContent = String(ctrl.liveGoalsA);
        popScore('A');
      } else {
        ctrl.liveGoalsB += 1;
        if (scoreBEl) scoreBEl.textContent = String(ctrl.liveGoalsB);
        popScore('B');
      }
      prependFeed(ev);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'DARBE!' : 'GOL!';
      showGoalOverlay(ev);
    }, 1060);

    // Resume play from center spot
    schedule(() => {
      hideGoalOverlay();
      setBall(50, 50, 320);
      resetFormation(0, 460);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Savaş Sürüyor' : 'Oyun Sürüyor';
      onDone();
    }, 2600);
  };

  const runSaveSequence = (ev, onDone) => {
    const isA = ev.attackingSide === 'A';
    const xShot = isA ? 74 : 26;
    const yShot = 35 + (ev.shotY ?? 0.5) * 30;
    const xGoal = isA ? 93 : 7;
    const yGoal = Math.max(30, Math.min(70, (ev.shotY ?? 0.5) * 100));
    const gkKey = isA ? 'B-gk' : 'A-gk';
    const shooterColor = isA ? m.playerA.color : m.playerB.color;

    if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Enerji Atışı!' : 'Şut Fırsatı!';
    resetFormation(isA ? 11 : -11, 420);
    setTokenPos(isA ? 'A-fwd' : 'B-fwd', xShot, yShot, 300);
    setBall(xShot, yShot, 260);
    showCarrier(shortName(ev.shooter?.name, isBattle) || (isBattle ? 'Saldırı' : 'Şut'), xShot, yShot, shooterColor);
    sound.kick();

    schedule(() => {
      showStreak(xShot, yShot, xGoal, yGoal, '#f5f1e6');
      setBall(xGoal, yGoal, 280);
      setTokenPos(gkKey, xGoal, yGoal, 290);
    }, 180);

    schedule(() => {
      hideCarrier();
      sound.save();
      setBall(isA ? 82 : 18, ev.shotY < 0.5 ? 14 : 86, 360);
      showBanner(
        isBattle
          ? `BLOK! ${shortName(ev.keeper?.name || 'Tank', true)}`
          : `KURTARIŞ! ${shortName(ev.keeper?.name || 'Kaleci')}`,
        'save'
      );
      prependFeed(ev);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Kritik Savunma' : 'Kritik Kurtarış';
    }, 480);

    schedule(() => {
      hideBanner();
      resetFormation(0, 400);
      setBall(isA ? 64 : 36, 50, 320);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Savaş Sürüyor' : 'Oyun Sürüyor';
      onDone();
    }, 1320);
  };

  const runPostSequence = (ev, onDone) => {
    const isA = ev.attackingSide === 'A';
    const xShot = isA ? 74 : 26;
    const yShot = 50;
    const xPost = isA ? 95.5 : 4.5;
    const yPost = Math.max(24, Math.min(76, (ev.shotY ?? 0.21) * 100));

    if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Güçlü Hamle!' : 'Sert Şut!';
    resetFormation(isA ? 12 : -12, 380);
    setBall(xShot, yShot, 240);
    showCarrier(shortName(ev.shooter?.name, isBattle) || (isBattle ? 'Saldırı' : 'Şut'), xShot, yShot, ev.teamColor || '#e2ac49');
    sound.kick();

    schedule(() => {
      showStreak(xShot, yShot, xPost, yPost, '#e5933a');
      setBall(xPost, yPost, 260);
    }, 160);

    schedule(() => {
      hideCarrier();
      sound.post();
      setBall(isA ? 81 : 19, ev.shotY < 0.5 ? 36 : 64, 340);
      showBanner(isBattle ? 'SON ANDA SIYRILDI!' : 'DİREKTEN DÖNDÜ!', 'post');
      prependFeed(ev);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Kıl Payı!' : 'Direkten Döndü!';
    }, 460);

    schedule(() => {
      hideBanner();
      resetFormation(0, 420);
      if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Savaş Sürüyor' : 'Oyun Sürüyor';
      onDone();
    }, 1300);
  };

  const finishMatchSequence = () => {
    if (clockEl) clockEl.textContent = isBattle ? 'SON' : 'MS';
    if (progressEl) progressEl.style.width = '100%';
    if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Savaş Sona Erdi' : 'Maç Sona Erdi';
    if (skipBtn) skipBtn.textContent = 'Sonuç Ekranı »';
    sound.whistle();
    showBanner(isBattle ? 'SAVAŞ BİTTİ!' : 'MAÇ BİTTİ!', 'info');
    schedule(finishOnce, 1100);
  };

  const runPenaltySequence = () => {
    if (clockEl) clockEl.textContent = isBattle ? 'FİN' : 'PEN';
    if (feedStatusEl) feedStatusEl.textContent = isBattle ? 'Final Düellosu' : 'Penaltı Atışları';
    showBanner(isBattle ? 'BERABERLİK · FİNAL DÜELLOSU!' : 'BERABERLİK · PENALTILAR!', 'post');

    schedule(() => {
      const winnerIsA = m.winnerId === m.playerA.id;
      const xSpot = winnerIsA ? 85 : 15;
      const xGoal = winnerIsA ? 97.5 : 2.5;
      const yGoal = 38;
      resetFormation(winnerIsA ? 16 : -16, 360);
      setBall(xSpot, 50, 260);
      sound.kick();

      schedule(() => {
        showStreak(xSpot, 50, xGoal, yGoal, winnerIsA ? m.playerA.color : m.playerB.color);
        setBall(xGoal, yGoal, 240);
      }, 240);

      schedule(() => {
        triggerNetRipple(winnerIsA ? 'right' : 'left');
        sound.goal();
        showBanner(
          isBattle
            ? `FİNAL DÜELLOSU: ${m.penalties.a} - ${m.penalties.b}`
            : `PENALTILAR: ${m.penalties.a} - ${m.penalties.b}`,
          'goal'
        );
        if (penEvent) prependFeed(penEvent);
      }, 520);

      schedule(() => {
        finishMatchSequence();
      }, 1580);
    }, 780);
  };

  const tickMinute = () => {
    if (ctrl.cancelled || ctrl.finished) return;

    ctrl.minute += 1;
    if (ctrl.minute > 90) {
      if (m.decidedBy === 'penalties' && m.penalties) {
        runPenaltySequence();
      } else {
        finishMatchSequence();
      }
      return;
    }

    if (clockEl) {
      clockEl.textContent = isBattle
        ? `${String(ctrl.minute).padStart(2, '0')}s`
        : `${String(ctrl.minute).padStart(2, '0')}'`;
    }
    if (progressEl) progressEl.style.width = `${Math.min(100, Math.round((ctrl.minute / 90) * 100))}%`;

    const nextEv = matchEvents[ctrl.eventIndex];
    if (nextEv && nextEv.minute <= ctrl.minute) {
      ctrl.eventIndex += 1;
      if (nextEv.type === 'goal') {
        runGoalSequence(nextEv, () => schedule(tickMinute, 120));
        return;
      }
      if (nextEv.type === 'save') {
        runSaveSequence(nextEv, () => schedule(tickMinute, 120));
        return;
      }
      if (nextEv.type === 'post') {
        runPostSequence(nextEv, () => schedule(tickMinute, 120));
        return;
      }
    }

    // Normal possession flow every 3 minutes
    if (ctrl.minute === 1 || ctrl.minute % 3 === 0) {
      const aHasBall = Math.random() * 100 < (m.possessionA || 50);
      const bx = aHasBall ? 36 + Math.random() * 34 : 30 + Math.random() * 34;
      const by = 22 + Math.random() * 56;
      setBall(bx, by, 300);
      resetFormation(aHasBall ? 6 : -6, 460);
    }

    schedule(tickMinute, 110);
  };

  sound.whistle();
  resetFormation(0, 260);
  schedule(tickMinute, 380);
}
