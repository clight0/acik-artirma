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

const SVG_NS = 'http://www.w3.org/2000/svg';

function applyPortraitToElement(imgEl, initialsEl, hero) {
  if (!imgEl || !hero) return;
  const cached = getCachedPlayerPortrait(hero);
  const src = cached?.cutout || cached?.thumb || '';
  if (!src) {
    imgEl.classList.add('hidden');
    imgEl.classList.remove('loaded');
    imgEl.removeAttribute('src');
    initialsEl?.classList.remove('hidden');
    return;
  }
  if (imgEl.dataset.heroId === String(hero.id) && imgEl.dataset.loadedSrc === src && imgEl.classList.contains('loaded')) {
    return;
  }
  let triedFallback = false;
  imgEl.dataset.heroId = String(hero.id);
  imgEl.dataset.loadedSrc = src;
  imgEl.classList.remove('hidden');
  imgEl.classList.toggle('is-thumb', !cached?.cutout);
  imgEl.onload = () => {
    imgEl.classList.add('loaded');
    initialsEl?.classList.add('hidden');
  };
  imgEl.onerror = () => {
    if (!triedFallback && cached?.fallbackThumb && imgEl.src !== cached.fallbackThumb) {
      triedFallback = true;
      imgEl.dataset.loadedSrc = cached.fallbackThumb;
      imgEl.src = cached.fallbackThumb;
      return;
    }
    imgEl.classList.add('hidden');
    imgEl.classList.remove('loaded');
    initialsEl?.classList.remove('hidden');
  };
  imgEl.src = src;
}

function buildBattleFormation(squad, side) {
  const safe = Array.isArray(squad) ? squad.filter(Boolean) : [];
  const frontPriority = (pos) => (pos === 'TNK' ? 0 : pos === 'ATK' ? 1 : pos === 'TEK' ? 2 : 3);
  const ordered = [...safe].sort((a, b) => frontPriority(a.pos) - frontPriority(b.pos) || (b.rating || 0) - (a.rating || 0));

  // Frontline 3 closer to center, Backline 3 behind them with staggered vertical rows
  const isA = side === 'A';
  const slots = [
    { x: isA ? 31 : 69, y: 22 },
    { x: isA ? 34 : 66, y: 50 },
    { x: isA ? 31 : 69, y: 78 },
    { x: isA ? 13 : 87, y: 20 },
    { x: isA ? 11 : 89, y: 50 },
    { x: isA ? 13 : 87, y: 80 },
  ];

  return ordered.slice(0, 6).map((hero, idx) => {
    const slot = slots[idx] || { x: isA ? 22 : 78, y: 50 };
    return {
      key: `${side}-${hero.id}-${idx}`,
      side,
      hero,
      baseX: slot.x,
      baseY: slot.y,
      x: slot.x,
      y: slot.y,
      hp: 100,
      alive: true,
      el: null,
      imgEl: null,
      initEl: null,
      hpFillEl: null,
      dmgEl: null,
    };
  });
}

function getHeroBeamColor(hero, teamColor) {
  if (!hero) return teamColor || '#f59e0b';
  if (hero.pos === 'MYS') return '#c084fc';
  if (hero.pos === 'TEK') return '#38bdf8';
  if (hero.pos === 'TNK') return '#f59e0b';
  return teamColor || '#ef4444';
}

