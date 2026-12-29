import '../styles/roulette.css';

/* ------------------------------------------------------------------ *
 *  Avrupa Ruleti — 37 bölmeli tek sıfırlı klasik çark
 *
 *  Adalet notu: kazanan cep (0..36) YALNIZCA oyuncu "Çarkı Çevir"
 *  düğmesine bastığı anda, kriptografik rastgelelikle (rejection
 *  sampling ile yansız) seçilir. Bahis tablosundaki hiçbir hücrenin
 *  geometrisi / stili sonuca bağlı değildir.
 * ------------------------------------------------------------------ */

const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const POCKETS = WHEEL_ORDER.length; // 37
const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const CHIP_VALUES = [10, 25, 50, 100, 500];
const STARTING_CHIPS = 1000;
const MAX_HISTORY = 12;
const TAU = Math.PI * 2;
const STEP = TAU / POCKETS;

const colorOf = (n) => (n === 0 ? 'green' : RED_NUMBERS.has(n) ? 'red' : 'black');
const COLOR_TR = { green: 'Yeşil', red: 'Kırmızı', black: 'Siyah' };
const pocketAngle = (i) => -Math.PI / 2 + i * STEP; // tekerlek açısı 0 iken cebin merkezi
const POCKET_INDEX = new Map(WHEEL_ORDER.map((n, i) => [n, i]));

/* ---------------------------- Bahis tanımları ---------------------------- */

const BETS = {};
function defBet(key, label, mult, test) {
  BETS[key] = { key, label, mult, test };
}
for (let n = 0; n <= 36; n++) defBet('s' + n, String(n), 35, (r) => r === n);
defBet('d1', '1. Düzine (1-12)', 2, (r) => r >= 1 && r <= 12);
defBet('d2', '2. Düzine (13-24)', 2, (r) => r >= 13 && r <= 24);
defBet('d3', '3. Düzine (25-36)', 2, (r) => r >= 25 && r <= 36);
defBet('c1', '1. Sütun', 2, (r) => r !== 0 && r % 3 === 1);
defBet('c2', '2. Sütun', 2, (r) => r !== 0 && r % 3 === 2);
defBet('c3', '3. Sütun', 2, (r) => r !== 0 && r % 3 === 0);
defBet('low', '1-18', 1, (r) => r >= 1 && r <= 18);
defBet('even', 'Çift', 1, (r) => r !== 0 && r % 2 === 0);
defBet('red', 'Kırmızı', 1, (r) => RED_NUMBERS.has(r));
defBet('black', 'Siyah', 1, (r) => r !== 0 && !RED_NUMBERS.has(r));
defBet('odd', 'Tek', 1, (r) => r !== 0 && r % 2 === 1);
defBet('high', '19-36', 1, (r) => r >= 19 && r <= 36);

const sumBets = (bets) => {
  let t = 0;
  for (const k in bets) t += bets[k];
  return t;
};

/** Kazanan bahislerin toplam geri dönüşü (bahis + kazanç). */
function calcReturn(bets, result) {
  let total = 0;
  for (const k in bets) {
    const b = BETS[k];
    if (bets[k] > 0 && b && b.test(result)) total += bets[k] * (b.mult + 1);
  }
  return total;
}

/** Yansız kriptografik rastgele tamsayı [0, n). Yalnızca çevirme anında çağrılır. */
function secureRandomIndex(n) {
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    do {
      cryptoObj.getRandomValues(buf);
    } while (buf[0] >= limit);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

const fmt = (n) => Math.round(n).toLocaleString('tr-TR');
const fmtShort = (n) => {
  if (n >= 10000) return Math.round(n / 1000) + 'B';
  if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1).replace('.', ',') + 'B';
  return String(n);
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mod = (a, m) => ((a % m) + m) % m;
const smooth = (t) => t * t * (3 - 2 * t);

/* ------------------------------ Çark çizimi ------------------------------ */

const R_TRACK = 0.845; // top yörünge yarıçapı
const R_POCKET = 0.56; // topun cep içindeki yarıçapı

function makeCanvas(px) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  return c;
}

function goldGradient(c, R) {
  const g = c.createLinearGradient(-R, -R, R, R);
  g.addColorStop(0, '#6b4510');
  g.addColorStop(0.25, '#d9a23f');
  g.addColorStop(0.5, '#fff1bd');
  g.addColorStop(0.75, '#c58b27');
  g.addColorStop(1, '#6b4510');
  return g;
}

function ring(c, r, width, style) {
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.lineWidth = width;
  c.strokeStyle = style;
  c.stroke();
}

function annulus(c, r1, r2, fill) {
  c.beginPath();
  c.arc(0, 0, r2, 0, TAU);
  c.arc(0, 0, r1, 0, TAU, true);
  c.fillStyle = fill;
  c.fill('evenodd');
}

function conicSheen(c, r1, r2, alpha) {
  if (typeof c.createConicGradient !== 'function') return;
  const g = c.createConicGradient(0, 0, 0);
  const stops = [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1];
  stops.forEach((s, i) => {
    g.addColorStop(s, i % 2 === 0 ? 'rgba(255,255,255,0)' : `rgba(255,244,210,${alpha})`);
  });
  annulus(c, r1, r2, g);
}

