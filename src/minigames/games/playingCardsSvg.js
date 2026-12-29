/**
 * VIP Blackjack 21 — High-Craft Vector Playing Cards & Casino Chips SVG Renderer
 * Zero external assets, zero duplicate SVG <defs> ID collisions, crisp at any DPI.
 */

export const SUITS = Object.freeze({
  SPADES: { id: 'SPADES', symbol: '♠', label: 'Maça', isRed: false },
  HEARTS: { id: 'HEARTS', symbol: '♥', label: 'Kupa', isRed: true },
  DIAMONDS: { id: 'DIAMONDS', symbol: '♦', label: 'Karo', isRed: true },
  CLUBS: { id: 'CLUBS', symbol: '♣', label: 'Sinek', isRed: false },
});

export const SUIT_LIST = Object.freeze([
  SUITS.SPADES,
  SUITS.HEARTS,
  SUITS.DIAMONDS,
  SUITS.CLUBS,
]);

export const RANKS = Object.freeze([
  { id: 'ACE', label: 'A', value: 11 },
  { id: 'TWO', label: '2', value: 2 },
  { id: 'THREE', label: '3', value: 3 },
  { id: 'FOUR', label: '4', value: 4 },
  { id: 'FIVE', label: '5', value: 5 },
  { id: 'SIX', label: '6', value: 6 },
  { id: 'SEVEN', label: '7', value: 7 },
  { id: 'EIGHT', label: '8', value: 8 },
  { id: 'NINE', label: '9', value: 9 },
  { id: 'TEN', label: '10', value: 10 },
  { id: 'JACK', label: 'J', value: 10 },
  { id: 'QUEEN', label: 'Q', value: 10 },
  { id: 'KING', label: 'K', value: 10 },
]);

const RED_INK = '#c2272d';
const BLACK_INK = '#151d19';
const GOLD_ACCENT = '#d59d38';
const GOLD_BRIGHT = '#e8ba5a';

/**
 * Renders a crisp vector suit pip centered at (cx, cy) with bounding box `size`.
 */
