import '../styles/penalty.css';

const ZONES_PRO = [
  { id: 'topLeft', label: 'Sol Üst 90', shortLabel: 'Sol 90', arrow: '↖', xPct: 22.8, yPct: 17.8, targetX: 0.228, targetY: 0.178, isCorner90: true },
  { id: 'center', label: 'Orta / Panenka', shortLabel: 'Orta', arrow: '↑', xPct: 50.0, yPct: 23.0, targetX: 0.500, targetY: 0.230, isCorner90: false },
  { id: 'topRight', label: 'Sağ Üst 90', shortLabel: 'Sağ 90', arrow: '↗', xPct: 77.2, yPct: 17.8, targetX: 0.772, targetY: 0.178, isCorner90: true },
  { id: 'bottomLeft', label: 'Sol Alt', shortLabel: 'Sol Alt', arrow: '↙', xPct: 23.6, yPct: 34.8, targetX: 0.236, targetY: 0.348, isCorner90: false },
  { id: 'bottomRight', label: 'Sağ Alt', shortLabel: 'Sağ Alt', arrow: '↘', xPct: 76.4, yPct: 34.8, targetX: 0.764, targetY: 0.348, isCorner90: false },
];

const ZONES_CLASSIC = [
  { id: 'bottomLeft', label: 'Sol', shortLabel: 'Sol', arrow: '←', xPct: 25.2, yPct: 27.0, targetX: 0.252, targetY: 0.270, isCorner90: false },
  { id: 'center', label: 'Orta', shortLabel: 'Orta', arrow: '↑', xPct: 50.0, yPct: 27.0, targetX: 0.500, targetY: 0.270, isCorner90: false },
  { id: 'bottomRight', label: 'Sağ', shortLabel: 'Sağ', arrow: '→', xPct: 74.8, yPct: 27.0, targetX: 0.748, targetY: 0.270, isCorner90: false },
];

const MODES = [
  { id: 'shootout', label: "5'li Düello" },
  { id: 'arcade', label: 'Seri Avcısı' },
  { id: 'local2p', label: '2 Kişilik' },
];

const MAX_ARCADE_HISTORY = 10;
const SHOOTOUT_ROUNDS = 5;
const WOODWORK_CHANCE_90 = 0.08;

/**
 * %100 adil, öngörülemez rastgelelik — sadece şut anında çağrılır.
 */
function rollFairFloat() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

function rollFairZone(zones) {
  const idx = Math.floor(rollFairFloat() * zones.length);
  return zones[Math.min(idx, zones.length - 1)];
}

function getZones(zoneMode) {
  return zoneMode === 'classic' ? ZONES_CLASSIC : ZONES_PRO;
}