/** Sabit katman: ahşap kenar, obsidyen top yolu, saptırıcılar. */
function paintStatic(canvas, R) {
  const c = canvas.getContext('2d');
  c.translate(R, R);
  // mahogany dış kenar
  let g = c.createRadialGradient(0, 0, R * 0.86, 0, 0, R);
  g.addColorStop(0, '#2b130b');
  g.addColorStop(0.45, '#5e301c');
  g.addColorStop(0.8, '#3b1c10');
  g.addColorStop(1, '#140805');
  c.beginPath();
  c.arc(0, 0, R * 0.998, 0, TAU);
  c.fillStyle = g;
  c.fill();
  // ahşap damarları (deterministik)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const rr = R * (0.915 + rnd() * 0.07);
    const a0 = rnd() * TAU;
    c.beginPath();
    c.arc(0, 0, rr, a0, a0 + 0.3 + rnd() * 1.1);
    c.lineWidth = Math.max(0.6, R * 0.003 * (1 + rnd()));
    c.strokeStyle = rnd() > 0.5 ? 'rgba(255,190,130,0.07)' : 'rgba(0,0,0,0.22)';
    c.stroke();
  }
  conicSheen(c, R * 0.9, R * 0.998, 0.1);
  ring(c, R * 0.99, R * 0.012, goldGradient(c, R));
  ring(c, R * 0.907, R * 0.014, goldGradient(c, R));
  // obsidyen top yolu
  g = c.createRadialGradient(0, 0, R * 0.79, 0, 0, R * 0.9);
  g.addColorStop(0, '#020303');
  g.addColorStop(0.35, '#101513');
  g.addColorStop(0.75, '#1c2420');
  g.addColorStop(1, '#070908');
  annulus(c, R * 0.79, R * 0.9, g);
  conicSheen(c, R * 0.79, R * 0.9, 0.12);
  // saptırıcılar (altın baklavalar)
  for (let i = 0; i < 8; i++) {
    c.save();
    c.rotate((i * TAU) / 8 + TAU / 16);
    c.translate(R * R_TRACK, 0);
    c.beginPath();
    const w = R * 0.022;
    const h = R * 0.042;
    c.moveTo(-h, 0);
    c.lineTo(0, -w);
    c.lineTo(h, 0);
    c.lineTo(0, w);
    c.closePath();
    c.fillStyle = goldGradient(c, R * 0.06);
    c.shadowColor = 'rgba(0,0,0,0.6)';
    c.shadowBlur = R * 0.02;
    c.fill();
    c.restore();
  }
}

function wedgePath(c, a0, a1, r1, r2) {
  c.beginPath();
  c.arc(0, 0, r2, a0, a1);
  c.arc(0, 0, r1, a1, a0, true);
  c.closePath();
}