export function renderSuitPipSvg(suitId, cx, cy, size, color, { inverted = false } = {}) {
  const half = size / 2;
  const rot = inverted ? ` rotate(180)` : '';
  const scale = size / 24;
  const transform = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})${rot} scale(${scale.toFixed(4)}) translate(-12 -12)`;

  switch (suitId) {
    case 'DIAMONDS':
      return `<g transform="${transform}">
        <path d="M12 1.2 C14.6 5.6 18.4 9.4 22.4 12 C18.4 14.6 14.6 18.4 12 22.8 C9.4 18.4 5.6 14.6 1.6 12 C5.6 9.4 9.4 5.6 12 1.2 Z" fill="${color}"/>
      </g>`;

    case 'HEARTS':
      return `<g transform="${transform}">
        <path d="M12 21.8 C7.8 18.3 2 14.1 2 8.4 C2 4.7 4.8 2.2 8.1 2.2 C10.1 2.2 11.4 3.3 12 4.7 C12.6 3.3 13.9 2.2 15.9 2.2 C19.2 2.2 22 4.7 22 8.4 C22 14.1 16.2 18.3 12 21.8 Z" fill="${color}"/>
      </g>`;

    case 'CLUBS':
      return `<g transform="${transform}">
        <circle cx="12" cy="6.6" r="4.5" fill="${color}"/>
        <circle cx="6.7" cy="13.2" r="4.5" fill="${color}"/>
        <circle cx="17.3" cy="13.2" r="4.5" fill="${color}"/>
        <circle cx="12" cy="11.6" r="2.6" fill="${color}"/>
        <path d="M10.6 13.4 L8.4 21.8 L15.6 21.8 L13.4 13.4 Z" fill="${color}"/>
      </g>`;

    case 'SPADES':
    default:
      if (half <= 0) return '';
      return `<g transform="${transform}">
        <path d="M12 1.8 C8.1 6.4 2.2 10.2 2.2 14.6 C2.2 17.6 4.6 19.4 7.3 19.4 C9.1 19.4 10.4 18.5 11.1 17.3 L9.1 22.2 L14.9 22.2 L12.9 17.3 C13.6 18.5 14.9 19.4 16.7 19.4 C19.4 19.4 21.8 17.6 21.8 14.6 C21.8 10.2 15.9 6.4 12 1.8 Z" fill="${color}"/>
      </g>`;
  }
}

/**
 * Traditional playing card pip coordinate tables inside 120x168 viewBox.
 * Clear of corner indices (x <= 27 and x >= 93).
 */
const PIP_LAYOUTS = {
  '2': [
    [60, 40, false],
    [60, 128, true],
  ],
  '3': [
    [60, 38, false],
    [60, 84, false],
    [60, 130, true],
  ],
  '4': [
    [45, 40, false],
    [75, 40, false],
    [45, 128, true],
    [75, 128, true],
  ],
  '5': [
    [45, 40, false],
    [75, 40, false],
    [60, 84, false],
    [45, 128, true],
    [75, 128, true],
  ],
  '6': [
    [45, 38, false],
    [75, 38, false],
    [45, 84, false],
    [75, 84, false],
    [45, 130, true],
    [75, 130, true],
  ],
  '7': [
    [45, 38, false],
    [75, 38, false],
    [60, 61, false],
    [45, 84, false],
    [75, 84, false],
    [45, 130, true],
    [75, 130, true],
  ],
  '8': [
    [45, 38, false],
    [75, 38, false],
    [60, 61, false],
    [45, 84, false],
    [75, 84, false],
    [60, 107, true],
    [45, 130, true],
    [75, 130, true],
  ],
  '9': [
    [45, 36, false],
    [75, 36, false],
    [45, 68, false],
    [75, 68, false],
    [60, 84, false],
    [45, 100, true],
    [75, 100, true],
    [45, 132, true],
    [75, 132, true],
  ],
  '10': [
    [45, 36, false],
    [75, 36, false],
    [60, 52, false],
    [45, 68, false],
    [75, 68, false],
    [45, 100, true],
    [75, 100, true],
    [60, 116, true],
    [45, 132, true],
    [75, 132, true],
  ],
};

function renderAceCenterSvg(suitId, inkColor) {
  const isSpade = suitId === 'SPADES';
  return `
    <g>
      <circle cx="60" cy="84" r="30" fill="${GOLD_ACCENT}" fill-opacity="0.07" stroke="${GOLD_ACCENT}" stroke-width="1.1" stroke-opacity="0.46"/>
      <circle cx="60" cy="84" r="25" fill="none" stroke="${GOLD_ACCENT}" stroke-width="0.8" stroke-dasharray="2.5 2.5" stroke-opacity="0.55"/>
      <polygon points="60,48 63,53 57,53" fill="${GOLD_ACCENT}" fill-opacity="0.65"/>
      <polygon points="60,120 63,115 57,115" fill="${GOLD_ACCENT}" fill-opacity="0.65"/>
      ${renderSuitPipSvg(suitId, 60, 84, isSpade ? 44 : 40, inkColor)}
      ${
        isSpade
          ? `<circle cx="60" cy="83" r="5.5" fill="none" stroke="${GOLD_BRIGHT}" stroke-width="1.3" stroke-opacity="0.88"/>
             <circle cx="60" cy="83" r="2.1" fill="${GOLD_BRIGHT}" fill-opacity="0.88"/>`
          : ''
      }
    </g>
  `;
}

function renderCourtCenterSvg(rankLabel, suitId, inkColor) {
  let crownAndMotif = '';

  if (rankLabel === 'J') {
    // Vale (Jack): Noble coronet + crossed halberd lances + shield medallion
    crownAndMotif = `
      <line x1="40" y1="44" x2="80" y2="124" stroke="${GOLD_ACCENT}" stroke-width="1.6" stroke-opacity="0.55"/>
      <line x1="80" y1="44" x2="40" y2="124" stroke="${GOLD_ACCENT}" stroke-width="1.6" stroke-opacity="0.55"/>
      <!-- Top Coronet -->
      <path d="M45 53 L47 41 L54 48 L60 38 L66 48 L73 41 L75 53 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.1" stroke-linejoin="round"/>
      <rect x="45" y="53" width="30" height="3.6" rx="1.5" fill="${inkColor}"/>
      <circle cx="47" cy="39.5" r="1.8" fill="${inkColor}"/>
      <circle cx="60" cy="36.5" r="2.1" fill="${inkColor}"/>
      <circle cx="73" cy="39.5" r="1.8" fill="${inkColor}"/>
      <!-- Bottom Mirrored Coronet -->
      <g transform="rotate(180 60 84)">
        <path d="M45 53 L47 41 L54 48 L60 38 L66 48 L73 41 L75 53 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.1" stroke-linejoin="round"/>
        <rect x="45" y="53" width="30" height="3.6" rx="1.5" fill="${inkColor}"/>
      </g>
      <!-- Knight Shield -->
      <path d="M60 63 L76 70 L73 91 C71 100 60 106 60 106 C60 106 49 100 47 91 L44 70 Z" fill="#faf7ef" stroke="${GOLD_ACCENT}" stroke-width="1.6"/>
      ${renderSuitPipSvg(suitId, 60, 84, 22, inkColor)}
    `;
  } else if (rankLabel === 'Q') {
    // Kız (Queen): Regal arched pearl diadem + diamond jewel rosette
    crownAndMotif = `
      <polygon points="60,57 83,84 60,111 37,84" fill="${inkColor}" fill-opacity="0.08" stroke="${GOLD_ACCENT}" stroke-width="1.2"/>
      <!-- Top Queen Tiara -->
      <path d="M43 54 C44 43 51 39 60 37 C69 39 76 43 77 54 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.1"/>
      <path d="M46 54 L51 43 L60 51 L69 43 L74 54" fill="none" stroke="${inkColor}" stroke-width="1.1" stroke-opacity="0.7"/>
      <rect x="43" y="53.5" width="34" height="3.5" rx="1.5" fill="${inkColor}"/>
      <circle cx="60" cy="35.5" r="2.3" fill="${inkColor}"/>
      <circle cx="50" cy="39.5" r="1.7" fill="${GOLD_ACCENT}"/>
      <circle cx="70" cy="39.5" r="1.7" fill="${GOLD_ACCENT}"/>
      <!-- Bottom Mirrored Tiara -->
      <g transform="rotate(180 60 84)">
        <path d="M43 54 C44 43 51 39 60 37 C69 39 76 43 77 54 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.1"/>
        <rect x="43" y="53.5" width="34" height="3.5" rx="1.5" fill="${inkColor}"/>
      </g>
      <!-- Jewel Medallion -->
      <circle cx="60" cy="84" r="18.5" fill="#faf7ef" stroke="${GOLD_ACCENT}" stroke-width="1.6"/>
      <circle cx="60" cy="84" r="15" fill="none" stroke="${inkColor}" stroke-width="0.7" stroke-opacity="0.35"/>
      ${renderSuitPipSvg(suitId, 60, 84, 22, inkColor)}
    `;
  } else {
    // Papaz (King): Sovereign 5-point crown + crossed royal swords + grand crest
    crownAndMotif = `
      <line x1="39" y1="58" x2="81" y2="110" stroke="${inkColor}" stroke-width="1.5" stroke-opacity="0.32"/>
      <line x1="81" y1="58" x2="39" y2="110" stroke="${inkColor}" stroke-width="1.5" stroke-opacity="0.32"/>
      <!-- Top Sovereign Crown -->
      <path d="M41 54 L42 39 L50 47 L55 37 L60 45 L65 37 L70 47 L78 39 L79 54 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.15" stroke-linejoin="round"/>
      <rect x="41" y="53.5" width="38" height="4.2" rx="1.5" fill="${inkColor}"/>
      <circle cx="51" cy="55.6" r="1.2" fill="${GOLD_BRIGHT}"/>
      <circle cx="60" cy="55.6" r="1.4" fill="${GOLD_BRIGHT}"/>
      <circle cx="69" cy="55.6" r="1.2" fill="${GOLD_BRIGHT}"/>
      <circle cx="60" cy="34.5" r="2.2" fill="${inkColor}"/>
      <!-- Bottom Mirrored Sovereign Crown -->
      <g transform="rotate(180 60 84)">
        <path d="M41 54 L42 39 L50 47 L55 37 L60 45 L65 37 L70 47 L78 39 L79 54 Z" fill="${GOLD_BRIGHT}" stroke="${GOLD_ACCENT}" stroke-width="1.15" stroke-linejoin="round"/>
        <rect x="41" y="53.5" width="38" height="4.2" rx="1.5" fill="${inkColor}"/>
      </g>
      <!-- Royal Octagon Medallion -->
      <rect x="42" y="66" width="36" height="36" rx="9" fill="#faf7ef" stroke="${GOLD_ACCENT}" stroke-width="1.8"/>
      <rect x="45" y="69" width="30" height="30" rx="6.5" fill="none" stroke="${inkColor}" stroke-width="0.8" stroke-opacity="0.32"/>
      ${renderSuitPipSvg(suitId, 60, 84, 23, inkColor)}
    `;
  }

  return `
    <g>
      <rect x="31" y="25" width="58" height="118" rx="6" fill="${GOLD_ACCENT}" fill-opacity="0.08" stroke="${GOLD_ACCENT}" stroke-width="1.25" stroke-opacity="0.72"/>
      <rect x="34" y="28" width="52" height="112" rx="4" fill="none" stroke="${inkColor}" stroke-width="0.6" stroke-opacity="0.24"/>
      ${renderSuitPipSvg(suitId, 40.5, 35.5, 9.5, inkColor)}
      ${renderSuitPipSvg(suitId, 79.5, 132.5, 9.5, inkColor, { inverted: true })}
      ${crownAndMotif}
    </g>
  `;
}

function renderCornerIndexSvg(rankLabel, suitId, inkColor) {
  const isTen = rankLabel === '10';
  const fontSize = isTen ? 19.5 : 22;
  const letterSpacing = isTen ? '-1.1' : '0';
  return `
    <text x="16.5" y="25" text-anchor="middle"
          font-family="'Barlow Condensed', system-ui, sans-serif"
          font-weight="800" font-size="${fontSize}" letter-spacing="${letterSpacing}"
          fill="${inkColor}">${rankLabel}</text>
    ${renderSuitPipSvg(suitId, 16.5, 37.5, 13.5, inkColor)}
  `;
}

/**
 * Renders the front SVG of a playing card (`viewBox="0 0 120 168"`).
 */
export function renderCardFaceSvg(card) {
  if (!card || !card.rank || !card.suit) {
    return renderCardBackSvg();
  }
  const rankLabel = card.rank.label;
  const suitId = card.suit.id;
  const inkColor = card.suit.isRed ? RED_INK : BLACK_INK;

  let centerArtwork = '';
  if (rankLabel === 'A') {
    centerArtwork = renderAceCenterSvg(suitId, inkColor);
  } else if (rankLabel === 'J' || rankLabel === 'Q' || rankLabel === 'K') {
    centerArtwork = renderCourtCenterSvg(rankLabel, suitId, inkColor);
  } else {
    const coords = PIP_LAYOUTS[rankLabel] || [];
    const pipSize = coords.length >= 9 ? 17.5 : coords.length >= 7 ? 18.5 : 20;
    centerArtwork = coords
      .map(([x, y, inv]) => renderSuitPipSvg(suitId, x, y, pipSize, inkColor, { inverted: inv }))
      .join('');
  }

  const corner = renderCornerIndexSvg(rankLabel, suitId, inkColor);

  return `
    <svg class="mg-bj-card-svg" viewBox="0 0 120 168" aria-hidden="true">
      <rect x="1" y="1" width="118" height="166" rx="11" fill="#faf7ef" stroke="#d7cfbe" stroke-width="1.5"/>
      <rect x="4.5" y="4.5" width="111" height="159" rx="8" fill="none" stroke="#e4dccb" stroke-width="0.8"/>
      ${corner}
      <g transform="rotate(180 60 84)">
        ${corner}
      </g>
      ${centerArtwork}
    </svg>
  `;
}

/**
 * Renders the luxury gold-filigree emerald card back SVG (`viewBox="0 0 120 168"`).
 */
export function renderCardBackSvg() {
  const latticeLines = [];
  for (let offset = -120; offset <= 160; offset += 16) {
    latticeLines.push(
      `<line x1="14" y1="${offset}" x2="106" y2="${offset + 92}" stroke="${GOLD_ACCENT}" stroke-width="0.7" stroke-opacity="0.22"/>`,
      `<line x1="106" y1="${offset}" x2="14" y2="${offset + 92}" stroke="${GOLD_ACCENT}" stroke-width="0.7" stroke-opacity="0.22"/>`
    );
  }

  return `
    <svg class="mg-bj-card-svg" viewBox="0 0 120 168" aria-hidden="true">
      <!-- Card Rim & Deep Emerald Base -->
      <rect x="1" y="1" width="118" height="166" rx="11" fill="#f3ede0" stroke="#cbb994" stroke-width="1.4"/>
      <rect x="5" y="5" width="110" height="158" rx="8.5" fill="#0b2219"/>
      <!-- Gold Filigree Double Frame -->
      <rect x="9" y="9" width="102" height="150" rx="6" fill="#0e2c20" stroke="${GOLD_ACCENT}" stroke-width="1.4" stroke-opacity="0.85"/>
      <rect x="13" y="13" width="94" height="142" rx="4" fill="none" stroke="${GOLD_BRIGHT}" stroke-width="0.75" stroke-dasharray="3 2" stroke-opacity="0.62"/>
      <!-- Clipped-style Inner Diamond Lattice via inset group -->
      <svg x="14" y="14" width="92" height="140" viewBox="14 14 92 140">
        ${latticeLines.join('')}
      </svg>
      <!-- Corner Gold Flourishes -->
      <circle cx="19" cy="19" r="3" fill="${GOLD_ACCENT}" fill-opacity="0.75"/>
      <circle cx="101" cy="19" r="3" fill="${GOLD_ACCENT}" fill-opacity="0.75"/>
      <circle cx="19" cy="149" r="3" fill="${GOLD_ACCENT}" fill-opacity="0.75"/>
      <circle cx="101" cy="149" r="3" fill="${GOLD_ACCENT}" fill-opacity="0.75"/>
      <!-- Center Royal VIP Compass & Spade Medallion -->
      <circle cx="60" cy="84" r="27" fill="#091d15" stroke="${GOLD_ACCENT}" stroke-width="1.6"/>
      <circle cx="60" cy="84" r="22.5" fill="none" stroke="#3bc47d" stroke-width="0.9" stroke-opacity="0.55"/>
      <polygon points="60,59 64.5,79.5 85,84 64.5,88.5 60,109 55.5,88.5 35,84 55.5,79.5" fill="${GOLD_ACCENT}" fill-opacity="0.24" stroke="${GOLD_BRIGHT}" stroke-width="0.9"/>
      <circle cx="60" cy="84" r="13.5" fill="#0d291e" stroke="${GOLD_BRIGHT}" stroke-width="1.2"/>
      ${renderSuitPipSvg('SPADES', 60, 84, 16, GOLD_BRIGHT)}
    </svg>
  `;
}

/**
 * Renders a 3D-flippable playing card HTML element.
 * IMPORTANT SECURITY/FAIRNESS: When `faceDown` is true, `card` identity is NEVER written to the DOM
 * so inspecting the DOM cannot reveal the dealer's hole card prior to dealer turn!
 */
export function renderPlayingCardHtml(
  card,
  { faceDown = false, isNew = false, isFlipping = false, delayMs = 0, compact = false } = {}
) {
  const classes = [
    'mg-bj-card',
    compact ? 'is-compact' : '',
    faceDown ? 'is-facedown' : '',
    isNew ? 'is-dealing' : '',
    isFlipping ? 'is-flipping' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const styleAttr = delayMs > 0 ? ` style="--deal-delay:${delayMs}ms"` : '';
  const ariaLabel = faceDown || !card
    ? 'Kapalı Kart'
    : `${card.suit.label} ${card.rank.label}`;

  const frontContent = faceDown || !card ? '' : renderCardFaceSvg(card);

  return `
    <div class="${classes}" role="img" aria-label="${ariaLabel}"${styleAttr}>
      <div class="mg-bj-card-inner">
        <div class="mg-bj-card-face mg-bj-card-front">${frontContent}</div>
        <div class="mg-bj-card-face mg-bj-card-back">${renderCardBackSvg()}</div>
      </div>
    </div>
  `;
}

const CHIP_PALETTES = Object.freeze({
  10: { body: '#235a96', rim: '#3b82c4', stripe: '#f4efe2', center: '#173e69', text: '#f8f5ec' },
  25: { body: '#1c7c4d', rim: '#2ea86d', stripe: '#f5e7c4', center: '#125434', text: '#f8f5ec' },
  50: { body: '#b85c22', rim: '#d97a38', stripe: '#f6f1e5', center: '#7f3c12', text: '#fff8ec' },
  100: { body: '#1b221f', rim: '#d9a441', stripe: '#e6b85c', center: '#101614', text: '#f3cf85' },
  250: { body: '#982235', rim: '#d9a441', stripe: '#f5dca0', center: '#691423', text: '#fff3d6' },
});

/**
 * Renders a tactile SVG casino chip (`10`, `25`, `50`, `100`, `250`).
 */
export function renderCasinoChipSvg(denom) {
  const pal = CHIP_PALETTES[denom] || CHIP_PALETTES[100];
  const angles = [0, 60, 120, 180, 240, 300];
  const edgeSpots = angles
    .map(
      (deg) =>
        `<rect x="27.2" y="2.2" width="5.6" height="6.8" rx="1.4" fill="${pal.stripe}" transform="rotate(${deg} 30 30)"/>`
    )
    .join('');

  return `
    <svg class="mg-bj-chip-svg" viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="31.5" r="27" fill="rgba(0,0,0,0.42)"/>
      <circle cx="30" cy="29.5" r="27" fill="${pal.body}" stroke="${pal.rim}" stroke-width="1.8"/>
      <g transform="translate(0 -0.5)">
        ${edgeSpots}
      </g>
      <circle cx="30" cy="29.5" r="20.5" fill="${pal.center}" stroke="${pal.stripe}" stroke-width="1.3" stroke-dasharray="4.2 3.1" stroke-opacity="0.88"/>
      <circle cx="30" cy="29.5" r="16.5" fill="none" stroke="${pal.rim}" stroke-width="0.9" stroke-opacity="0.65"/>
      <path d="M15 21 A18 18 0 0 1 45 21" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-opacity="0.16" stroke-linecap="round"/>
      <text x="30" y="30.5" text-anchor="middle" dominant-baseline="middle"
            font-family="'Barlow Condensed', system-ui, sans-serif"
            font-weight="800" font-size="${denom >= 100 ? '16.5' : '18'}" letter-spacing="0.3"
            fill="${pal.text}">${denom}</text>
    </svg>
  `;
}