function findZone(zoneMode, zoneId) {
  return getZones(zoneMode).find((z) => z.id === zoneId) || getZones(zoneMode)[0];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export const penaltyGame = {
  id: 'penalty',
  title: 'Penaltı Düellosu',
  subtitle: 'Gece Stadyumunda Köşeyi Seç ve Ağları Sars',
  category: 'sports',
  badge: 'Spor · 1-2 Kişi',
  accent: '#3bc47d',
  iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v5"/><path d="M6 4v5"/><path d="M18 4v5"/><circle cx="12" cy="15" r="5.5"/><polygon points="12 12.2 14.5 14 13.5 16.9 10.5 16.9 9.5 14" fill="currentColor" stroke="none"/></svg>`,
  rules: [
    "5'li Seri Düello: 5 tur boyunca sırayla şut çeker ve kaleni korursun. Eşitlik bozulmazsa Seri Penaltılar başlar.",
    'Seri Avcısı: Üst üste gol atarak kesintisiz seri ve yüksek skor kovala; üst 90 köşeleri ekstra puan kazandırır (%8 direk riski taşır).',
    '2 Kişilik Düello: Aynı cihazda sırayla oyna! Önce kaleci gizlice köşesini kilitler, ardından cihaz şutöre geçer.',
    'Kale içindeki hedeflere doğrudan dokunarak ya da alttaki yön butonlarını kullanarak şut/kurtarış seçebilirsin.',
    'Tam Adil Oyun: Yapay zekâ kaleci veya şutör asla önceden belirlenmez ve hiçbir gizli ipucu gösterilmez; karar tam şut anında adil rastgelelikle alınır.',
  ],

  mount(container, ctx = {}) {
    let disposed = false;
    let rafId = null;
    const timers = new Set();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    const initialStats = ctx.getStats?.() || {};

    const state = {
      mode: 'shootout', // 'shootout' | 'arcade' | 'local2p'
      zoneMode: 'pro', // 'pro' | 'classic'
      phase: 'aiming', // 'aiming' | 'keeper_pick' | 'handoff' | 'striker_pick' | 'animating' | 'gameover'

      // Shootout & 2P tracking
      homeKicks: [], // Array<'goal' | 'save' | 'post'>
      awayKicks: [],
      turnSide: 'home', // 'home' (Player 1 / SEN shoots) | 'away' (Player 2 / RAKIP shoots)
      winner: null, // 'home' | 'away' | null
      pendingKeeperZoneId: null, // Only used locally in local2p between keeper_pick -> striker_pick

      // Arcade tracking
      arcadeGoals: 0,
      arcadeSaved: 0,
      arcadePosts: 0,
      arcadeStreak: 0,
      arcadeBestStreak: Number(initialStats.bestStreak) || 0,
      arcadeTotalScore: 0,
      arcadeRunScore: 0,
      arcadeRunKicks: 0,
      arcadeHistory: [], // [{ shotZone, keeperZone, outcome }]

      // Active or last settled kick visualization
      activeKick: null, // { shotZone, keeperZone, outcome, shooterLabel, keeperLabel, startTime, duration, kickSoundFired, impactSoundFired }
      lastKick: null, // { shotZone, keeperZone, outcome, statusText }
      banner: null, // { text, variant: 'goal' | 'save' | 'post' }
    };

    // Build DOM skeleton once
    container.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'mg-pen-root';

    root.innerHTML = `
      <div class="mg-pen-modes" role="tablist" aria-label="Oyun Modları">
        ${MODES.map(
          (m) => `<button type="button" class="mg-pen-mode-btn" data-mode="${m.id}">${m.label}</button>`
        ).join('')}
      </div>

      <div class="mg-pen-subbar">
        <div class="mg-pen-zone-toggle" role="group" aria-label="Kale Bölge Modu">
          <button type="button" class="mg-pen-zone-pill" data-zone-mode="pro">5 Bölge Pro</button>
          <button type="button" class="mg-pen-zone-pill" data-zone-mode="classic">3 Bölge Klasik</button>
        </div>
        <button type="button" class="mg-pen-reset-btn" data-action="reset">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>
          <span>Sıfırla</span>
        </button>
      </div>

      <div class="mg-pen-hud" data-role="hud"></div>

      <div class="mg-pen-pitch-wrap">
        <canvas class="mg-pen-canvas" data-role="canvas"></canvas>
        <div class="mg-pen-goal-overlay" data-role="reticles"></div>
        <div class="mg-pen-banner" data-role="banner"></div>
        <div class="mg-pen-handoff hidden" data-role="handoff"></div>
        <div class="mg-pen-matchover hidden" data-role="matchover"></div>
      </div>

      <div class="mg-pen-status" data-role="status"></div>

      <div class="mg-pen-controls" data-role="controls"></div>

      <div class="mg-pen-history hidden" data-role="history"></div>
    `;

    container.appendChild(root);

    const modeButtons = Array.from(root.querySelectorAll('[data-mode]'));
    const zoneModeButtons = Array.from(root.querySelectorAll('[data-zone-mode]'));
    const resetBtn = root.querySelector('[data-action="reset"]');
    const hudEl = root.querySelector('[data-role="hud"]');
    const pitchWrapEl = root.querySelector('.mg-pen-pitch-wrap');
    const canvas = root.querySelector('[data-role="canvas"]');
    const reticlesEl = root.querySelector('[data-role="reticles"]');
    const bannerEl = root.querySelector('[data-role="banner"]');
    const handoffEl = root.querySelector('[data-role="handoff"]');
    const matchoverEl = root.querySelector('[data-role="matchover"]');
    const statusEl = root.querySelector('[data-role="status"]');
    const controlsEl = root.querySelector('[data-role="controls"]');
    const historyEl = root.querySelector('[data-role="history"]');

    const g2d = canvas.getContext('2d');
    let canvasCssW = 360;
    let canvasCssH = 272;

    function syncCanvasSize() {
      const rect = pitchWrapEl.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 360));
      const h = Math.max(180, Math.round(rect.height || Math.round(w / 1.32)));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvasCssW = w;
      canvasCssH = h;
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!disposed) syncCanvasSize();
      });
      resizeObserver.observe(pitchWrapEl);
    }
    const onWinResize = () => {
      if (!disposed) syncCanvasSize();
    };
    window.addEventListener('resize', onWinResize);
    syncCanvasSize();

    // Flush unrecorded Arcade run when leaving/resetting
    function flushArcadeRun() {
      if (state.mode !== 'arcade') return;
      if (state.arcadeRunKicks > 0 && state.arcadeRunScore > 0) {
        ctx.recordResult?.({
          outcome: state.arcadeStreak >= 3 ? 'win' : 'loss',
          score: state.arcadeRunScore,
        });
      }
      state.arcadeRunKicks = 0;
      state.arcadeRunScore = 0;
    }

    function resetCurrentMode(playWhistle = true) {
      if (state.mode === 'arcade') {
        flushArcadeRun();
      }
      state.homeKicks = [];
      state.awayKicks = [];
      state.turnSide = 'home';
      state.winner = null;
      state.pendingKeeperZoneId = null;

      state.arcadeGoals = 0;
      state.arcadeSaved = 0;
      state.arcadePosts = 0;
      state.arcadeStreak = 0;
      state.arcadeTotalScore = 0;
      state.arcadeRunScore = 0;
      state.arcadeRunKicks = 0;
      state.arcadeHistory = [];

      state.activeKick = null;
      state.lastKick = null;
      state.banner = null;

      state.phase = state.mode === 'local2p' ? 'keeper_pick' : 'aiming';

      if (playWhistle) {
        ctx.sound?.whistle?.();
      }
      renderUI();
    }

    function switchMode(newMode) {
      if (state.phase === 'animating' || state.mode === newMode) return;
      if (state.mode === 'arcade') {
        flushArcadeRun();
      }
      state.mode = newMode;
      ctx.sound?.click?.();
      resetCurrentMode(true);
    }

    function switchZoneMode(newZoneMode) {
      if (state.phase === 'animating' || state.zoneMode === newZoneMode) return;
      if (state.mode === 'local2p' && (state.phase === 'handoff' || state.phase === 'striker_pick')) {
        return; // 2P kaleci seçimini kilitledikten sonra bölge modu değişmez
      }
      state.zoneMode = newZoneMode;
      ctx.sound?.click?.();
      renderUI();
    }

    function evaluateShootoutWinner() {
      const hg = state.homeKicks.filter((r) => r === 'goal').length;
      const ag = state.awayKicks.filter((r) => r === 'goal').length;
      const hc = state.homeKicks.length;
      const ac = state.awayKicks.length;

      // İlk 5 seri içinde matematiksel erken galibiyet kontrolü
      if (hc <= SHOOTOUT_ROUNDS && ac <= SHOOTOUT_ROUNDS) {
        const homeRem = SHOOTOUT_ROUNDS - hc;
        const awayRem = SHOOTOUT_ROUNDS - ac;
        if (hg - ag > awayRem) return 'home';
        if (ag - hg > homeRem) return 'away';
        if (hc === SHOOTOUT_ROUNDS && ac === SHOOTOUT_ROUNDS) {
          if (hg > ag) return 'home';
          if (ag > hg) return 'away';
        }
        return null;
      }

      // Seri Penaltılar (Sudden Death): iki taraf da eşit sayıda şut çektiğinde fark varsa biter
      if (hc === ac && hg !== ag) {
        return hg > ag ? 'home' : 'away';
      }
      return null;
    }

    function isPlayerActingAsKeeper() {
      if (state.mode === 'shootout') {
        return state.turnSide === 'away' && state.phase === 'aiming';
      }
      if (state.mode === 'local2p') {
        return state.phase === 'keeper_pick';
      }
      return false;
    }

    function handleZoneSelect(zoneId) {
      if (disposed || state.phase === 'animating' || state.phase === 'gameover') return;
      const zones = getZones(state.zoneMode);
      const pickedZone = findZone(state.zoneMode, zoneId);

      // 2 KİŞİLİK DÜELLO
      if (state.mode === 'local2p') {
        if (state.phase === 'keeper_pick') {
          state.pendingKeeperZoneId = pickedZone.id;
          state.phase = 'handoff';
          state.banner = null;
          ctx.sound?.click?.();
          renderUI();
          return;
        }
        if (state.phase === 'striker_pick') {
          const keeperZone = findZone(state.zoneMode, state.pendingKeeperZoneId);
          state.pendingKeeperZoneId = null;
          const outcome = pickedZone.id === keeperZone.id ? 'save' : 'goal';
          launchKick({
            shotZone: pickedZone,
            keeperZone,
            outcome,
            shooterLabel: state.turnSide === 'home' ? 'Oyuncu 1' : 'Oyuncu 2',
            keeperLabel: state.turnSide === 'home' ? 'Oyuncu 2' : 'Oyuncu 1',
          });
          return;
        }
        return;
      }

      // 5'Lİ DÜELLO (vs AI)
      if (state.mode === 'shootout') {
        if (state.turnSide === 'home') {
          // Oyuncu şut çekiyor: AI kalecinin yönü TAM ŞU AN adil biçimde çekilir!
          const aiKeeperZone = rollFairZone(zones);
          let outcome = pickedZone.id === aiKeeperZone.id ? 'save' : 'goal';
          if (outcome === 'goal' && pickedZone.isCorner90 && rollFairFloat() < WOODWORK_CHANCE_90) {
            outcome = 'post';
          }
          launchKick({
            shotZone: pickedZone,
            keeperZone: aiKeeperZone,
            outcome,
            shooterLabel: 'Sen',
            keeperLabel: 'Rakip Kaleci',
          });
        } else {
          // Oyuncu kaleci: AI şutörün yönü TAM ŞU AN adil biçimde çekilir!
          const aiShotZone = rollFairZone(zones);
          let outcome = aiShotZone.id === pickedZone.id ? 'save' : 'goal';
          if (outcome === 'goal' && aiShotZone.isCorner90 && rollFairFloat() < WOODWORK_CHANCE_90) {
            outcome = 'post';
          }
          launchKick({
            shotZone: aiShotZone,
            keeperZone: pickedZone,
            outcome,
            shooterLabel: 'Rakip',
            keeperLabel: 'Sen (Kaleci)',
          });
        }
        return;
      }

      // SERİ AVCISI (Arcade vs AI)
      if (state.mode === 'arcade') {
        // AI kalecinin yönü TAM ŞU AN adil biçimde çekilir!
        const aiKeeperZone = rollFairZone(zones);
        let outcome = pickedZone.id === aiKeeperZone.id ? 'save' : 'goal';
        if (outcome === 'goal' && pickedZone.isCorner90 && rollFairFloat() < WOODWORK_CHANCE_90) {
          outcome = 'post';
        }
        launchKick({
          shotZone: pickedZone,
          keeperZone: aiKeeperZone,
          outcome,
          shooterLabel: 'Sen',
          keeperLabel: 'Kaleci',
        });
      }
    }

    function launchKick({ shotZone, keeperZone, outcome, shooterLabel, keeperLabel }) {
      state.phase = 'animating';
      state.banner = null;
      state.activeKick = {
        shotZone,
        keeperZone,
        outcome,
        shooterLabel,
        keeperLabel,
        startTime: performance.now(),
        duration: prefersReducedMotion ? 440 : 1080,
        kickSoundFired: false,
        impactSoundFired: false,
      };
      renderUI();
    }

    function triggerImpactFeedback(kick) {
      if (kick.impactSoundFired || disposed) return;
      kick.impactSoundFired = true;

      if (kick.outcome === 'goal') {
        ctx.sound?.goal?.();
        state.banner = { text: 'GOOOL!', variant: 'goal' };
      } else if (kick.outcome === 'post') {
        ctx.sound?.post?.();
        state.banner = { text: 'DİREK!', variant: 'post' };
      } else {
        ctx.sound?.save?.();
        state.banner = { text: 'KURTARDI!', variant: 'save' };
      }
      renderBanner();
    }

    function settleKick(kick) {
      if (disposed) return;
      if (!kick.impactSoundFired) {
        triggerImpactFeedback(kick);
      }

      const { shotZone, keeperZone, outcome, shooterLabel } = kick;
      let statusText = '';
      if (outcome === 'goal') {
        statusText = `GOOOL! ${shooterLabel} ${shotZone.label} köşesini buldu (Kaleci: ${keeperZone.shortLabel})`;
      } else if (outcome === 'post') {
        statusText = `DİREK! ${shooterLabel} ${shotZone.label} direğini sarstı`;
      } else {
        statusText = `KURTARDI! Kaleci ${keeperZone.label} köşeyi harika okudu`;
      }

      state.lastKick = { shotZone, keeperZone, outcome, statusText };
      state.activeKick = null;

      if (state.mode === 'arcade') {
        state.arcadeRunKicks += 1;
        if (outcome === 'goal') {
          const base = shotZone.isCorner90 ? 150 : 100;
          const pts = base + state.arcadeStreak * 25;
          state.arcadeGoals += 1;
          state.arcadeStreak += 1;
          state.arcadeBestStreak = Math.max(state.arcadeBestStreak, state.arcadeStreak);
          state.arcadeTotalScore += pts;
          state.arcadeRunScore += pts;
        } else {
          if (outcome === 'post') state.arcadePosts += 1;
          else state.arcadeSaved += 1;

          const prevStreak = state.arcadeStreak;
          const finishedRunScore = state.arcadeRunScore;
          state.arcadeStreak = 0;
          state.arcadeRunScore = 0;
          state.arcadeRunKicks = 0;

          if (finishedRunScore > 0 || prevStreak > 0) {
            ctx.recordResult?.({
              outcome: prevStreak >= 3 ? 'win' : 'loss',
              score: finishedRunScore,
            });
          }
        }

        state.arcadeHistory = [
          { shotZone, keeperZone, outcome },
          ...state.arcadeHistory,
        ].slice(0, MAX_ARCADE_HISTORY);
        state.phase = 'aiming';
        renderUI();
        return;
      }

      // Shootout or Local 2P
      if (state.turnSide === 'home') {
        state.homeKicks.push(outcome);
      } else {
        state.awayKicks.push(outcome);
      }

      const winner = evaluateShootoutWinner();
      if (winner) {
        state.winner = winner;
        state.phase = 'gameover';

        const hg = state.homeKicks.filter((r) => r === 'goal').length;
        const ag = state.awayKicks.filter((r) => r === 'goal').length;
        const playerSaves = state.awayKicks.filter((r) => r === 'save').length;

        if (state.mode === 'shootout') {
          if (winner === 'home') {
            ctx.sound?.win?.();
          } else {
            ctx.sound?.lose?.();
          }
          ctx.recordResult?.({
            outcome: winner === 'home' ? 'win' : 'loss',
            score: hg * 120 + playerSaves * 75 + (winner === 'home' ? 250 : 0),
          });
        } else {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'draw',
            score: Math.max(hg, ag) * 120 + 150,
          });
        }

        renderUI();
        return;
      }

      state.turnSide = state.turnSide === 'home' ? 'away' : 'home';
      state.phase = state.mode === 'local2p' ? 'keeper_pick' : 'aiming';
      renderUI();
    }

    // Event Delegation
    modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    });

    zoneModeButtons.forEach((btn) => {
      btn.addEventListener('click', () => switchZoneMode(btn.dataset.zoneMode));
    });

    resetBtn.addEventListener('click', () => {
      if (state.phase === 'animating') return;
      resetCurrentMode(true);
    });

    reticlesEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zone]');
      if (!btn) return;
      handleZoneSelect(btn.dataset.zone);
    });

    controlsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zone]');
      if (!btn) return;
      handleZoneSelect(btn.dataset.zone);
    });

    handoffEl.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="handoff-ready"]')) return;
      if (state.phase !== 'handoff') return;
      state.phase = 'striker_pick';
      ctx.sound?.whistle?.();
      renderUI();
    });

    matchoverEl.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="play-again"]')) return;
      resetCurrentMode(true);
    });

    function renderBanner() {
      if (!state.banner) {
        bannerEl.className = 'mg-pen-banner';
        bannerEl.textContent = '';
        return;
      }
      bannerEl.textContent = state.banner.text;
      bannerEl.className = `mg-pen-banner is-visible is-${state.banner.variant}`;
    }

    function renderHud() {
      if (state.mode === 'arcade') {
        hudEl.innerHTML = `
          <div class="mg-pen-arcade-stats">
            <div class="mg-pen-stat-card is-highlight">
              <span class="mg-pen-stat-val">${state.arcadeGoals}</span>
              <span class="mg-pen-stat-lbl">Gol</span>
            </div>
            <div class="mg-pen-stat-card">
              <span class="mg-pen-stat-val">${state.arcadeSaved + state.arcadePosts}</span>
              <span class="mg-pen-stat-lbl">Kaçan</span>
            </div>
            <div class="mg-pen-stat-card is-gold">
              <span class="mg-pen-stat-val">${state.arcadeStreak}</span>
              <span class="mg-pen-stat-lbl">Seri · R:${state.arcadeBestStreak}</span>
            </div>
            <div class="mg-pen-stat-card">
              <span class="mg-pen-stat-val">${state.arcadeTotalScore}</span>
              <span class="mg-pen-stat-lbl">Puan</span>
            </div>
          </div>
        `;
        return;
      }

      const is2p = state.mode === 'local2p';
      const homeName = is2p ? 'Oyuncu 1' : 'Sen';
      const awayName = is2p ? 'Oyuncu 2' : 'Rakip AI';
      const hg = state.homeKicks.filter((r) => r === 'goal').length;
      const ag = state.awayKicks.filter((r) => r === 'goal').length;

      const roundNum = Math.min(state.homeKicks.length, state.awayKicks.length) + 1;
      const roundLabel =
        state.phase === 'gameover'
          ? 'Maç Sonu'
          : roundNum > SHOOTOUT_ROUNDS
            ? `Seri Penaltı #${roundNum - SHOOTOUT_ROUNDS}`
            : `Tur ${roundNum} / ${SHOOTOUT_ROUNDS}`;

      let homeRole = '';
      let awayRole = '';
      if (state.phase !== 'gameover') {
        if (state.turnSide === 'home') {
          homeRole = 'Şutör';
          awayRole = 'Kaleci';
        } else {
          homeRole = 'Kaleci';
          awayRole = 'Şutör';
        }
      }

      const totalDots = Math.max(
        SHOOTOUT_ROUNDS,
        state.homeKicks.length,
        state.awayKicks.length,
        state.phase !== 'gameover' && roundNum > SHOOTOUT_ROUNDS ? roundNum : SHOOTOUT_ROUNDS
      );

      const renderLeds = (kicks, side) => {
        const items = [];
        for (let i = 0; i < totalDots; i++) {
          const res = kicks[i];
          const isCurrent =
            state.phase !== 'gameover' &&
            state.turnSide === side &&
            i === kicks.length;
          let cls = 'mg-pen-led';
          let sym = '';
          if (res === 'goal') {
            cls += ' is-goal';
            sym = '✓';
          } else if (res === 'save' || res === 'post') {
            cls += ' is-miss';
            sym = '✕';
          } else if (isCurrent) {
            cls += ' is-current';
          }
          items.push(`<span class="${cls}" aria-hidden="true">${sym}</span>`);
        }
        return items.join('');
      };

      hudEl.innerHTML = `
        <div class="mg-pen-scoreboard">
          <div class="mg-pen-score-row">
            <div class="mg-pen-team is-home">
              <span class="mg-pen-team-badge is-home"></span>
              <div class="mg-pen-team-meta">
                <span class="mg-pen-team-name">${homeName}</span>
                ${
                  homeRole
                    ? `<span class="mg-pen-team-role ${homeRole === 'Şutör' ? 'is-striker' : 'is-keeper'}">${homeRole}</span>`
                    : ''
                }
              </div>
            </div>

            <div class="mg-pen-score-center">
              <div class="mg-pen-score-digits">
                <span>${hg}</span>
                <span class="mg-pen-score-sep">:</span>
                <span>${ag}</span>
              </div>
              <span class="mg-pen-round-tag">${roundLabel}</span>
            </div>

            <div class="mg-pen-team is-away">
              <div class="mg-pen-team-meta">
                <span class="mg-pen-team-name">${awayName}</span>
                ${
                  awayRole
                    ? `<span class="mg-pen-team-role ${awayRole === 'Şutör' ? 'is-striker' : 'is-keeper'}">${awayRole}</span>`
                    : ''
                }
              </div>
              <span class="mg-pen-team-badge is-away"></span>
            </div>
          </div>

          <div class="mg-pen-leds-wrap">
            <div class="mg-pen-leds is-home">${renderLeds(state.homeKicks, 'home')}</div>
            <span class="mg-pen-led-mid">SERİ</span>
            <div class="mg-pen-leds is-away">${renderLeds(state.awayKicks, 'away')}</div>
          </div>
        </div>
      `;
    }

    function renderReticles() {
      const zones = getZones(state.zoneMode);
      const canAim =
        state.phase === 'aiming' ||
        state.phase === 'keeper_pick' ||
        state.phase === 'striker_pick';
      const keeperActive = isPlayerActingAsKeeper();

      reticlesEl.innerHTML = zones
        .map(
          (z) => `
          <button
            type="button"
            class="mg-pen-reticle ${keeperActive ? 'is-keeper-mode' : ''} ${canAim ? '' : 'is-hidden'}"
            data-zone="${z.id}"
            style="left: ${z.xPct}%; top: ${z.yPct}%;"
            aria-label="${z.label}"
            ${canAim ? '' : 'disabled tabindex="-1"'}
          ></button>
        `
        )
        .join('');
    }

    function renderOverlays() {
      // 2P Gizlilik Kalkanı
      if (state.mode === 'local2p' && state.phase === 'handoff') {
        const strikerName = state.turnSide === 'home' ? 'Oyuncu 1' : 'Oyuncu 2';
        const keeperName = state.turnSide === 'home' ? 'Oyuncu 2' : 'Oyuncu 1';
        handoffEl.classList.remove('hidden');
        handoffEl.innerHTML = `
          <span class="mg-pen-handoff-badge">Gizli Seçim Kilitlendi</span>
          <div class="mg-pen-handoff-title">Sıra ${strikerName}'de!</div>
          <div class="mg-pen-handoff-sub">${keeperName} köşesini gizlice seçti. Cihazı ${strikerName}'e uzat ve hazır olduğunda dokun.</div>
          <button type="button" class="mg-pen-handoff-btn" data-action="handoff-ready">Hazırım · Şutu Seç</button>
        `;
      } else {
        handoffEl.classList.add('hidden');
        handoffEl.innerHTML = '';
      }

      // Maç Sonu Katmanı
      if (state.phase === 'gameover' && state.winner) {
        const hg = state.homeKicks.filter((r) => r === 'goal').length;
        const ag = state.awayKicks.filter((r) => r === 'goal').length;
        const is2p = state.mode === 'local2p';
        const winTag = is2p
          ? 'Düello Tamamlandı'
          : state.winner === 'home'
            ? 'Şampiyonluk Zaferi'
            : 'Penaltılarda Kaybettin';
        const title = is2p
          ? state.winner === 'home'
            ? 'Oyuncu 1 Kazandı!'
            : 'Oyuncu 2 Kazandı!'
          : state.winner === 'home'
            ? 'Kupayı Kaldırdın!'
            : 'Rakip AI Kazandı';
        const isWinBadge = is2p || state.winner === 'home';

        matchoverEl.classList.remove('hidden');
        matchoverEl.innerHTML = `
          <span class="mg-pen-matchover-tag ${isWinBadge ? 'is-win' : 'is-loss'}">${winTag}</span>
          <div class="mg-pen-matchover-title">${title}</div>
          <div class="mg-pen-matchover-score">${hg} - ${ag}</div>
          <button type="button" class="mg-pen-handoff-btn" data-action="play-again">Yeni Seri Başlat</button>
        `;
      } else {
        matchoverEl.classList.add('hidden');
        matchoverEl.innerHTML = '';
      }
    }

    function renderStatus() {
      let cls = 'mg-pen-status';
      let msg = '';

      if (state.phase === 'animating' && state.activeKick) {
        msg = `${state.activeKick.shooterLabel} topa koşuyor...`;
      } else if (state.phase === 'gameover') {
        msg = state.lastKick?.statusText || 'Seri tamamlandı!';
        if (state.lastKick?.outcome === 'goal') cls += ' is-goal';
        else if (state.lastKick?.outcome === 'post') cls += ' is-post';
        else if (state.lastKick?.outcome === 'save') cls += ' is-save';
      } else if (state.mode === 'local2p') {
        if (state.phase === 'keeper_pick') {
          const keeper = state.turnSide === 'home' ? 'Oyuncu 2' : 'Oyuncu 1';
          msg = `${keeper} (Kaleci): Atlayacağın köşeyi gizlice seç`;
        } else if (state.phase === 'handoff') {
          msg = 'Kaleci seçimini kilitledi — cihazı şutöre ver';
        } else {
          const striker = state.turnSide === 'home' ? 'Oyuncu 1' : 'Oyuncu 2';
          msg = `${striker} (Şutör): Nereye vuracaksın?`;
        }
      } else if (state.mode === 'shootout') {
        if (state.turnSide === 'away') {
          msg = 'Kaleni koru! Rakip şut atacak — atlayacağın köşeyi seç';
        } else if (state.lastKick) {
          msg = state.lastKick.statusText;
          cls += ` is-${state.lastKick.outcome}`;
        } else {
          msg = 'Kaleye nişan al — köşeni seç ve ağları sars!';
        }
      } else {
        if (state.lastKick) {
          msg = state.lastKick.statusText;
          cls += ` is-${state.lastKick.outcome}`;
        } else {
          msg = 'Seri Avcısı: Üst üste goller at, rekorunu kır!';
        }
      }

      statusEl.className = cls;
      statusEl.textContent = msg;
    }

    function renderControls() {
      const zones = getZones(state.zoneMode);
      const disabled =
        state.phase === 'animating' ||
        state.phase === 'handoff' ||
        state.phase === 'gameover';
      const keeperActive = isPlayerActingAsKeeper();

      const activeId = state.activeKick
        ? keeperActive
          ? state.activeKick.keeperZone.id
          : state.activeKick.shotZone.id
        : null;

      const renderButton = (z) => {
        let extraCls = '';
        if (keeperActive) extraCls += ' is-keeper-btn';
        if (state.phase === 'animating' && activeId === z.id) {
          extraCls += ' is-picked';
        } else if (
          state.mode === 'arcade' &&
          state.phase !== 'animating' &&
          state.lastKick &&
          state.lastKick.shotZone.id === z.id
        ) {
          extraCls += ` is-last-${state.lastKick.outcome}`;
        }

        const bonusHtml =
          z.isCorner90 && state.mode === 'arcade' && !keeperActive
            ? '<span class="mg-pen-shot-bonus">+50% Puan</span>'
            : '';

        return `
          <button
            type="button"
            class="mg-pen-shot-btn${extraCls}"
            data-zone="${z.id}"
            ${disabled ? 'disabled' : ''}
          >
            <span class="mg-pen-shot-arrow">${z.arrow}</span>
            <span class="mg-pen-shot-label">${z.label}</span>
            ${bonusHtml}
          </button>
        `;
      };

      if (state.zoneMode === 'classic') {
        controlsEl.innerHTML = `
          <div class="mg-pen-btn-row cols-3">
            ${zones.map(renderButton).join('')}
          </div>
        `;
      } else {
        const topRow = zones.slice(0, 3);
        const bottomRow = zones.slice(3, 5);
        controlsEl.innerHTML = `
          <div class="mg-pen-btn-row cols-3">
            ${topRow.map(renderButton).join('')}
          </div>
          <div class="mg-pen-btn-row cols-2">
            ${bottomRow.map(renderButton).join('')}
          </div>
        `;
      }
    }

    function renderHistory() {
      if (state.mode !== 'arcade' || state.arcadeHistory.length === 0) {
        historyEl.classList.add('hidden');
        historyEl.innerHTML = '';
        return;
      }
      historyEl.classList.remove('hidden');
      historyEl.innerHTML = state.arcadeHistory
        .map(
          (item, idx) => `
          <span
            class="mg-pen-hist-dot is-${item.outcome} ${idx === 0 ? 'is-latest' : ''}"
            title="${item.shotZone.label}"
          >${item.shotZone.arrow}</span>
        `
        )
        .join('');
    }

    function renderUI() {
      if (disposed) return;

      const isAnimating = state.phase === 'animating';
      const lockZoneSwitch =
        isAnimating ||
        (state.mode === 'local2p' &&
          (state.phase === 'handoff' || state.phase === 'striker_pick'));

      modeButtons.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
        btn.disabled = isAnimating;
      });

      zoneModeButtons.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.zoneMode === state.zoneMode);
        btn.disabled = lockZoneSwitch;
      });

      resetBtn.disabled = isAnimating;

      renderHud();
      renderReticles();
      renderBanner();
      renderOverlays();
      renderStatus();
      renderControls();
      renderHistory();
    }

    // =========================================================================
    // 60FPS GECE STADYUMU CANVAS MOTORU
    // =========================================================================
    function getZoneCanvasCoords(zone, w, h) {
      return {
        x: w * zone.targetX,
        y: h * zone.targetY,
      };
    }

    function drawStadiumFrame(now) {
      const w = canvasCssW;
      const h = canvasCssH;
      const ctx2d = g2d;

      // Animasyon ilerlemesini hesapla
      let progress = 0;
      let displayedKick = null;

      if (state.phase === 'animating' && state.activeKick) {
        const kick = state.activeKick;
        const elapsed = Math.max(0, now - kick.startTime);
        progress = clamp(elapsed / kick.duration, 0, 1);

        if (progress >= 0.27 && !kick.kickSoundFired) {
          kick.kickSoundFired = true;
          ctx.sound?.kick?.();
        }
        if (progress >= 0.76 && !kick.impactSoundFired) {
          triggerImpactFeedback(kick);
        }

        displayedKick = kick;

        if (progress >= 1) {
          settleKick(kick);
          // Yerleştikten sonra mevcut kareyi lastKick olarak çiz
          displayedKick = state.lastKick;
          progress = 1;
        }
      } else if (state.lastKick && state.phase !== 'keeper_pick' && state.phase !== 'handoff') {
        displayedKick = state.lastKick;
        progress = 1;
      }

      const runUpT = clamp(progress / 0.30, 0, 1);
      const flightT = clamp((progress - 0.28) / 0.48, 0, 1);
      const easedFlight = easeOutCubic(flightT);
      const impactT = clamp((progress - 0.76) / 0.24, 0, 1);

      const shotZone = displayedKick?.shotZone || null;
      const keeperZone = displayedKick?.keeperZone || null;
      const outcome = displayedKick?.outcome || null;
      const isGoal = outcome === 'goal';
      const isSaved = outcome === 'save';
      const isPost = outcome === 'post';

      const horizonY = h * 0.38;
      const goalLeft = w * 0.14;
      const goalRight = w * 0.86;
      const goalWidth = goalRight - goalLeft;
      const goalTop = h * 0.10;
      const goalBottom = h * 0.425;
      const goalHeight = goalBottom - goalTop;
      const postW = Math.max(4, w * 0.015);

      ctx2d.clearRect(0, 0, w, h);

      // 1. Gece Stadyumu Gökyüzü & Projektör Işıkları
      const skyGrad = ctx2d.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#050a07');
      skyGrad.addColorStop(0.6, '#0d1913');
      skyGrad.addColorStop(1, '#14261d');
      ctx2d.fillStyle = skyGrad;
      ctx2d.fillRect(0, 0, w, horizonY + 4);

      // Projektör ışık konileri
      const drawFloodlight = (lx, ly, beamTargetX) => {
        const beamGrad = ctx2d.createRadialGradient(lx, ly, 2, lx, ly, w * 0.42);
        beamGrad.addColorStop(0, 'rgba(245, 241, 230, 0.32)');
        beamGrad.addColorStop(0.35, 'rgba(226, 240, 232, 0.08)');
        beamGrad.addColorStop(1, 'rgba(226, 240, 232, 0)');
        ctx2d.fillStyle = beamGrad;
        ctx2d.beginPath();
        ctx2d.moveTo(lx, ly);
        ctx2d.lineTo(beamTargetX - w * 0.22, horizonY + h * 0.25);
        ctx2d.lineTo(beamTargetX + w * 0.22, horizonY + h * 0.25);
        ctx2d.closePath();
        ctx2d.fill();

        // Projektör başlığı
        ctx2d.fillStyle = 'rgba(255, 250, 235, 0.92)';
        ctx2d.beginPath();
        ctx2d.arc(lx, ly, w * 0.014, 0, Math.PI * 2);
        ctx2d.fill();
      };

      drawFloodlight(w * 0.12, h * 0.05, w * 0.36);
      drawFloodlight(w * 0.88, h * 0.05, w * 0.64);

      // Tribün silueti & kamera flaşları
      ctx2d.fillStyle = 'rgba(8, 14, 11, 0.88)';
      ctx2d.fillRect(0, h * 0.18, w, horizonY - h * 0.18);

      const flashPulse = now * 0.0025;
      for (let row = 0; row < 3; row++) {
        const y = h * (0.21 + row * 0.048);
        const count = 22;
        for (let i = 0; i < count; i++) {
          const x = w * (0.03 + (i / (count - 1)) * 0.94) + (row % 2 ? w * 0.018 : 0);
          const seed = i * 17.3 + row * 31.7;
          const glint = Math.max(0, Math.sin(flashPulse + seed) - 0.94) * 14;
          const alpha = 0.07 + glint * 0.55;
          ctx2d.fillStyle = glint > 0.1 ? `rgba(242, 207, 132, ${alpha})` : `rgba(245, 241, 230, ${alpha})`;
          ctx2d.beginPath();
          ctx2d.arc(x, y, glint > 0.1 ? w * 0.009 : w * 0.006, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }

      // LED saha kenarı reklam şeridi
      ctx2d.fillStyle = '#0c1611';
      ctx2d.fillRect(0, horizonY - h * 0.035, w, h * 0.038);
      ctx2d.fillStyle = 'rgba(59, 196, 125, 0.25)';
      ctx2d.fillRect(0, horizonY - h * 0.035, w, 1.5);
      ctx2d.fillStyle = 'rgba(226, 172, 73, 0.35)';
      ctx2d.fillRect(0, horizonY - 2, w, 1.5);

      // 2. Perspektif Çim Zemin
      const stripeCount = 7;
      const pitchH = h - horizonY;
      for (let i = 0; i < stripeCount; i++) {
        const t0 = i / stripeCount;
        const t1 = (i + 1) / stripeCount;
        const y0 = horizonY + pitchH * (t0 * t0 * 0.42 + t0 * 0.58);
        const y1 = horizonY + pitchH * (t1 * t1 * 0.42 + t1 * 0.58);
        ctx2d.fillStyle = i % 2 === 0 ? '#1b643c' : '#155231';
        ctx2d.fillRect(0, y0, w, y1 - y0 + 1);
      }

      // Saha içi yumuşak ışık vinyeti
      const pitchGlow = ctx2d.createRadialGradient(w * 0.5, h * 0.56, w * 0.05, w * 0.5, h * 0.6, w * 0.62);
      pitchGlow.addColorStop(0, 'rgba(59, 196, 125, 0.12)');
      pitchGlow.addColorStop(1, 'rgba(4, 9, 7, 0.38)');
      ctx2d.fillStyle = pitchGlow;
      ctx2d.fillRect(0, horizonY, w, pitchH);

      // 3. Kale Çizgisi, Ceza Sahası & Penaltı Noktası
      const boxTopY = goalBottom;
      const boxBottomY = h * 0.85;
      ctx2d.strokeStyle = 'rgba(245, 241, 230, 0.66)';
      ctx2d.lineWidth = 2;

      // Kale çizgisi
      ctx2d.beginPath();
      ctx2d.moveTo(0, boxTopY);
      ctx2d.lineTo(w, boxTopY);
      ctx2d.stroke();

      // 18 yard ceza sahası
      ctx2d.beginPath();
      ctx2d.moveTo(w * 0.11, boxTopY);
      ctx2d.lineTo(w * 0.01, boxBottomY);
      ctx2d.lineTo(w * 0.99, boxBottomY);
      ctx2d.lineTo(w * 0.89, boxTopY);
      ctx2d.stroke();

      // 6 yard kale alanı
      ctx2d.strokeStyle = 'rgba(245, 241, 230, 0.52)';
      ctx2d.lineWidth = 1.6;
      ctx2d.beginPath();
      ctx2d.moveTo(w * 0.23, boxTopY);
      ctx2d.lineTo(w * 0.19, h * 0.55);
      ctx2d.lineTo(w * 0.81, h * 0.55);
      ctx2d.lineTo(w * 0.77, boxTopY);
      ctx2d.stroke();

      // Penaltı noktası
      const spot = { x: w * 0.5, y: h * 0.76 };
      ctx2d.fillStyle = 'rgba(245, 241, 230, 0.92)';
      ctx2d.beginPath();
      ctx2d.ellipse(spot.x, spot.y, w * 0.018, h * 0.009, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // 4. 3D Kale Derinliği & Dalgalanan Elmas File
      const backLeft = goalLeft + goalWidth * 0.045;
      const backRight = goalRight - goalWidth * 0.045;
      const backTop = goalTop + goalHeight * 0.085;
      const backBottom = goalBottom - goalHeight * 0.06;

      // Kale içi koyu derinlik
      ctx2d.fillStyle = 'rgba(5, 10, 8, 0.36)';
      ctx2d.fillRect(goalLeft, goalTop, goalWidth, goalHeight);

      // Yan file derinlikleri
      ctx2d.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx2d.beginPath();
      ctx2d.moveTo(goalLeft, goalTop);
      ctx2d.lineTo(backLeft, backTop);
      ctx2d.lineTo(backLeft, backBottom);
      ctx2d.lineTo(goalLeft, goalBottom);
      ctx2d.closePath();
      ctx2d.fill();

      ctx2d.beginPath();
      ctx2d.moveTo(goalRight, goalTop);
      ctx2d.lineTo(backRight, backTop);
      ctx2d.lineTo(backRight, backBottom);
      ctx2d.lineTo(goalRight, goalBottom);
      ctx2d.closePath();
      ctx2d.fill();

      // Dalgalanan file hesaplaması
      const shotCanvasPt = shotZone ? getZoneCanvasCoords(shotZone, w, h) : null;
      const netRippleAmp =
        isGoal && impactT > 0
          ? Math.sin(impactT * Math.PI * 2.5) * Math.exp(-impactT * 1.8) * w * 0.025
          : 0;

      const deformNetPt = (px, py) => {
        if (!shotCanvasPt || netRippleAmp === 0) return { x: px, y: py };
        const dx = px - shotCanvasPt.x;
        const dy = py - shotCanvasPt.y;
        const dist = Math.hypot(dx, dy);
        const radius = goalWidth * 0.38;
        if (dist > radius) return { x: px, y: py };
        const falloff = 1 - dist / radius;
        const push = netRippleAmp * falloff * falloff;
        return {
          x: px + (dx / (dist + 1)) * push * 0.55,
          y: py - push * 0.65,
        };
      };

      // Arka elmas file ağı (çapraz ağ)
      ctx2d.strokeStyle = 'rgba(245, 241, 230, 0.25)';
      ctx2d.lineWidth = 0.9;
      const cols = 16;
      const rows = 7;

      for (let i = 0; i <= cols; i++) {
        const f = i / cols;
        const x = backLeft + (backRight - backLeft) * f;
        ctx2d.beginPath();
        for (let j = 0; j <= rows; j++) {
          const fy = j / rows;
          const y = backTop + (backBottom - backTop) * fy;
          const pt = deformNetPt(x, y);
          if (j === 0) ctx2d.moveTo(pt.x, pt.y);
          else ctx2d.lineTo(pt.x, pt.y);
        }
        ctx2d.stroke();
      }

      for (let j = 0; j <= rows; j++) {
        const fy = j / rows;
        const y = backTop + (backBottom - backTop) * fy;
        ctx2d.beginPath();
        for (let i = 0; i <= cols; i++) {
          const f = i / cols;
          const x = backLeft + (backRight - backLeft) * f;
          const pt = deformNetPt(x, y);
          if (i === 0) ctx2d.moveTo(pt.x, pt.y);
          else ctx2d.lineTo(pt.x, pt.y);
        }
        ctx2d.stroke();
      }

      // Yan bağlantı ipleri
      ctx2d.strokeStyle = 'rgba(245, 241, 230, 0.2)';
      ctx2d.beginPath();
      ctx2d.moveTo(goalLeft, goalTop);
      ctx2d.lineTo(backLeft, backTop);
      ctx2d.moveTo(goalRight, goalTop);
      ctx2d.lineTo(backRight, backTop);
      ctx2d.moveTo(goalLeft, goalBottom);
      ctx2d.lineTo(backLeft, backBottom);
      ctx2d.moveTo(goalRight, goalBottom);
      ctx2d.lineTo(backRight, backBottom);
      ctx2d.stroke();

      // Gol / Kurtarış / Direk Etki Parlaması
      if (shotCanvasPt && impactT > 0) {
        const fxAlpha = clamp(1 - impactT * 0.68, 0, 1) * 0.45;
        const fxColor = isGoal
          ? `rgba(59, 196, 125, ${fxAlpha})`
          : isPost
            ? `rgba(242, 207, 132, ${fxAlpha})`
            : `rgba(226, 90, 78, ${fxAlpha})`;
        const fxGrad = ctx2d.createRadialGradient(
          shotCanvasPt.x,
          shotCanvasPt.y,
          2,
          shotCanvasPt.x,
          shotCanvasPt.y,
          w * 0.16
        );
        fxGrad.addColorStop(0, fxColor);
        fxGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx2d.fillStyle = fxGrad;
        ctx2d.beginPath();
        ctx2d.arc(shotCanvasPt.x, shotCanvasPt.y, w * 0.16, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // 5. Kaleci (Idle Nefes + Tam Akrobatik Atlayış)
      const idleBounce =
        progress === 0
          ? Math.sin(now * 0.0042) * w * 0.012
          : 0;
      const idleBobY =
        progress === 0
          ? Math.abs(Math.cos(now * 0.0042)) * h * 0.006
          : 0;

      const diveT = easeInOutQuad(clamp(flightT * 1.08, 0, 1));
      const keeperBaseX = w * 0.5 + idleBounce;
      const keeperBaseY = goalBottom - goalHeight * 0.21 + idleBobY;

      let shiftX = 0;
      let shiftY = 0;
      let tiltRad = 0;
      let diveReach = 0;

      if (keeperZone) {
        const id = keeperZone.id;
        if (id === 'topLeft') {
          shiftX = -goalWidth * 0.31 * diveT;
          shiftY = -goalHeight * 0.34 * Math.sin(diveT * Math.PI * 0.72);
          tiltRad = (-64 * Math.PI) / 180 * diveT;
          diveReach = diveT;
        } else if (id === 'bottomLeft') {
          shiftX = -goalWidth * 0.32 * diveT;
          shiftY = goalHeight * 0.06 * diveT;
          tiltRad = (-78 * Math.PI) / 180 * diveT;
          diveReach = diveT;
        } else if (id === 'topRight') {
          shiftX = goalWidth * 0.31 * diveT;
          shiftY = -goalHeight * 0.34 * Math.sin(diveT * Math.PI * 0.72);
          tiltRad = (64 * Math.PI) / 180 * diveT;
          diveReach = diveT;
        } else if (id === 'bottomRight') {
          shiftX = goalWidth * 0.32 * diveT;
          shiftY = goalHeight * 0.06 * diveT;
          tiltRad = (78 * Math.PI) / 180 * diveT;
          diveReach = diveT;
        } else if (id === 'center') {
          shiftX = 0;
          shiftY = -goalHeight * 0.12 * Math.sin(diveT * Math.PI);
          tiltRad = 0;
          diveReach = diveT * 0.4;
        }
      }

      const keeperCenter = {
        x: keeperBaseX + shiftX,
        y: keeperBaseY + shiftY,
      };

      // Kaleci zemin gölgesi
      ctx2d.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx2d.beginPath();
      ctx2d.ellipse(
        keeperCenter.x,
        goalBottom - goalHeight * 0.02,
        goalHeight * (0.24 + diveReach * 0.18),
        goalHeight * 0.055,
        0,
        0,
        Math.PI * 2
      );
      ctx2d.fill();

      drawGoalkeeper(ctx2d, {
        center: keeperCenter,
        scale: goalHeight * 0.88,
        tiltRad,
        diveReach,
        isDivingSide: Boolean(keeperZone && keeperZone.id !== 'center'),
      });

      // 6. Kale Direkleri & Üst Direk (Direk vurduğunda hafif titreşim)
      const postShake =
        isPost && impactT > 0
          ? Math.sin(impactT * Math.PI * 6) * (1 - impactT) * 2.5
          : 0;

      ctx2d.save();
      ctx2d.translate(postShake, postShake * 0.4);
      ctx2d.fillStyle = '#f5f1e6';
      ctx2d.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx2d.shadowBlur = 6;

      // Sol direk
      drawRoundedRect(ctx2d, goalLeft - postW / 2, goalTop - postW / 2, postW, goalHeight + postW * 0.8, postW / 2);
      // Sağ direk
      drawRoundedRect(ctx2d, goalRight - postW / 2, goalTop - postW / 2, postW, goalHeight + postW * 0.8, postW / 2);
      // Üst direk
      drawRoundedRect(ctx2d, goalLeft - postW / 2, goalTop - postW / 2, goalWidth + postW, postW, postW / 2);
      ctx2d.restore();

      // 7. Top Fiziği, Kavis, Gölge & Çarpma Sekmesi
      const targetPt = shotCanvasPt || { x: spot.x, y: spot.y };
      // Direk hedefi biraz daha direğin içine çekilir
      let flightTargetX = targetPt.x;
      let flightTargetY = targetPt.y;
      if (isPost && shotZone) {
        flightTargetX = shotZone.id === 'topLeft' ? goalLeft + postW * 0.3 : goalRight - postW * 0.3;
        flightTargetY = goalTop + postW * 0.4;
      }

      // Kavis (plase etkisi)
      const curveSign = shotZone
        ? shotZone.id.includes('Left')
          ? -1
          : shotZone.id.includes('Right')
            ? 1
            : 0
        : 0;
      const curveOffset = curveSign * Math.sin(easedFlight * Math.PI) * w * 0.025;

      // Dikey yay (Panenka orta şut daha yüksek süzülür)
      const isPanenka = shotZone?.id === 'center';
      const arcLift =
        Math.sin(easedFlight * Math.PI) * h * (isPanenka ? 0.14 : 0.085);

      // Çarpma sonrası sekme
      let bounceX = 0;
      let bounceY = 0;
      if (isSaved && impactT > 0) {
        const dir = shotZone?.id.includes('Left') ? -1 : shotZone?.id.includes('Right') ? 1 : 0.4;
        bounceX = dir * w * 0.08 * impactT;
        bounceY = h * 0.09 * impactT;
      } else if (isPost && impactT > 0) {
        const dir = shotZone?.id === 'topLeft' ? -1 : 1;
        bounceX = dir * w * 0.12 * impactT;
        bounceY = -h * 0.08 * impactT + h * 0.14 * impactT * impactT;
      } else if (isGoal && impactT > 0) {
        bounceY = h * 0.03 * impactT;
      }

      const ballX = spot.x + (flightTargetX - spot.x) * easedFlight + curveOffset + bounceX;
      const ballY = spot.y + (flightTargetY - spot.y) * easedFlight - arcLift + bounceY;
      const ballRadius = w * (0.032 - 0.013 * easedFlight);

      // Top gölgesi
      const shadowY = spot.y + (goalBottom - spot.y) * easedFlight + (isSaved ? bounceY * 0.8 : 0);
      ctx2d.fillStyle = `rgba(0, 0, 0, ${0.32 - 0.12 * easedFlight})`;
      ctx2d.beginPath();
      ctx2d.ellipse(
        ballX,
        shadowY + ballRadius * 0.25,
        ballRadius * 0.95,
        ballRadius * 0.34,
        0,
        0,
        Math.PI * 2
      );
      ctx2d.fill();

      // Top uçuş izi
      if (flightT > 0.05 && flightT < 0.98) {
        ctx2d.strokeStyle = 'rgba(245, 241, 230, 0.22)';
        ctx2d.lineWidth = ballRadius * 0.85;
        ctx2d.lineCap = 'round';
        ctx2d.beginPath();
        const prevT = Math.max(0, easedFlight - 0.18);
        const prevX = spot.x + (flightTargetX - spot.x) * prevT;
        const prevY = spot.y + (flightTargetY - spot.y) * prevT - Math.sin(prevT * Math.PI) * h * (isPanenka ? 0.14 : 0.085);
        ctx2d.moveTo(prevX, prevY);
        ctx2d.lineTo(ballX, ballY);
        ctx2d.stroke();
      }

      drawSoccerBall(ctx2d, ballX, ballY, ballRadius, easedFlight * Math.PI * 3.5);

      // 8. Şutör Futbolcu (Penaltı noktasının gerisinde koşu & vuruş)
      const kickerStart = { x: w * 0.39, y: h * 0.95 };
      const kickerEnd = { x: w * 0.465, y: h * 0.82 };
      const kickerPos = {
        x: kickerStart.x + (kickerEnd.x - kickerStart.x) * runUpT,
        y: kickerStart.y + (kickerEnd.y - kickerStart.y) * runUpT,
      };
      const legSwing =
        progress >= 0.20 && progress <= 0.44
          ? Math.sin(((progress - 0.20) / 0.24) * Math.PI)
          : 0;

      drawKicker(ctx2d, {
        feetCenter: kickerPos,
        heightPx: h * 0.23,
        kickSwing: legSwing,
      });
    }

    function animLoop(now) {
      if (disposed) return;
      drawStadiumFrame(now);
      rafId = requestAnimationFrame(animLoop);
    }

    renderUI();
    rafId = requestAnimationFrame(animLoop);

    return function cleanup() {
      disposed = true;
      flushArcadeRun();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      window.removeEventListener('resize', onWinResize);
    };
  },
};

// =========================================================================
// CANVAS ÇİZİM YARDIMCILARI
// =========================================================================
function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fill();
}

function drawSoccerBall(ctx, x, y, r, angleRad) {
  ctx.save();
  ctx.translate(x, y);

  // Top gövdesi
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#e9edf2');
  grad.addColorStop(1, '#bcc5cf');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#182026';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.stroke();

  // Dönen klasik desen
  ctx.rotate(angleRad);
  ctx.fillStyle = '#182026';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawGoalkeeper(ctx, { center, scale, tiltRad, diveReach, isDivingSide }) {
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(tiltRad);

  const headR = scale * 0.115;
  const torsoW = scale * 0.26;
  const torsoH = scale * 0.31;
  const topY = -torsoH * 0.62;

  // Bacaklar
  ctx.strokeStyle = '#151e1a';
  ctx.lineWidth = scale * 0.085;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-torsoW * 0.25, topY + torsoH * 0.92);
  ctx.lineTo(-torsoW * 0.42 - diveReach * scale * 0.06, topY + torsoH * 1.56);
  ctx.moveTo(torsoW * 0.25, topY + torsoH * 0.92);
  ctx.lineTo(torsoW * 0.42 + diveReach * scale * 0.06, topY + torsoH * 1.56);
  ctx.stroke();

  // Eldiven & Kollar
  const armSpread = isDivingSide && diveReach > 0.08 ? scale * 0.44 : scale * 0.34;
  const armLift = isDivingSide && diveReach > 0.08 ? -scale * 0.24 : scale * 0.04;
  const leftHand = { x: -armSpread, y: topY + armLift };
  const rightHand = { x: armSpread, y: topY + armLift };

  ctx.strokeStyle = '#e2ac49';
  ctx.lineWidth = scale * 0.075;
  ctx.beginPath();
  ctx.moveTo(-torsoW * 0.4, topY + torsoH * 0.18);
  ctx.lineTo(leftHand.x, leftHand.y);
  ctx.moveTo(torsoW * 0.4, topY + torsoH * 0.18);
  ctx.lineTo(rightHand.x, rightHand.y);
  ctx.stroke();

  // Eldivenler
  ctx.fillStyle = '#f5f1e6';
  ctx.strokeStyle = '#26a866';
  ctx.lineWidth = 1.2;
  [leftHand, rightHand].forEach((hand) => {
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, scale * 0.072, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  // Kaleci Forması (Altın-Amber tonu ile sahadan net ayrışır)
  ctx.fillStyle = '#e2ac49';
  drawRoundedRect(ctx, -torsoW / 2, topY, torsoW, torsoH, torsoW * 0.28);

  // Şort
  ctx.fillStyle = '#141d19';
  drawRoundedRect(ctx, -torsoW * 0.48, topY + torsoH * 0.78, torsoW * 0.96, torsoH * 0.3, torsoW * 0.15);

  // Kafa & Saç
  ctx.fillStyle = '#e2b591';
  ctx.beginPath();
  ctx.arc(0, topY - headR * 1.05, headR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#221d1c';
  ctx.beginPath();
  ctx.arc(0, topY - headR * 1.2, headR * 1.02, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawKicker(ctx, { feetCenter, heightPx, kickSwing }) {
  const headR = heightPx * 0.13;
  const torsoW = heightPx * 0.30;
  const torsoH = heightPx * 0.38;
  const hipY = feetCenter.y - heightPx * 0.34;
  const shoulderY = hipY - torsoH;

  // Gölge
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(feetCenter.x, feetCenter.y + 1, torsoW * 0.85, headR * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bacaklar
  ctx.strokeStyle = '#e2b591';
  ctx.lineWidth = heightPx * 0.08;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(feetCenter.x - torsoW * 0.22, hipY);
  ctx.lineTo(feetCenter.x - torsoW * 0.28, feetCenter.y);
  ctx.stroke();

  const kickOffsetX = torsoW * 0.28 + kickSwing * torsoW * 0.35;
  const kickOffsetY = feetCenter.y - kickSwing * heightPx * 0.18;
  ctx.beginPath();
  ctx.moveTo(feetCenter.x + torsoW * 0.22, hipY);
  ctx.lineTo(feetCenter.x + kickOffsetX, kickOffsetY);
  ctx.stroke();

  // Kramponlar
  ctx.fillStyle = '#141a18';
  ctx.beginPath();
  ctx.arc(feetCenter.x - torsoW * 0.28, feetCenter.y, heightPx * 0.056, 0, Math.PI * 2);
  ctx.arc(feetCenter.x + kickOffsetX, kickOffsetY, heightPx * 0.056, 0, Math.PI * 2);
  ctx.fill();

  // Kollar
  ctx.strokeStyle = '#26a866';
  ctx.lineWidth = heightPx * 0.075;
  ctx.beginPath();
  ctx.moveTo(feetCenter.x - torsoW * 0.42, shoulderY + torsoH * 0.18);
  ctx.lineTo(feetCenter.x - torsoW * 0.78, shoulderY + torsoH * 0.62 - kickSwing * heightPx * 0.08);
  ctx.moveTo(feetCenter.x + torsoW * 0.42, shoulderY + torsoH * 0.18);
  ctx.lineTo(feetCenter.x + torsoW * 0.78, shoulderY + torsoH * 0.56 + kickSwing * heightPx * 0.05);
  ctx.stroke();

  // Şort
  ctx.fillStyle = '#121916';
  drawRoundedRect(ctx, feetCenter.x - torsoW * 0.48, hipY - torsoH * 0.18, torsoW * 0.96, torsoH * 0.34, torsoW * 0.14);

  // Zümrüt Forma
  ctx.fillStyle = '#26a866';
  drawRoundedRect(ctx, feetCenter.x - torsoW / 2, shoulderY, torsoW, torsoH * 0.9, torsoW * 0.24);

  // Sırt numarası şeridi
  ctx.fillStyle = 'rgba(245, 241, 230, 0.88)';
  drawRoundedRect(ctx, feetCenter.x - torsoW * 0.14, shoulderY + torsoH * 0.22, torsoW * 0.28, torsoH * 0.38, torsoW * 0.08);

  // Kafa
  ctx.fillStyle = '#221d1c';
  ctx.beginPath();
  ctx.arc(feetCenter.x, shoulderY - headR * 1.05, headR, 0, Math.PI * 2);
  ctx.fill();
}