function renderLiveBattleView(container, result, handlers = {}) {
  const m = result.featuredMatch;
  const ctrl = {
    cancelled: false,
    finished: false,
    skirmishActive: true,
    speed: 1,
    liveScoreA: 0,
    liveScoreB: 0,
    roundIndex: 0,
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
    ctrl.skirmishActive = false;
    stopLiveMatchView();
    handlers.onFinish?.();
  };

  const roundEvents = Array.isArray(m.events)
    ? m.events.filter((ev) => ev.type !== 'pen' && ev.minute < 90)
    : [];
  const penEvent = Array.isArray(m.events)
    ? m.events.find((ev) => ev.type === 'pen' || ev.minute === 120)
    : null;

  const totalRounds = Math.max(1, roundEvents.length);
  const winnerIsA = m.winnerId === m.playerA.id;
  const hasFinalDuel = Boolean(m.decidedBy === 'penalties' && m.penalties);

  const unitsA = buildBattleFormation(m.playerA.squad, 'A');
  const unitsB = buildBattleFormation(m.playerB.squad, 'B');
  const allUnits = [...unitsA, ...unitsB];

  const renderUnitsHtml = (units, team) =>
    units
      .map(
        (u) => `
          <div
            class="arena-unit side-${u.side.toLowerCase()}"
            data-unit-key="${escapeHtml(u.key)}"
            data-hero-id="${escapeHtml(String(u.hero.id))}"
            style="left:${u.x}%;top:${u.y}%;--team-accent:${escapeHtml(team.color)}"
          >
            <div class="arena-unit-dmg hidden"></div>
            <div class="arena-unit-avatar">
              <span class="arena-unit-initials">${escapeHtml(getInitials(u.hero.name))}</span>
              <img class="arena-unit-img hidden" alt="${escapeHtml(u.hero.name)}" />
              <span class="arena-unit-pos">${escapeHtml(u.hero.pos || 'ATK')}</span>
              <span class="arena-unit-ko-tag">KO</span>
            </div>
            <div class="arena-unit-hp">
              <div class="arena-unit-hp-fill" style="width:100%"></div>
            </div>
            <div class="arena-unit-name">${escapeHtml(shortName(u.hero.name, true))}</div>
          </div>
        `
      )
      .join('');

  container.innerHTML = `
    <main class="screen screen-fixed live-match-screen battle-live-screen" id="live-match-screen">
      <header class="live-topbar">
        <div class="live-brand-wrap">
          <span class="live-pill is-battle"><span class="live-dot"></span>SAVAŞ</span>
          <span class="live-subtitle">${result.isTournament ? '6v6 Arena Turnuvası' : '6v6 MCU Takım Savaşı'}</span>
        </div>
        <div class="live-topbar-actions">
          <button type="button" id="live-speed-btn" class="live-ctrl-btn" aria-label="Oynatma hızı">1x</button>
          <button type="button" id="live-skip-btn" class="live-ctrl-btn live-skip-btn">Sonuca Geç</button>
        </div>
      </header>

      <div class="live-layout-grid battle-layout-grid">
        <section class="battle-arena-col" aria-label="6v6 Marvel takım savaş arenası">
          <div class="battle-stage battle-team-stage" id="battle-stage">
            <div class="battle-stage-bg" aria-hidden="true"></div>
            <div class="battle-arena-rift" aria-hidden="true"></div>

            <svg class="battle-fx-svg" id="battle-fx-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>

            <div class="battle-units-layer" id="battle-units-layer">
              ${renderUnitsHtml(unitsA, m.playerA)}
              ${renderUnitsHtml(unitsB, m.playerB)}
            </div>

            <div class="battle-overlay-hud">
              <div class="battle-callout hidden" id="battle-callout"></div>
              <div class="battle-combo-pill hidden" id="battle-combo-pill"></div>
            </div>
          </div>
        </section>

        <section class="live-side-col">
          <div class="live-scoreboard battle-hud" aria-label="Takım savaş durumu">
            <div class="live-sb-row">
              <div class="live-sb-team">
                <span class="chip-dot" style="background:${escapeHtml(m.playerA.color)}"></span>
                <span class="live-sb-name">${escapeHtml(m.playerA.name)}</span>
                <span class="battle-alive-pill" id="battle-alive-a">${unitsA.length}/${unitsA.length}</span>
              </div>
              <div class="live-sb-center">
                <div class="live-sb-score display-num">
                  <span id="live-score-a">0</span>
                  <span class="live-sb-sep">-</span>
                  <span id="live-score-b">0</span>
                </div>
                <span class="live-clock-pill battle-round-pill display-num" id="live-clock-pill">ÇARPIŞMA</span>
              </div>
              <div class="live-sb-team right">
                <span class="battle-alive-pill" id="battle-alive-b">${unitsB.length}/${unitsB.length}</span>
                <span class="live-sb-name">${escapeHtml(m.playerB.name)}</span>
                <span class="chip-dot" style="background:${escapeHtml(m.playerB.color)}"></span>
              </div>
            </div>

            <div class="battle-hp-grid" aria-label="Takım can barları">
              <div class="battle-hp-unit">
                <div class="battle-hp-track">
                  <div class="battle-hp-fill side-a" id="battle-hp-a" style="width:100%;--hp-color:${escapeHtml(m.playerA.color)}"></div>
                </div>
                <span class="battle-hp-val display-num" id="battle-hp-val-a">100%</span>
              </div>
              <div class="battle-hp-unit side-b">
                <span class="battle-hp-val display-num" id="battle-hp-val-b">100%</span>
                <div class="battle-hp-track">
                  <div class="battle-hp-fill side-b" id="battle-hp-b" style="width:100%;--hp-color:${escapeHtml(m.playerB.color)}"></div>
                </div>
              </div>
            </div>

            <div class="live-progress-track">
              <div class="live-progress-fill is-battle" id="live-progress-fill" style="width:0%"></div>
            </div>
          </div>

          <section class="live-feed-box" aria-label="Savaş günlüğü">
            <div class="section-label"><span>Savaş Günlüğü</span><span id="live-feed-status">6v6 Çarpışma!</span></div>
            <div class="live-feed-list" id="live-feed-list">
              <div class="live-feed-item muted">Tüm ekip aynı anda kozmik arenada savaşa girdi!</div>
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
  const aliveAEl = container.querySelector('#battle-alive-a');
  const aliveBEl = container.querySelector('#battle-alive-b');
  const hpBarAEl = container.querySelector('#battle-hp-a');
  const hpValAEl = container.querySelector('#battle-hp-val-a');
  const hpBarBEl = container.querySelector('#battle-hp-b');
  const hpValBEl = container.querySelector('#battle-hp-val-b');
  const stageEl = container.querySelector('#battle-stage');
  const fxSvgEl = container.querySelector('#battle-fx-svg');
  const calloutEl = container.querySelector('#battle-callout');
  const comboPillEl = container.querySelector('#battle-combo-pill');

  // Bind DOM refs for all 12 arena units
  for (const u of allUnits) {
    const el = container.querySelector(`[data-unit-key="${u.key}"]`);
    if (!el) continue;
    u.el = el;
    u.imgEl = el.querySelector('.arena-unit-img');
    u.initEl = el.querySelector('.arena-unit-initials');
    u.hpFillEl = el.querySelector('.arena-unit-hp-fill');
    u.dmgEl = el.querySelector('.arena-unit-dmg');
    applyPortraitToElement(u.imgEl, u.initEl, u.hero);
  }

  // Prefetch all 12 MCU portraits simultaneously
  const allHeroes = allUnits.map((u) => u.hero);
  if (allHeroes.length > 0) {
    ctrl.portraitJob = fetchPortraitsBatch(
      allHeroes,
      (hero) => {
        if (ctrl.cancelled || ctrl.finished) return;
        const heroIdStr = String(hero.id);
        for (const u of allUnits) {
          if (String(u.hero.id) === heroIdStr) {
            applyPortraitToElement(u.imgEl, u.initEl, hero);
          }
        }
      },
      6
    );
  }

  speedBtn?.addEventListener('click', () => {
    ctrl.speed = ctrl.speed === 1 ? 2 : 1;
    speedBtn.textContent = `${ctrl.speed}x`;
    speedBtn.classList.toggle('active', ctrl.speed === 2);
  });

  skipBtn?.addEventListener('click', finishOnce);

  const getAliveUnits = (side) => (side === 'A' ? unitsA : unitsB).filter((u) => u.alive);

  const findUnit = (side, hero) => {
    const pool = side === 'A' ? unitsA : unitsB;
    const alivePool = pool.filter((u) => u.alive);
    if (hero) {
      const exactAlive = alivePool.find((u) => String(u.hero.id) === String(hero.id));
      if (exactAlive) return exactAlive;
    }
    if (alivePool.length > 0) {
      return alivePool[Math.floor(Math.random() * alivePool.length)];
    }
    return pool[0] || null;
  };

  const moveUnit = (unit, x, y, durationMs = 340) => {
    if (!unit?.el) return;
    unit.x = Math.max(8, Math.min(92, x));
    unit.y = Math.max(14, Math.min(86, y));
    const dur = Math.max(80, Math.round(durationMs / ctrl.speed));
    unit.el.style.transitionDuration = `${dur}ms`;
    unit.el.style.left = `${unit.x}%`;
    unit.el.style.top = `${unit.y}%`;
  };

  const syncTeamHud = () => {
    const calcTeam = (units) => {
      if (units.length === 0) return { pct: 0, alive: 0 };
      const sum = units.reduce((acc, u) => acc + Math.max(0, u.hp), 0);
      return {
        pct: Math.round(sum / units.length),
        alive: units.filter((u) => u.alive).length,
      };
    };
    const statA = calcTeam(unitsA);
    const statB = calcTeam(unitsB);

    if (hpBarAEl) {
      hpBarAEl.style.width = `${statA.pct}%`;
      hpBarAEl.classList.toggle('is-low', statA.pct <= 32);
    }
    if (hpValAEl) hpValAEl.textContent = `${statA.pct}%`;
    if (aliveAEl) aliveAEl.textContent = `${statA.alive}/${unitsA.length}`;

    if (hpBarBEl) {
      hpBarBEl.style.width = `${statB.pct}%`;
      hpBarBEl.classList.toggle('is-low', statB.pct <= 32);
    }
    if (hpValBEl) hpValBEl.textContent = `${statB.pct}%`;
    if (aliveBEl) aliveBEl.textContent = `${statB.alive}/${unitsB.length}`;
  };

  const showUnitFloat = (unit, text, variant = 'dmg') => {
    if (!unit?.dmgEl) return;
    unit.dmgEl.textContent = text;
    unit.dmgEl.className = `arena-unit-dmg is-${variant}`;
    void unit.dmgEl.offsetWidth;
    schedule(() => {
      unit.dmgEl?.classList.add('hidden');
    }, 680);
  };

  const damageUnit = (unit, amount, { allowKo = true, minFloor = 0 } = {}) => {
    if (!unit || !unit.alive) return false;
    const rawNext = unit.hp - amount;
    const nextHp = allowKo ? Math.max(0, rawNext) : Math.max(minFloor, rawNext);
    unit.hp = Math.round(nextHp);
    if (unit.hpFillEl) {
      unit.hpFillEl.style.width = `${unit.hp}%`;
      unit.hpFillEl.classList.toggle('is-low', unit.hp <= 35);
    }
    let knockedOut = false;
    if (allowKo && unit.hp <= 0) {
      unit.alive = false;
      unit.el?.classList.add('is-ko');
      knockedOut = true;
    }
    syncTeamHud();
    return knockedOut;
  };

  const pulseUnitClass = (unit, cls, ms = 420) => {
    if (!unit?.el) return;
    unit.el.classList.remove(cls);
    void unit.el.offsetWidth;
    unit.el.classList.add(cls);
    schedule(() => {
      unit.el?.classList.remove(cls);
    }, ms);
  };

  const spawnBeam = (x1, y1, x2, y2, color, heavy = false) => {
    if (!fxSvgEl) return;
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', heavy ? 'fx-beam-group is-heavy' : 'fx-beam-group');

    const outer = document.createElementNS(SVG_NS, 'line');
    outer.setAttribute('x1', String(x1));
    outer.setAttribute('y1', String(y1));
    outer.setAttribute('x2', String(x2));
    outer.setAttribute('y2', String(y2));
    outer.setAttribute('stroke', color || '#f59e0b');
    outer.setAttribute('stroke-width', heavy ? '3.4' : '1.7');
    outer.setAttribute('stroke-linecap', 'round');
    outer.setAttribute('opacity', heavy ? '0.88' : '0.62');

    const core = document.createElementNS(SVG_NS, 'line');
    core.setAttribute('x1', String(x1));
    core.setAttribute('y1', String(y1));
    core.setAttribute('x2', String(x2));
    core.setAttribute('y2', String(y2));
    core.setAttribute('stroke', '#fff7d6');
    core.setAttribute('stroke-width', heavy ? '1.35' : '0.65');
    core.setAttribute('stroke-linecap', 'round');

    g.appendChild(outer);
    g.appendChild(core);
    fxSvgEl.appendChild(g);

    schedule(() => {
      g.remove();
    }, heavy ? 460 : 320);
  };

  const spawnBurst = (x, y, color, big = false) => {
    if (!fxSvgEl) return;
    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('cx', String(x));
    ring.setAttribute('cy', String(y));
    ring.setAttribute('r', big ? '9' : '5');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', color || '#f59e0b');
    ring.setAttribute('stroke-width', big ? '2.2' : '1.2');
    ring.setAttribute('class', big ? 'fx-burst-ring is-big' : 'fx-burst-ring');
    fxSvgEl.appendChild(ring);

    schedule(() => {
      ring.remove();
    }, big ? 480 : 340);
  };

  const showCallout = (text, variant = 'hit') => {
    if (!calloutEl) return;
    calloutEl.textContent = text;
    calloutEl.className = `battle-callout is-${variant}`;
    void calloutEl.offsetWidth;
  };

  const hideCallout = () => {
    calloutEl?.classList.add('hidden');
  };

  const showCombo = (assistHero) => {
    if (!comboPillEl) return;
    if (assistHero?.name) {
      comboPillEl.textContent = `⚡ Takım Kombosu: ${assistHero.name}`;
      comboPillEl.classList.remove('hidden');
    } else {
      comboPillEl.classList.add('hidden');
    }
  };

  const popScore = (side) => {
    const el = side === 'A' ? scoreAEl : scoreBEl;
    if (!el) return;
    el.classList.remove('score-pop');
    void el.offsetWidth;
    el.classList.add('score-pop');
  };

  const prependFeed = (ev) => {
    if (!feedListEl) return;
    const item = document.createElement('div');
    item.className = `live-feed-item ${ev.type === 'goal' || ev.type === 'pen' ? 'is-goal' : ev.type === 'post' ? 'is-post' : ''}`;
    const roundLabel = ev.type === 'pen' || ev.minute === 120 ? 'FİN' : `R${ev.round || ctrl.roundIndex}`;
    item.innerHTML = `
      <span class="live-feed-min">${escapeHtml(roundLabel)}</span>
      <span class="chip-dot" style="background:${escapeHtml(ev.teamColor || '#e2ac49')}"></span>
      <span class="live-feed-text">${escapeHtml(ev.text)}</span>
    `;
    feedListEl.prepend(item);
    while (feedListEl.children.length > 5) {
      feedListEl.lastElementChild?.remove();
    }
  };

  // Continuous simultaneous team skirmish: multiple heroes clash & exchange fire at once!
  const triggerSkirmishExchange = (excludeKeys = new Set(), count = 2) => {
    const aliveA = getAliveUnits('A').filter((u) => !excludeKeys.has(u.key));
    const aliveB = getAliveUnits('B').filter((u) => !excludeKeys.has(u.key));
    if (aliveA.length === 0 || aliveB.length === 0) return;

    const pickPoolA = [...aliveA].sort(() => Math.random() - 0.5);
    const pickPoolB = [...aliveB].sort(() => Math.random() - 0.5);
    const pairs = Math.min(count, pickPoolA.length, pickPoolB.length);
    for (let i = 0; i < pairs; i += 1) {
      const uA = pickPoolA[i];
      const uB = pickPoolB[i];
      const aShoots = Math.random() < (winnerIsA ? 0.56 : 0.44);
      const shooter = aShoots ? uA : uB;
      const target = aShoots ? uB : uA;
      const teamColor = aShoots ? m.playerA.color : m.playerB.color;

      // Dynamic battle movement: weave slightly around combat position
      const jitterX = (Math.random() - 0.5) * 8;
      const jitterY = (Math.random() - 0.5) * 10;
      const forwardShift = shooter.side === 'A' ? 7 : -7;
      moveUnit(shooter, shooter.baseX + forwardShift + jitterX, shooter.baseY + jitterY, 340);

      const beamColor = getHeroBeamColor(shooter.hero, teamColor);
      spawnBeam(shooter.x, shooter.y, target.x, target.y, beamColor, false);
      spawnBurst(target.x, target.y, beamColor, false);
      pulseUnitClass(shooter, 'is-attacking', 300);
      pulseUnitClass(target, 'is-hit', 280);

      // Chip damage stays above safe floor so big clashes deliver dramatic knockouts
      const targetIsWinnerSide = (target.side === 'A') === winnerIsA;
      const floor = targetIsWinnerSide ? 42 : 24;
      damageUnit(target, 4 + Math.floor(Math.random() * 5), { allowKo: false, minFloor: floor });

      schedule(() => {
        if (!shooter.alive) return;
        moveUnit(shooter, shooter.baseX + (Math.random() - 0.5) * 5, shooter.baseY + (Math.random() - 0.5) * 6, 380);
      }, 340);
    }
  };

  const runAmbientSkirmish = () => {
    if (!ctrl.skirmishActive || ctrl.cancelled || ctrl.finished) return;
    triggerSkirmishExchange(new Set(), 2);
    schedule(runAmbientSkirmish, 520);
  };

  const finishBattleSequence = () => {
    ctrl.skirmishActive = false;
    showCombo(null);
    const winners = winnerIsA ? unitsA : unitsB;
    const losers = winnerIsA ? unitsB : unitsA;
    const winnerTeam = winnerIsA ? m.playerA : m.playerB;

    // Synchronized final team barrage knocking out any remaining enemies
    const standingLosers = losers.filter((u) => u.alive);
    const standingWinners = winners.filter((u) => u.alive);

    if (standingLosers.length > 0 && standingWinners.length > 0) {
      showCallout('SON TAKIM TAARRUZU!', 'hit');
      standingWinners.forEach((wUnit, idx) => {
        const target = standingLosers[idx % standingLosers.length];
        const beamColor = getHeroBeamColor(wUnit.hero, winnerTeam.color);
        moveUnit(wUnit, winnerIsA ? 44 : 56, wUnit.baseY, 360);
        spawnBeam(wUnit.x, wUnit.y, target.x, target.y, beamColor, true);
        spawnBurst(target.x, target.y, beamColor, true);
      });
      stageEl?.classList.add('is-shake');
      sound.goal();

      schedule(() => {
        stageEl?.classList.remove('is-shake');
        standingLosers.forEach((lUnit) => {
          damageUnit(lUnit, 100, { allowKo: true });
          showUnitFloat(lUnit, 'KO!', 'dmg');
        });
      }, 340);
    }

    schedule(() => {
      // Winning team survivors celebrate near arena center
      winners.forEach((u, idx) => {
        if (!u.alive) return;
        u.el?.classList.add('is-winner');
        const col = idx < 3 ? (winnerIsA ? 42 : 58) : (winnerIsA ? 26 : 74);
        moveUnit(u, col, u.baseY, 460);
      });
      if (clockEl) clockEl.textContent = 'ZAFER';
      if (progressEl) progressEl.style.width = '100%';
      if (feedStatusEl) feedStatusEl.textContent = 'Savaş Sona Erdi';
      if (skipBtn) skipBtn.textContent = 'Sonuç Ekranı »';
      showCallout(`${winnerTeam.name.toUpperCase()} ARENAYI KAZANDI!`, 'victory');
      sound.whistle();
      schedule(finishOnce, 1450);
    }, standingLosers.length > 0 ? 780 : 120);
  };

  const runFinalDuelSequence = () => {
    ctrl.skirmishActive = false;
    showCombo(null);
    if (clockEl) clockEl.textContent = 'FİNAL';
    if (feedStatusEl) feedStatusEl.textContent = 'Final Çarpışması!';
    showCallout('BERABERLİK · TÜM TAKIM FİNAL ÇARPIŞMASI!', 'duel');

    const atkSide = winnerIsA ? 'A' : 'B';
    const defSide = winnerIsA ? 'B' : 'A';
    const atkTeam = winnerIsA ? m.playerA : m.playerB;
    const winners = getAliveUnits(atkSide);
    const losers = getAliveUnits(defSide);

    // Everyone rushes toward the center line
    winners.forEach((u) => moveUnit(u, winnerIsA ? 43 : 57, u.baseY, 480));
    losers.forEach((u) => moveUnit(u, winnerIsA ? 58 : 42, u.baseY, 480));
    sound.kick();

    schedule(() => {
      winners.forEach((wUnit, idx) => {
        const target = losers[idx % Math.max(1, losers.length)];
        if (!target) return;
        const color = getHeroBeamColor(wUnit.hero, atkTeam.color);
        pulseUnitClass(wUnit, 'is-attacking', 440);
        spawnBeam(wUnit.x, wUnit.y, target.x, target.y, color, true);
        spawnBurst(target.x, target.y, color, true);
      });
      stageEl?.classList.add('is-shake');
      sound.goal();
    }, 640);

    schedule(() => {
      stageEl?.classList.remove('is-shake');
      losers.forEach((lUnit) => {
        damageUnit(lUnit, 100, { allowKo: true });
        showUnitFloat(lUnit, 'KO!', 'dmg');
      });
      showCallout(`FİNAL ÇARPIŞMASI: ${m.penalties.a} - ${m.penalties.b}`, 'victory');
      if (penEvent) prependFeed(penEvent);
    }, 1020);

    schedule(() => {
      finishBattleSequence();
    }, 1950);
  };

  const runNextRound = () => {
    if (ctrl.cancelled || ctrl.finished) return;

    if (ctrl.roundIndex >= roundEvents.length) {
      if (hasFinalDuel) {
        runFinalDuelSequence();
      } else {
        finishBattleSequence();
      }
      return;
    }

    const ev = roundEvents[ctrl.roundIndex];
    ctrl.roundIndex += 1;
    hideCallout();

    const atkSide = ev.attackingSide || ev.side || 'A';
    const defSide = atkSide === 'A' ? 'B' : 'A';
    const isAtkA = atkSide === 'A';
    const atkTeam = isAtkA ? m.playerA : m.playerB;

    const atkUnit = findUnit(atkSide, ev.attacker || ev.scorer || ev.shooter);
    const defUnit = findUnit(defSide, ev.defender || ev.keeper);
    const assistUnit =
      ev.type === 'goal' && ev.assist
        ? getAliveUnits(atkSide).find((u) => String(u.hero.id) === String(ev.assist.id) && u.key !== atkUnit?.key) || null
        : null;

    showCombo(assistUnit ? assistUnit.hero : null);

    if (clockEl) clockEl.textContent = `R${ctrl.roundIndex}/${totalRounds}`;
    if (progressEl) {
      progressEl.style.width = `${Math.min(92, Math.round((ctrl.roundIndex / totalRounds) * 92))}%`;
    }
    if (feedStatusEl) {
      feedStatusEl.textContent = `Çarpışma ${ctrl.roundIndex}/${totalRounds}`;
    }

    // 1) Spotlight heroes surge into the center while teammates clash simultaneously!
    const busyKeys = new Set([atkUnit?.key, defUnit?.key, assistUnit?.key].filter(Boolean));
    if (atkUnit && defUnit) {
      const dashX = isAtkA ? Math.min(47, atkUnit.baseX + 16) : Math.max(53, atkUnit.baseX - 16);
      const dashY = atkUnit.baseY * 0.55 + defUnit.y * 0.45;
      moveUnit(atkUnit, dashX, dashY, 320);
      pulseUnitClass(atkUnit, 'is-attacking', 560);
    }
    if (assistUnit && defUnit) {
      const aDashX = isAtkA ? Math.min(44, assistUnit.baseX + 13) : Math.max(56, assistUnit.baseX - 13);
      moveUnit(assistUnit, aDashX, assistUnit.baseY, 340);
      pulseUnitClass(assistUnit, 'is-attacking', 520);
    }

    // Background simultaneous team skirmish alongside the main clash!
    triggerSkirmishExchange(busyKeys, 2);
    sound.kick();

    // 2) Converging Energy Beams & Resolution
    schedule(() => {
      if (!atkUnit || !defUnit) return;
      const mainColor = getHeroBeamColor(atkUnit.hero, atkTeam.color);
      spawnBeam(atkUnit.x, atkUnit.y, defUnit.x, defUnit.y, mainColor, true);
      if (assistUnit) {
        spawnBeam(assistUnit.x, assistUnit.y, defUnit.x, defUnit.y, '#c084fc', true);
      }

      if (ev.type === 'goal') {
        spawnBurst(defUnit.x, defUnit.y, mainColor, true);
        stageEl?.classList.add('is-shake');
        schedule(() => stageEl?.classList.remove('is-shake'), 380);
        pulseUnitClass(defUnit, 'is-hit', 460);

        const defIsWinnerSide = (defSide === 'A') === winnerIsA;
        const aliveDefCount = getAliveUnits(defSide).length;
        // Scale hit damage so losing team loses heroes progressively, while winners keep survivors
        const hitDmg = defIsWinnerSide
          ? aliveDefCount > 3
            ? 48
            : 26
          : 55 + Math.floor(Math.random() * 25);
        const allowKo = !defIsWinnerSide || aliveDefCount > 3;
        const wasKo = damageUnit(defUnit, hitDmg, { allowKo, minFloor: 24 });

        showUnitFloat(defUnit, wasKo ? 'KO!' : `-${ev.damage || 24} HP`, 'dmg');
        if (isAtkA) {
          ctrl.liveScoreA += 1;
          if (scoreAEl) scoreAEl.textContent = String(ctrl.liveScoreA);
          popScore('A');
        } else {
          ctrl.liveScoreB += 1;
          if (scoreBEl) scoreBEl.textContent = String(ctrl.liveScoreB);
          popScore('B');
        }
        showCallout(
          wasKo
            ? `${atkUnit.hero.name} → ${defUnit.hero.name} NAKAVT!`
            : assistUnit
              ? `SÜPER KOMBO · ${atkUnit.hero.name}!`
              : `KRİTİK DARBE · ${atkUnit.hero.name}!`,
          'hit'
        );
        if (feedStatusEl) feedStatusEl.textContent = wasKo ? 'Nakavt!' : 'Kritik Darbe!';
        sound.goal();
      } else if (ev.type === 'save') {
        spawnBurst(defUnit.x, defUnit.y, '#38bdf8', true);
        pulseUnitClass(defUnit, 'is-blocking', 520);
        showUnitFloat(defUnit, 'BLOK!', 'block');
        showCallout(`BLOKLANDI · ${defUnit.hero.name}`, 'block');
        if (feedStatusEl) feedStatusEl.textContent = 'Kritik Savunma!';
        sound.save();
      } else {
        const dodgeY = defUnit.y < 50 ? defUnit.y + 14 : defUnit.y - 14;
        moveUnit(defUnit, defUnit.baseX + (defSide === 'A' ? -4 : 4), dodgeY, 260);
        pulseUnitClass(defUnit, 'is-dodging', 460);
        showUnitFloat(defUnit, 'SIYRILDI!', 'dodge');
        showCallout(`${defUnit.hero.name} SIYRILDI!`, 'dodge');
        if (feedStatusEl) feedStatusEl.textContent = 'Kıl Payı Kaçış!';
        sound.post();
      }

      prependFeed(ev);
    }, 340);

    // 3) Return heroes to formation flow & continue
    schedule(() => {
      if (atkUnit?.alive) moveUnit(atkUnit, atkUnit.baseX, atkUnit.baseY, 380);
      if (assistUnit?.alive) moveUnit(assistUnit, assistUnit.baseX, assistUnit.baseY, 380);
      if (defUnit?.alive) moveUnit(defUnit, defUnit.baseX, defUnit.baseY, 380);
    }, 1020);

    const roundDuration = ev.type === 'goal' ? 1650 : 1320;
    schedule(() => {
      runNextRound();
    }, roundDuration);
  };

  syncTeamHud();
  sound.whistle();
  showCallout('6v6 TAKIM SAVAŞI BAŞLADI!', 'duel');

  // Immediately kick off simultaneous team skirmishing + round clashes
  schedule(() => {
    runAmbientSkirmish();
  }, 320);

  schedule(() => {
    hideCallout();
    runNextRound();
  }, 780);
}

export function renderLiveMatchView(container, result, handlers = {}) {
  stopLiveMatchView();

  const m = result.featuredMatch;
  const isBattle = result.matchType === 'battle' || m.matchType === 'battle';
  if (isBattle) {
    renderLiveBattleView(container, result, handlers);
    return;
  }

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
      if (typeof ev.scoreA === 'number' && typeof ev.scoreB === 'number') {
        ctrl.liveGoalsA = ev.scoreA;
        ctrl.liveGoalsB = ev.scoreB;
        if (scoreAEl) scoreAEl.textContent = String(ctrl.liveGoalsA);
        if (scoreBEl) scoreBEl.textContent = String(ctrl.liveGoalsB);
        popScore(isA ? 'A' : 'B');
      } else if (isA) {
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
