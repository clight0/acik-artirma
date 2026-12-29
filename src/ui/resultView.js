import { escapeHtml, ICONS } from './icons.js';

function barPct(a, b) {
  const total = Math.max(1, a + b);
  return {
    a: Math.round((a / total) * 100),
    b: Math.round((b / total) * 100),
  };
}

export function renderResultView(container, result, handlers) {
  const { isTournament, featuredMatch: m, standings, champion } = result;
  const isBattle = result.matchType === 'battle' || m.matchType === 'battle';
  const powBar = barPct(m.statsA.overallPower, m.statsB.overallPower);
  const chemBar = barPct(m.statsA.chemistry, m.statsB.chemistry);
  const balBar = barPct(m.statsA.balanceScore, m.statsB.balanceScore);
  const possBar = barPct(m.possessionA, m.possessionB);

  const standingsHtml = isTournament
    ? `
      <section class="standings-card" aria-label="Lig puan durumu">
        <div class="section-label"><span>Turnuva Puan Durumu</span><span>Lig Usulü</span></div>
        <table class="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${isBattle ? 'Ekip' : 'Takım'}</th>
              <th class="num">O</th>
              <th class="num">Av</th>
              <th class="num">P</th>
            </tr>
          </thead>
          <tbody>
            ${standings
              .map(
                (row, i) => `
              <tr>
                <td class="num" style="color:${i === 0 ? 'var(--gold)' : 'var(--ink-muted)'}">${i + 1}</td>
                <td>
                  <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700">
                    <span class="chip-dot" style="background:${escapeHtml(row.player.color)}"></span>
                    ${escapeHtml(row.player.name)}
                  </span>
                </td>
                <td class="num">${row.played}</td>
                <td class="num">${row.gf - row.ga >= 0 ? `+${row.gf - row.ga}` : row.gf - row.ga}</td>
                <td class="num" style="color:var(--gold-soft)">${row.pts}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </section>
    `
    : '';

  container.innerHTML = `
    <main class="screen result-screen" id="result-screen">
      <section class="champion-banner" aria-label="Kazanan">
        <div class="champion-trophy">${ICONS.trophy}</div>
        <div class="champion-kicker">${isTournament ? 'Turnuva Şampiyonu' : isBattle ? 'Arena Şampiyonu' : 'Maçın Kazananı'}</div>
        <h1 class="champion-name" style="color:${escapeHtml(champion.color)}">${escapeHtml(champion.name)}</h1>
        ${m.mvp ? `<div class="sb-meta" style="margin-top:4px;color:var(--gold-soft)">Maçın Yıldızı (MVP): ${escapeHtml(m.mvp.name)}${isBattle ? '' : ` · ${m.mvp.rating}`}</div>` : ''}
      </section>

      <section class="scoreboard" aria-label="Skor ve karşılaştırma">
        <div class="scoreboard-teams">
          <div class="sb-team">
            <div class="sb-dot" style="background:${escapeHtml(m.playerA.color)}"></div>
            <div class="sb-name">${escapeHtml(m.playerA.name)}</div>
            <div class="sb-meta">${isBattle ? `Kimya ${m.statsA.chemistry}` : `Güç ${m.statsA.avgRating} · Kimya ${m.statsA.chemistry}`}</div>
          </div>
          <div class="sb-score">${m.goalsA} - ${m.goalsB}</div>
          <div class="sb-team">
            <div class="sb-dot" style="background:${escapeHtml(m.playerB.color)}"></div>
            <div class="sb-name">${escapeHtml(m.playerB.name)}</div>
            <div class="sb-meta">${isBattle ? `Kimya ${m.statsB.chemistry}` : `Güç ${m.statsB.avgRating} · Kimya ${m.statsB.chemistry}`}</div>
          </div>
        </div>
        ${
          m.penalties
            ? `<div class="sb-pen">${isBattle ? 'Final düellosuyla karar' : 'Penaltılarla karar'}: ${m.penalties.a} - ${m.penalties.b}</div>`
            : isTournament
              ? `<div class="sb-pen" style="color:var(--ink-muted)">${isBattle ? 'Öne Çıkan Zirve Kapışması' : 'Öne Çıkan Zirve Maçı'}</div>`
              : ''
        }

        <div class="compare-rows">
          <div class="compare-row">
            <span class="compare-val">${m.statsA.overallPower.toFixed(1)}</span>
            <div class="compare-center">
              <span class="compare-label">Toplam Güç</span>
              <div class="compare-bar">
                <div class="compare-bar-a" style="width:${powBar.a}%"></div>
                <div class="compare-bar-b" style="width:${powBar.b}%"></div>
              </div>
            </div>
            <span class="compare-val right">${m.statsB.overallPower.toFixed(1)}</span>
          </div>

          <div class="compare-row">
            <span class="compare-val">${m.statsA.chemistry}</span>
            <div class="compare-center">
              <span class="compare-label">Kimya</span>
              <div class="compare-bar">
                <div class="compare-bar-a" style="width:${chemBar.a}%"></div>
                <div class="compare-bar-b" style="width:${chemBar.b}%"></div>
              </div>
            </div>
            <span class="compare-val right">${m.statsB.chemistry}</span>
          </div>

          <div class="compare-row">
            <span class="compare-val">${m.statsA.balanceScore}</span>
            <div class="compare-center">
              <span class="compare-label">${isBattle ? 'Rol Dengesi' : 'Pozisyon Dengesi'}</span>
              <div class="compare-bar">
                <div class="compare-bar-a" style="width:${balBar.a}%"></div>
                <div class="compare-bar-b" style="width:${balBar.b}%"></div>
              </div>
            </div>
            <span class="compare-val right">${m.statsB.balanceScore}</span>
          </div>

          <div class="compare-row">
            <span class="compare-val">%${m.possessionA}</span>
            <div class="compare-center">
              <span class="compare-label">${isBattle ? 'Arena Hakimiyeti' : 'Topla Oynama'}</span>
              <div class="compare-bar">
                <div class="compare-bar-a" style="width:${possBar.a}%"></div>
                <div class="compare-bar-b" style="width:${possBar.b}%"></div>
              </div>
            </div>
            <span class="compare-val right">%${m.possessionB}</span>
          </div>
        </div>
      </section>

      ${standingsHtml}

      <section class="timeline-card" aria-label="${isBattle ? 'Savaş olayları' : 'Maç olayları'}">
        <div class="section-label"><span>${isBattle ? 'Savaş Özeti' : 'Maç Özeti'}</span><span>${m.shotsA} - ${m.shotsB} ${isBattle ? 'Hamle' : 'Şut'}</span></div>
        <div class="timeline-list">
          ${m.events
            .map(
              (ev, idx) => `
            <div class="timeline-item ${ev.type === 'goal' ? 'goal' : ''}" style="animation-delay:${idx * 70}ms">
              <span class="timeline-min">${ev.minute === 120 ? (isBattle ? 'FİN' : 'PEN') : isBattle ? `R${ev.round || idx + 1}` : `${ev.minute}'`}</span>
              <span class="chip-dot" style="background:${escapeHtml(ev.teamColor)}"></span>
              <span>${escapeHtml(ev.text)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </section>

      <div class="result-actions result-actions-3">
        <button type="button" id="watch-replay-btn" class="btn-secondary btn-replay-accent">
          ${ICONS.tv}
          <span>${isBattle ? 'Savaşı İzle' : 'Golleri İzle'}</span>
        </button>
        <button type="button" id="resimulate-btn" class="btn-secondary">
          ${ICONS.refresh}
          <span>Rövanş</span>
        </button>
        <button type="button" id="view-squads-result-btn" class="btn-secondary">
          ${ICONS.pitch}
          <span>${isBattle ? 'Ekipler' : 'Kadrolar'}</span>
        </button>
      </div>

      <button type="button" id="play-again-btn" class="btn-primary">
        ${ICONS.gavel}
        <span>Yeni Açık Artırma</span>
      </button>
      <button type="button" id="go-home-btn" class="btn-secondary">
        <span>Ana Ekrana Dön</span>
      </button>
    </main>
  `;

  container.querySelector('#watch-replay-btn')?.addEventListener('click', handlers.onReplayMatch);
  container.querySelector('#resimulate-btn')?.addEventListener('click', handlers.onResimulate);
  container.querySelector('#view-squads-result-btn')?.addEventListener('click', handlers.onViewSquads);
  container.querySelector('#play-again-btn')?.addEventListener('click', handlers.onPlayAgain);
  container.querySelector('#go-home-btn')?.addEventListener('click', handlers.onHome);
}