/** Dönen katman: cepler, numaralar, fretler, koni ve turret. */
function paintWheel(canvas, R) {
  const c = canvas.getContext('2d');
  c.translate(R, R);
  const gold = goldGradient(c, R);
  const fills = {};
  const mk = (inner, outer, r1, r2) => {
    const g = c.createRadialGradient(0, 0, r1 * R, 0, 0, r2 * R);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    return g;
  };
  fills.numZone = {
    red: mk('#8f1b15', '#d2392d', 0.62, 0.785),
    black: mk('#050706', '#27302b', 0.62, 0.785),
    green: mk('#0e5a35', '#26ad66', 0.62, 0.785),
  };
  fills.well = {
    red: mk('#4d0c09', '#a02a21', 0.5, 0.62),
    black: mk('#010202', '#161c19', 0.5, 0.62),
    green: mk('#06331d', '#18864f', 0.5, 0.62),
  };

  // zemin
  c.beginPath();
  c.arc(0, 0, R * 0.8, 0, TAU);
  c.fillStyle = '#0b0d0c';
  c.fill();

  for (let i = 0; i < POCKETS; i++) {
    const n = WHEEL_ORDER[i];
    const col = colorOf(n);
    const a0 = pocketAngle(i) - STEP / 2;
    const a1 = pocketAngle(i) + STEP / 2;
    wedgePath(c, a0, a1, R * 0.62, R * 0.785);
    c.fillStyle = fills.numZone[col];
    c.fill();
    wedgePath(c, a0, a1, R * 0.5, R * 0.62);
    c.fillStyle = fills.well[col];
    c.fill();
  }
  // cep derinliği gölgesi
  const depth = c.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 0.62);
  depth.addColorStop(0, 'rgba(0,0,0,0.55)');
  depth.addColorStop(0.5, 'rgba(0,0,0,0.05)');
  depth.addColorStop(1, 'rgba(0,0,0,0.3)');
  annulus(c, R * 0.5, R * 0.62, depth);

  // pirinç fretler
  c.lineCap = 'butt';
  c.strokeStyle = gold;
  c.lineWidth = Math.max(1, R * 0.0065);
  for (let i = 0; i < POCKETS; i++) {
    const a = pocketAngle(i) - STEP / 2;
    c.beginPath();
    c.moveTo(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5);
    c.lineTo(Math.cos(a) * R * 0.785, Math.sin(a) * R * 0.785);
    c.stroke();
  }
  ring(c, R * 0.793, R * 0.016, gold);
  ring(c, R * 0.62, R * 0.01, gold);
  ring(c, R * 0.5, R * 0.014, gold);

  // numaralar (radyal yönelimli)
  c.fillStyle = '#fbf3dc';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.round(R * 0.092)}px 'Barlow Condensed', 'Plus Jakarta Sans', system-ui, sans-serif`;
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = R * 0.01;
  for (let i = 0; i < POCKETS; i++) {
    const a = pocketAngle(i);
    c.save();
    c.translate(Math.cos(a) * R * 0.705, Math.sin(a) * R * 0.705);
    c.rotate(a + Math.PI / 2);
    c.fillText(String(WHEEL_ORDER[i]), 0, 0);
    c.restore();
  }
  c.shadowBlur = 0;

  // iç koni
  let g = c.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 0.5);
  g.addColorStop(0, '#6a3a20');
  g.addColorStop(0.55, '#2c150c');
  g.addColorStop(1, '#0d0605');
  c.beginPath();
  c.arc(0, 0, R * 0.49, 0, TAU);
  c.fillStyle = g;
  c.fill();
  conicSheen(c, R * 0.12, R * 0.49, 0.16);
  for (let i = 0; i < 4; i++) {
    ring(c, R * (0.2 + i * 0.07), Math.max(0.6, R * 0.003), 'rgba(226,172,73,0.18)');
  }

  // turret: dört kollu altın başlık
  c.save();
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    const arm = c.createLinearGradient(0, -R * 0.02, 0, R * 0.02);
    arm.addColorStop(0, '#7a5416');
    arm.addColorStop(0.5, '#fff1bd');
    arm.addColorStop(1, '#7a5416');
    c.fillStyle = arm;
    c.fillRect(R * 0.06, -R * 0.016, R * 0.3, R * 0.032);
    const knob = c.createRadialGradient(R * 0.33, -R * 0.015, 0, R * 0.35, 0, R * 0.04);
    knob.addColorStop(0, '#fff7d6');
    knob.addColorStop(0.5, '#d9a23f');
    knob.addColorStop(1, '#6b4510');
    c.beginPath();
    c.arc(R * 0.36, 0, R * 0.036, 0, TAU);
    c.fillStyle = knob;
    c.fill();
  }
  c.restore();
  g = c.createRadialGradient(-R * 0.03, -R * 0.04, R * 0.005, 0, 0, R * 0.13);
  g.addColorStop(0, '#fffbe6');
  g.addColorStop(0.35, '#f2cf84');
  g.addColorStop(0.75, '#b9801f');
  g.addColorStop(1, '#5e3c0c');
  c.beginPath();
  c.arc(0, 0, R * 0.125, 0, TAU);
  c.fillStyle = g;
  c.shadowColor = 'rgba(0,0,0,0.6)';
  c.shadowBlur = R * 0.03;
  c.fill();
  c.shadowBlur = 0;
  ring(c, R * 0.125, R * 0.008, 'rgba(90,56,10,0.8)');
}

/* --------------------------------- Oyun --------------------------------- */

const ICON_SVG =
  '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<circle cx="24" cy="24" r="20" stroke="currentColor" stroke-width="2.4"/>' +
  '<circle cx="24" cy="24" r="13.5" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4.2 2.6"/>' +
  '<circle cx="24" cy="24" r="6.5" stroke="currentColor" stroke-width="2"/>' +
  '<path d="M24 17.5v-13M24 30.5v13M17.5 24h-13M30.5 24h13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
  '<circle cx="35.5" cy="12.5" r="3" fill="currentColor"/></svg>';

const RULES = [
  'Çark tek sıfırlı Avrupa düzenindedir: 0 yeşil, 1–36 kırmızı ve siyah olmak üzere 37 bölme vardır.',
  'Bir fiş değeri seç, sonra bahis tablosundaki hücrelere dokunarak fiş yerleştir. Aynı hücreye tekrar dokunarak bahsi artırabilirsin.',
  'Tek sayı (Straight) 35:1, Düzine ve Sütun bahisleri 2:1, Kırmızı/Siyah, Tek/Çift ve 1-18 / 19-36 bahisleri 1:1 öder.',
  'Sıfır (0) çıkarsa yalnızca 0 numaralı tekil bahis kazanır; tüm dış bahisler kaybeder.',
  'Kazanan sayı, ancak "Çarkı Çevir" düğmesine bastığın anda adil rastgelelikle belirlenir; önceden hesaplanmış sonuç ya da gizli ipucu yoktur.',
  'Geri Al, Temizle, Son Bahis ve 2x Katla ile bahislerini hızlıca yönet. Fişlerin biterse +1000 Fiş Yenile ile devam et.',
];

export const rouletteGame = {
  id: 'roulette',
  title: 'Avrupa Ruleti',
  subtitle: '37 Bölmeli Tek Sıfırlı Klasik Çark',
  category: 'casino',
  badge: 'Casino · Çark',
  accent: '#e2ac49',
  iconSvg: ICON_SVG,
  rules: RULES,

  mount(container, ctx = {}) {
    const sound = ctx.sound || null;
    const play = (name) => {
      try {
        sound?.[name]?.();
      } catch (_) {
        /* ses hatası oyunu bozmasın */
      }
    };
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ------------------------------ Durum ------------------------------ */
    const state = {
      phase: 'betting', // 'betting' | 'spinning'
      bankroll: STARTING_CHIPS, // masada olmayan (kullanılabilir) fişler
      bets: {},
      undoStack: [], // bahis haritası anlık görüntüleri
      lastBets: {},
      selectedChip: 50,
      history: [],
      lastResult: null,
      lastNet: 0,
      highlightKey: null, // sonuçta vurgulanacak cep indeksi
      winKeys: new Set(),
      spins: 0,
    };

    /* ------------------------------ DOM ------------------------------ */
    container.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'mg-rl-root';
    root.innerHTML = `
      <div class="mg-rl-stats">
        <div class="mg-rl-stat"><span class="mg-rl-stat-k">Bakiye</span><b class="mg-rl-stat-v" data-r="bank">0</b></div>
        <div class="mg-rl-stat"><span class="mg-rl-stat-k">Masadaki Bahis</span><b class="mg-rl-stat-v" data-r="bet">0</b></div>
        <div class="mg-rl-stat"><span class="mg-rl-stat-k">Son Net</span><b class="mg-rl-stat-v" data-r="net">—</b></div>
      </div>
      <div class="mg-rl-wheelwrap">
        <canvas class="mg-rl-canvas" role="img" aria-label="Avrupa ruleti çarkı"></canvas>
      </div>
      <div class="mg-rl-history" aria-label="Son sayılar"></div>
      <div class="mg-rl-banner" data-tone="idle" aria-live="polite">
        <div class="mg-rl-banner-ball" data-r="bball">?</div>
        <div class="mg-rl-banner-text">
          <b class="mg-rl-banner-title" data-r="btitle">Bahislerini yerleştir</b>
          <span class="mg-rl-banner-sub" data-r="bsub">Bir fiş seç, tabloya dokun ve çarkı çevir.</span>
        </div>
        <b class="mg-rl-banner-amt" data-r="bamt"></b>
      </div>
      <button type="button" class="mg-rl-refill" data-act="refill" hidden>+1000 Fiş Yenile</button>
      <div class="mg-rl-felt" role="group" aria-label="Bahis tablosu"></div>
      <p class="mg-rl-legend">Tek sayı <b>35:1</b> · Düzine / Sütun <b>2:1</b> · Dış bahisler <b>1:1</b></p>
      <div class="mg-rl-dock">
        <div class="mg-rl-chips" role="radiogroup" aria-label="Fiş değeri"></div>
        <div class="mg-rl-actions">
          <button type="button" class="mg-rl-act" data-act="undo">Geri Al</button>
          <button type="button" class="mg-rl-act" data-act="clear">Temizle</button>
          <button type="button" class="mg-rl-act" data-act="rebet">Son Bahis</button>
          <button type="button" class="mg-rl-act" data-act="double">2x Katla</button>
        </div>
        <button type="button" class="mg-rl-spin" data-act="spin">Çarkı Çevir</button>
      </div>`;
    container.appendChild(root);

    const $ = (sel) => root.querySelector(sel);
    const el = {
      bank: $('[data-r="bank"]'),
      bet: $('[data-r="bet"]'),
      net: $('[data-r="net"]'),
      canvas: $('.mg-rl-canvas'),
      history: $('.mg-rl-history'),
      banner: $('.mg-rl-banner'),
      bball: $('[data-r="bball"]'),
      btitle: $('[data-r="btitle"]'),
      bsub: $('[data-r="bsub"]'),
      bamt: $('[data-r="bamt"]'),
      refill: $('.mg-rl-refill'),
      felt: $('.mg-rl-felt'),
      chips: $('.mg-rl-chips'),
      spin: $('.mg-rl-spin'),
      undo: $('[data-act="undo"]'),
      clear: $('[data-act="clear"]'),
      rebet: $('[data-act="rebet"]'),
      double: $('[data-act="double"]'),
    };

    // Bahis tablosu
    const cells = {}; // key -> { btn, stake }
    function addCell(key, cls, label, col, row, colSpan, rowSpan, aria) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mg-rl-cell ${cls}`;
      btn.dataset.bet = key;
      btn.style.gridColumn = `${col} / span ${colSpan}`;
      btn.style.gridRow = `${row} / span ${rowSpan}`;
      btn.setAttribute('aria-label', aria || label);
      const lbl = document.createElement('span');
      lbl.className = 'mg-rl-lbl';
      lbl.innerHTML = label;
      const stake = document.createElement('span');
      stake.className = 'mg-rl-stake';
      stake.hidden = true;
      btn.append(lbl, stake);
      el.felt.appendChild(btn);
      cells[key] = { btn, stake };
    }
    // sütunlar: 1-2 sol şeritler, 3-5 sayılar
    addCell('s0', 'mg-rl-num mg-rl-green mg-rl-zero', '0', 1, 1, 5, 1, '0 Yeşil, 35 kat öder');
    const numRow = (r) => r + 2; // 1. sayı satırı grid satırı 2
    for (let r = 0; r < 12; r++) {
      for (let k = 0; k < 3; k++) {
        const n = r * 3 + k + 1;
        addCell('s' + n, `mg-rl-num mg-rl-${colorOf(n)}`, String(n), 3 + k, numRow(r), 1, 1, `${n} ${COLOR_TR[colorOf(n)]}`);
      }
    }
    const tall = (txt, ratio) => `<span class="mg-rl-vert">${txt}${ratio ? `<i>${ratio}</i>` : ''}</span>`;
    addCell('d1', 'mg-rl-out mg-rl-dozen', tall('1. Düzine (1-12)', '2:1'), 2, 2, 1, 4, '1. Düzine 1-12');
    addCell('d2', 'mg-rl-out mg-rl-dozen', tall('2. Düzine (13-24)', '2:1'), 2, 6, 1, 4, '2. Düzine 13-24');
    addCell('d3', 'mg-rl-out mg-rl-dozen', tall('3. Düzine (25-36)', '2:1'), 2, 10, 1, 4, '3. Düzine 25-36');
    addCell('low', 'mg-rl-out mg-rl-even', tall('1-18'), 1, 2, 1, 2, '1 ile 18 arası');
    addCell('even', 'mg-rl-out mg-rl-even', tall('ÇİFT'), 1, 4, 1, 2, 'Çift');
    addCell('red', 'mg-rl-out mg-rl-even mg-rl-redbet', tall('KIRMIZI'), 1, 6, 1, 2, 'Kırmızı');
    addCell('black', 'mg-rl-out mg-rl-even mg-rl-blackbet', tall('SİYAH'), 1, 8, 1, 2, 'Siyah');
    addCell('odd', 'mg-rl-out mg-rl-even', tall('TEK'), 1, 10, 1, 2, 'Tek');
    addCell('high', 'mg-rl-out mg-rl-even', tall('19-36'), 1, 12, 1, 2, '19 ile 36 arası');
    addCell('c1', 'mg-rl-out mg-rl-col', '1. Sütun<i>2:1</i>', 3, 14, 1, 1, '1. Sütun');
    addCell('c2', 'mg-rl-out mg-rl-col', '2. Sütun<i>2:1</i>', 4, 14, 1, 1, '2. Sütun');
    addCell('c3', 'mg-rl-out mg-rl-col', '3. Sütun<i>2:1</i>', 5, 14, 1, 1, '3. Sütun');

    // Fiş seçici
    const chipBtns = CHIP_VALUES.map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mg-rl-chipbtn mg-rl-chip-${v}`;
      b.dataset.chip = String(v);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `${v} fiş`);
      b.innerHTML = `<span>${v}</span>`;
      el.chips.appendChild(b);
      return b;
    });

    /* --------------------------- Çark kanvası --------------------------- */
    const ctx2d = el.canvas.getContext('2d');
    let size = 0;
    let dpr = 1;
    let layers = null;

    function layoutCanvas() {
      const s = Math.floor(el.canvas.clientWidth);
      if (!s || s === size) return;
      size = s;
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const px = Math.round(size * dpr);
      el.canvas.width = px;
      el.canvas.height = px;
      const stat = makeCanvas(px);
      const wheel = makeCanvas(px);
      paintStatic(stat, px / 2);
      paintWheel(wheel, px / 2);
      layers = { stat, wheel };
    }
    layoutCanvas();
    let resizeObs = null;
    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(() => layoutCanvas());
      resizeObs.observe(el.canvas);
    }

    // Animasyon durumu (kozmetik; sonuç spin() anında zaten belirlenmiştir)
    const anim = {
      wheel: Math.random() * TAU,
      ballRel: null, // cepte dinlenirken tekerleğe göre açı
      ballAbs: -Math.PI / 2, // yörüngede dinlenirken mutlak açı
      spin: null,
      lastTs: 0,
      tickAt: 0,
      lastKey: null,
      lastMode: null,
      banner: null,
    };
    let raf = 0;
    let disposed = false;

    function drawFrame(ts) {
      if (!layers || !size) return;
      const S = size;
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx2d.clearRect(0, 0, S, S);
      ctx2d.drawImage(layers.stat, 0, 0, S, S);
      const cx = S / 2;
      const R = S / 2;
      ctx2d.save();
      ctx2d.translate(cx, cx);
      ctx2d.rotate(anim.wheel);
      ctx2d.drawImage(layers.wheel, -cx, -cx, S, S);
      // kazanan cep vurgusu
      if (state.highlightKey !== null && state.phase === 'betting') {
        const i = state.highlightKey;
        const a0 = pocketAngle(i) - STEP / 2;
        const a1 = pocketAngle(i) + STEP / 2;
        const pulse = 0.55 + 0.45 * Math.sin(ts / 260);
        ctx2d.save();
        ctx2d.shadowColor = `rgba(255,214,120,${0.6 + 0.4 * pulse})`;
        ctx2d.shadowBlur = R * 0.09;
        wedgePath(ctx2d, a0, a1, R * 0.5, R * 0.785);
        ctx2d.fillStyle = `rgba(255,222,140,${0.14 + 0.2 * pulse})`;
        ctx2d.fill();
        ctx2d.lineWidth = Math.max(1.5, R * 0.012);
        ctx2d.strokeStyle = `rgba(255,232,160,${0.7 + 0.3 * pulse})`;
        ctx2d.stroke();
        ctx2d.restore();
      }
      ctx2d.restore();

      // top
      let ang;
      let rad;
      if (anim.spin) {
        ang = anim.spin.ballAng;
        rad = anim.spin.ballRad;
      } else if (anim.ballRel !== null) {
        ang = anim.wheel + anim.ballRel;
        rad = R_POCKET;
      } else {
        ang = anim.ballAbs;
        rad = R_TRACK;
      }
      const bx = cx + Math.cos(ang) * rad * R;
      const by = cx + Math.sin(ang) * rad * R;
      const br = R * 0.034;
      ctx2d.save();
      ctx2d.beginPath();
      ctx2d.ellipse(bx + br * 0.45, by + br * 0.6, br * 1.05, br * 0.9, 0, 0, TAU);
      ctx2d.fillStyle = 'rgba(0,0,0,0.45)';
      ctx2d.fill();
      const g = ctx2d.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#efe6cd');
      g.addColorStop(1, '#a79c80');
      ctx2d.beginPath();
      ctx2d.arc(bx, by, br, 0, TAU);
      ctx2d.fillStyle = g;
      ctx2d.fill();
      ctx2d.restore();
    }

    function tick(mode, key, nowMs) {
      if (anim.lastMode !== mode) {
        anim.lastMode = mode;
        anim.lastKey = key;
        return;
      }
      if (key !== anim.lastKey) {
        anim.lastKey = key;
        if (nowMs - anim.tickAt > 42) {
          anim.tickAt = nowMs;
          play('rouletteTick');
        }
      }
    }

    function stepSpin(ts) {
      const sp = anim.spin;
      const p = clamp01((ts - sp.t0) / sp.dur);
      anim.wheel = sp.w0 + sp.wTot * (1 - (1 - p) * (1 - p));
      const ballAng = sp.bEnd + sp.D * Math.pow(1 - p, 3);
      let rad;
      if (p < 0.07) {
        rad = sp.rStart + (R_TRACK - sp.rStart) * smooth(p / 0.07);
      } else if (p < 0.58) {
        rad = R_TRACK + 0.004 * Math.sin(p * 90);
      } else if (p < 0.82) {
        const q = (p - 0.58) / 0.24;
        rad = R_TRACK + (R_POCKET - R_TRACK) * Math.pow(q, 1.6);
      } else {
        const u = (p - 0.82) / 0.18;
        rad = R_POCKET + 0.07 * Math.pow(1 - u, 2) * Math.abs(Math.sin(u * Math.PI * 3));
      }
      sp.ballAng = ballAng;
      sp.ballRad = rad;
      // tıklamalar: yörüngede saptırıcılar, cepte fretler
      if (p < 0.6) {
        tick('track', Math.floor(ballAng / (TAU / 8)), ts);
      } else {
        tick('pocket', Math.floor((ballAng - anim.wheel + Math.PI / 2) / STEP), ts);
      }
      if (p >= 1) finishSpin();
    }

    function loop(ts) {
      if (disposed) return;
      const dt = anim.lastTs ? Math.min(0.05, (ts - anim.lastTs) / 1000) : 0;
      anim.lastTs = ts;
      if (anim.spin) {
        stepSpin(ts);
      } else {
        anim.wheel += dt * 0.22; // boşta yavaş dönüş
      }
      if (anim.banner) stepBanner(ts);
      drawFrame(ts);
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    /* --------------------------- Arayüz güncelleme --------------------------- */
    const totalBet = () => sumBets(state.bets);

    function renderHistory() {
      el.history.innerHTML = '';
      for (let i = 0; i < MAX_HISTORY; i++) {
        const n = state.history[i];
        const d = document.createElement('span');
        if (n === undefined) {
          d.className = 'mg-rl-hist mg-rl-hist-empty';
        } else {
          d.className = `mg-rl-hist mg-rl-${colorOf(n)}${i === 0 ? ' mg-rl-hist-new' : ''}`;
          d.textContent = String(n);
        }
        el.history.appendChild(d);
      }
    }

    function render() {
      const spinning = state.phase === 'spinning';
      const tb = totalBet();
      el.bank.textContent = fmt(state.bankroll);
      el.bet.textContent = fmt(tb);
      if (state.spins === 0) {
        el.net.textContent = '—';
        el.net.dataset.tone = '';
      } else {
        el.net.textContent = (state.lastNet > 0 ? '+' : state.lastNet < 0 ? '−' : '') + fmt(Math.abs(state.lastNet));
        el.net.dataset.tone = state.lastNet > 0 ? 'win' : state.lastNet < 0 ? 'lose' : '';
      }
      for (const key in cells) {
        const { btn, stake } = cells[key];
        const amt = state.bets[key] || 0;
        stake.hidden = amt <= 0;
        if (amt > 0) stake.textContent = fmtShort(amt);
        btn.classList.toggle('mg-rl-has-bet', amt > 0);
        btn.classList.toggle('mg-rl-win', state.winKeys.has(key));
        btn.disabled = spinning;
      }
      chipBtns.forEach((b) => {
        const v = Number(b.dataset.chip);
        const on = v === state.selectedChip;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.classList.toggle('is-poor', v > state.bankroll);
        b.disabled = spinning;
      });
      el.undo.disabled = spinning || state.undoStack.length === 0;
      el.clear.disabled = spinning || tb === 0;
      const lastCost = sumBets(state.lastBets);
      el.rebet.disabled = spinning || tb > 0 || lastCost === 0 || lastCost > state.bankroll;
      el.double.disabled = spinning || tb === 0 || tb > state.bankroll;
      el.spin.disabled = spinning || tb === 0;
      el.spin.textContent = spinning ? 'Çark Dönüyor…' : 'Çarkı Çevir';
      el.spin.classList.toggle('is-busy', spinning);
      el.refill.hidden = !(state.phase === 'betting' && state.bankroll <= 0 && tb === 0);
      root.classList.toggle('is-spinning', spinning);
    }

    function setBanner(tone, ballTxt, ballCls, title, sub, amt) {
      el.banner.dataset.tone = tone;
      el.bball.textContent = ballTxt;
      el.bball.className = 'mg-rl-banner-ball' + (ballCls ? ' mg-rl-' + ballCls : '');
      el.btitle.textContent = title;
      el.bsub.textContent = sub;
      el.bamt.textContent = amt || '';
      // animasyonu yeniden tetikle
      el.banner.classList.remove('mg-rl-banner-pop');
      void el.banner.offsetWidth;
      el.banner.classList.add('mg-rl-banner-pop');
    }

    function stepBanner(ts) {
      const b = anim.banner;
      const p = clamp01((ts - b.t0) / b.dur);
      const e = 1 - Math.pow(1 - p, 3);
      const v = Math.round(b.target * e);
      el.bamt.textContent = (b.target > 0 ? '+' : b.target < 0 ? '−' : '') + fmt(Math.abs(v));
      if (p >= 1) anim.banner = null;
    }

    /* ------------------------------ Eylemler ------------------------------ */
    function pushUndo() {
      state.undoStack.push({ ...state.bets });
      if (state.undoStack.length > 200) state.undoStack.shift();
    }

    function clearHighlight() {
      state.highlightKey = null;
      state.winKeys = new Set();
    }

    function afterBetChange() {
      clearHighlight();
      render();
    }

    function shake(node) {
      node.classList.remove('mg-rl-shake');
      void node.offsetWidth;
      node.classList.add('mg-rl-shake');
    }

    function placeBet(key) {
      if (state.phase !== 'betting') return;
      const amt = state.selectedChip;
      if (amt > state.bankroll) {
        shake(cells[key].btn);
        if (state.bankroll > 0) {
          // en yüksek karşılanabilir fişe geç
          const fit = [...CHIP_VALUES].reverse().find((v) => v <= state.bankroll);
          if (fit) state.selectedChip = fit;
        }
        render();
        return;
      }
      pushUndo();
      state.bets[key] = (state.bets[key] || 0) + amt;
      state.bankroll -= amt;
      play('chip');
      afterBetChange();
    }

    function undo() {
      if (state.phase !== 'betting' || !state.undoStack.length) return;
      const prev = state.undoStack.pop();
      state.bankroll += totalBet() - sumBets(prev);
      state.bets = prev;
      play('chip');
      afterBetChange();
    }

    function clearAll() {
      if (state.phase !== 'betting' || totalBet() === 0) return;
      pushUndo();
      state.bankroll += totalBet();
      state.bets = {};
      play('chip');
      afterBetChange();
    }

    function rebet() {
      const cost = sumBets(state.lastBets);
      if (state.phase !== 'betting' || totalBet() > 0 || !cost || cost > state.bankroll) return;
      pushUndo();
      state.bets = { ...state.lastBets };
      state.bankroll -= cost;
      play('chip');
      afterBetChange();
    }

    function doubleBets() {
      const tb = totalBet();
      if (state.phase !== 'betting' || tb === 0 || tb > state.bankroll) return;
      pushUndo();
      for (const k in state.bets) state.bets[k] *= 2;
      state.bankroll -= tb;
      play('chip');
      afterBetChange();
    }

    function refill() {
      if (state.phase !== 'betting' || state.bankroll > 0 || totalBet() > 0) return;
      state.bankroll = STARTING_CHIPS;
      state.undoStack = [];
      state.selectedChip = 50;
      play('chip');
      setBanner('idle', '?', '', 'Yeni fişler masada', `${fmt(STARTING_CHIPS)} fişle yeniden başla.`, '');
      render();
    }

    function spin() {
      if (state.phase !== 'betting' || totalBet() === 0) return;
      clearHighlight();
      state.phase = 'spinning';

      // ADİL RNG: kazanan cep YALNIZCA şimdi, çevirme anında belirlenir.
      const idx = secureRandomIndex(POCKETS);
      const result = WHEEL_ORDER[idx];

      const now = performance.now();
      const dur = reduceMotion ? 2200 : 7000;
      const w0 = anim.wheel;
      const wTot = TAU * (reduceMotion ? 1.5 : 3.5 + Math.random() * 1.5);
      const wEnd = w0 + wTot;
      const bEnd = wEnd + pocketAngle(idx);
      const b0 = anim.ballRel !== null ? w0 + anim.ballRel : anim.ballAbs;
      const rStart = anim.ballRel !== null ? R_POCKET : R_TRACK;
      const D = TAU * (reduceMotion ? 3 : 7) + mod(b0 - bEnd, TAU);
      anim.spin = { t0: now, dur, w0, wTot, bEnd, D, rStart, idx, result, ballAng: b0, ballRad: rStart };
      anim.ballRel = null;
      anim.lastMode = null;
      anim.lastKey = null;

      setBanner('spin', '…', '', 'Top dönüyor…', 'Rien ne va plus — bahisler kapandı.', '');
      render();
    }

    function finishSpin() {
      const sp = anim.spin;
      if (!sp) return;
      anim.spin = null;
      anim.wheel = sp.w0 + sp.wTot;
      anim.ballRel = pocketAngle(sp.idx);
      anim.ballAbs = anim.wheel + anim.ballRel;

      const result = sp.result;
      const staked = totalBet();
      const ret = calcReturn(state.bets, result);
      const net = ret - staked;

      const winKeys = new Set();
      for (const k in state.bets) if (state.bets[k] > 0 && BETS[k].test(result)) winKeys.add(k);
      // sonucun tablodaki tüm kazanan alanlarını vurgula
      for (const k in BETS) if (BETS[k].test(result)) winKeys.add(k);

      state.bankroll += ret;
      state.lastBets = { ...state.bets };
      state.bets = {};
      state.undoStack = [];
      state.lastResult = result;
      state.lastNet = net;
      state.history = [result, ...state.history].slice(0, MAX_HISTORY);
      state.highlightKey = sp.idx;
      state.winKeys = winKeys;
      state.phase = 'betting';
      state.spins += 1;
      if (state.selectedChip > state.bankroll && state.bankroll > 0) {
        const fit = [...CHIP_VALUES].reverse().find((v) => v <= state.bankroll);
        if (fit) state.selectedChip = fit;
      }

      const col = colorOf(result);
      const title = `${result} · ${COLOR_TR[col]}`;
      const sub =
        result === 0
          ? 'Sıfır! Yalnızca 0 numaralı bahis kazanır.'
          : `${result % 2 ? 'Tek' : 'Çift'} · ${result <= 18 ? '1-18' : '19-36'} · ${Math.ceil(result / 12)}. Düzine · ${
              result % 3 === 0 ? 3 : result % 3
            }. Sütun`;
      const tone = net > 0 ? 'win' : net < 0 ? 'lose' : 'push';
      setBanner(tone, String(result), col, title, sub, '');
      anim.banner = { t0: performance.now(), dur: 1100, target: net };

      if (net > 0) play('win');
      else if (net < 0) play('lose');

      const outcome = net > 0 ? 'win' : net < 0 ? 'loss' : 'draw';
      try {
        ctx.recordResult?.({ outcome, score: state.bankroll });
      } catch (_) {
        /* istatistik hatası oyunu bozmasın */
      }

      renderHistory();
      render();
    }

    /* ------------------------------ Olaylar ------------------------------ */
    function onClick(e) {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      const cell = t.closest('[data-bet]');
      if (cell && root.contains(cell)) {
        placeBet(cell.dataset.bet);
        return;
      }
      const chip = t.closest('[data-chip]');
      if (chip && root.contains(chip)) {
        if (state.phase !== 'betting') return;
        state.selectedChip = Number(chip.dataset.chip);
        play('chip');
        render();
        return;
      }
      const act = t.closest('[data-act]');
      if (!act || !root.contains(act)) return;
      switch (act.dataset.act) {
        case 'undo':
          undo();
          break;
        case 'clear':
          clearAll();
          break;
        case 'rebet':
          rebet();
          break;
        case 'double':
          doubleBets();
          break;
        case 'refill':
          refill();
          break;
        case 'spin':
          spin();
          break;
        default:
      }
    }
    root.addEventListener('click', onClick);

    renderHistory();
    render();

    /* ------------------------------ Temizlik ------------------------------ */
    return function cleanup() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      anim.spin = null;
      anim.banner = null;
      if (resizeObs) resizeObs.disconnect();
      root.removeEventListener('click', onClick);
      if (root.parentNode) root.parentNode.removeChild(root);
    };
  },
};

export default rouletteGame;
