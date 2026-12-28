import { computeSquadStats } from './engine.js';

/**
 * Maç Simülatörü
 * İki kadronun Ortalama Reytingi, Kimyası (kulüp/ülke) ve Pozisyon Dengesine göre
 * gerçekçi skor ve dakika-dakika maç olayları üretir.
 * 4 kişilik masalarda lig usulü (herkes herkesle) mini turnuva oynatır.
 */

function pickScorer(squad) {
  if (!squad.length) return { name: 'Oyuncu', pos: 'FOR' };
  const weights = squad.map((p) => {
    let w = p.pos === 'FOR' ? 6.5 : p.pos === 'ORT' ? 3.2 : p.pos === 'DEF' ? 1.1 : 0.08;
    w *= 0.7 + Math.max(0, (p.rating - 65) / 30);
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < squad.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return squad[i];
  }
  return squad[0];
}

function pickAssister(squad, scorerId) {
  const candidates = squad.filter((p) => p.id !== scorerId && p.pos !== 'KL');
  if (!candidates.length) return null;
  const weights = candidates.map((p) =>
    p.pos === 'ORT' ? 5.0 : p.pos === 'FOR' ? 3.2 : 1.8
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

function samplePoisson(lambda) {
  const safe = Math.max(0.25, Math.min(4.8, lambda));
  const L = Math.exp(-safe);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= Math.random();
  } while (p > L && k < 7);
  return Math.max(0, k - 1);
}

export function simulateMatch(playerA, playerB, pack, allowDraw = false) {
  const statsA = computeSquadStats(playerA.squad, pack);
  const statsB = computeSquadStats(playerB.squad, pack);

  const diff = statsA.overallPower - statsB.overallPower;
  // Ortalama 1.45 gol; güç farkı başına xG artar/azalır
  const lambdaA = Math.max(0.45, Math.min(3.8, 1.45 + diff * 0.14));
  const lambdaB = Math.max(0.45, Math.min(3.8, 1.45 - diff * 0.14));

  const goalsA = samplePoisson(lambdaA);
  const goalsB = samplePoisson(lambdaB);

  const events = [];

  const gkA = playerA.squad.find((p) => p.pos === 'KL') || playerA.squad[0] || null;
  const gkB = playerB.squad.find((p) => p.pos === 'KL') || playerB.squad[0] || null;

  for (let i = 0; i < goalsA; i += 1) {
    const scorer = pickScorer(playerA.squad);
    const assist = Math.random() < 0.72 ? pickAssister(playerA.squad, scorer.id) : null;
    events.push({
      minute: 4 + Math.floor(Math.random() * 84),
      side: 'A',
      attackingSide: 'A',
      type: 'goal',
      scorer,
      assist,
      keeper: gkB,
      shotY: Number((0.24 + Math.random() * 0.52).toFixed(2)),
      teamName: playerA.name,
      teamColor: playerA.color,
      text: assist
        ? `GOL! ${scorer.name} (Asist: ${assist.name})`
        : `GOL! ${scorer.name}`,
    });
  }

  for (let i = 0; i < goalsB; i += 1) {
    const scorer = pickScorer(playerB.squad);
    const assist = Math.random() < 0.72 ? pickAssister(playerB.squad, scorer.id) : null;
    events.push({
      minute: 4 + Math.floor(Math.random() * 84),
      side: 'B',
      attackingSide: 'B',
      type: 'goal',
      scorer,
      assist,
      keeper: gkA,
      shotY: Number((0.24 + Math.random() * 0.52).toFixed(2)),
      teamName: playerB.name,
      teamColor: playerB.color,
      text: assist
        ? `GOL! ${scorer.name} (Asist: ${assist.name})`
        : `GOL! ${scorer.name}`,
    });
  }

  // Renkli maç anları (kaleci kurtarışı / direkten dönen)
  if (gkA) {
    const shooterB = pickScorer(playerB.squad);
    events.push({
      minute: 18 + Math.floor(Math.random() * 66),
      side: 'A',
      attackingSide: 'B',
      type: 'save',
      shooter: shooterB,
      keeper: gkA,
      shotY: Number((0.28 + Math.random() * 0.44).toFixed(2)),
      teamName: playerA.name,
      teamColor: playerA.color,
      text: `${gkA.name} mutlak golü çıkardı!`,
    });
  }
  if (gkB) {
    const shooterA = pickScorer(playerA.squad);
    events.push({
      minute: 18 + Math.floor(Math.random() * 66),
      side: 'B',
      attackingSide: 'A',
      type: 'save',
      shooter: shooterA,
      keeper: gkB,
      shotY: Number((0.28 + Math.random() * 0.44).toFixed(2)),
      teamName: playerB.name,
      teamColor: playerB.color,
      text: `${gkB.name} kritik kurtarış yaptı!`,
    });
  }

  if (goalsA + goalsB <= 1) {
    const postSide = diff >= 0 ? 'A' : 'B';
    const postTeam = postSide === 'A' ? playerA : playerB;
    const shooter = pickScorer(postTeam.squad);
    events.push({
      minute: 28 + Math.floor(Math.random() * 48),
      side: postSide,
      attackingSide: postSide,
      type: 'post',
      shooter,
      shotY: Math.random() < 0.5 ? 0.21 : 0.79,
      teamName: postTeam.name,
      teamColor: postTeam.color,
      text: `${shooter.name}'in sert şutu direkten döndü!`,
    });
  }

  events.sort((a, b) => a.minute - b.minute);
  let lastMin = 0;
  for (const ev of events) {
    if (ev.minute < 90) {
      if (ev.minute <= lastMin) {
        ev.minute = Math.min(89, lastMin + 1);
      }
      lastMin = ev.minute;
    }
  }

  let winnerId = null;
  let decidedBy = 'normal';
  let penalties = null;

  if (goalsA > goalsB) {
    winnerId = playerA.id;
  } else if (goalsB > goalsA) {
    winnerId = playerB.id;
  } else if (!allowDraw) {
    // Beraberlikte penaltı atışları!
    decidedBy = 'penalties';
    const penEdge = 0.5 + Math.max(-0.14, Math.min(0.14, diff * 0.015));
    let penA = 3 + Math.floor(Math.random() * 3);
    let penB = 3 + Math.floor(Math.random() * 3);
    if (penA === penB) {
      if (Math.random() < penEdge) penA += 1;
      else penB += 1;
    }
    penalties = { a: penA, b: penB };
    winnerId = penA > penB ? playerA.id : playerB.id;
    events.push({
      minute: 120,
      side: winnerId === playerA.id ? 'A' : 'B',
      type: 'pen',
      teamName: winnerId === playerA.id ? playerA.name : playerB.name,
      teamColor: winnerId === playerA.id ? playerA.color : playerB.color,
      text: `Penaltılar: ${penA} - ${penB}`,
    });
  }

  // Maç istatistikleri
  const possessionA = Math.max(36, Math.min(64, Math.round(50 + diff * 1.4 + (Math.random() * 6 - 3))));
  const shotsA = Math.max(goalsA + 2, Math.round(goalsA * 2.4 + 4 + Math.max(0, diff * 0.4) + Math.random() * 4));
  const shotsB = Math.max(goalsB + 2, Math.round(goalsB * 2.4 + 4 + Math.max(0, -diff * 0.4) + Math.random() * 4));

  return {
    playerA,
    playerB,
    statsA,
    statsB,
    goalsA,
    goalsB,
    possessionA,
    possessionB: 100 - possessionA,
    shotsA,
    shotsB,
    events,
    winnerId,
    decidedBy,
    penalties,
  };
}

export function simulateTournament(players, pack) {
  if (players.length === 2) {
    const match = simulateMatch(players[0], players[1], pack, false);
    const standings = [
      { player: players[0], stats: match.statsA, played: 1, won: match.winnerId === players[0].id ? 1 : 0, drawn: 0, lost: match.winnerId === players[1].id ? 1 : 0, gf: match.goalsA, ga: match.goalsB, pts: match.winnerId === players[0].id ? 3 : 0 },
      { player: players[1], stats: match.statsB, played: 1, won: match.winnerId === players[1].id ? 1 : 0, drawn: 0, lost: match.winnerId === players[0].id ? 1 : 0, gf: match.goalsB, ga: match.goalsA, pts: match.winnerId === players[1].id ? 3 : 0 },
    ].sort((a, b) => b.pts - a.pts);

    return {
      isTournament: false,
      featuredMatch: match,
      matches: [match],
      standings,
      champion: players.find((p) => p.id === match.winnerId) || players[0],
    };
  }

  // 4 Kişilik lig usulü (6 maç)
  const table = new Map();
  players.forEach((p) => {
    table.set(p.id, {
      player: p,
      stats: computeSquadStats(p.squad, pack),
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      pts: 0,
    });
  });

  const matches = [];
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const m = simulateMatch(players[i], players[j], pack, true);
      matches.push(m);
      const rowA = table.get(players[i].id);
      const rowB = table.get(players[j].id);
      rowA.played += 1;
      rowB.played += 1;
      rowA.gf += m.goalsA;
      rowA.ga += m.goalsB;
      rowB.gf += m.goalsB;
      rowB.ga += m.goalsA;
      if (m.goalsA > m.goalsB) {
        rowA.won += 1;
        rowB.lost += 1;
        rowA.pts += 3;
      } else if (m.goalsB > m.goalsA) {
        rowB.won += 1;
        rowA.lost += 1;
        rowB.pts += 3;
      } else {
        rowA.drawn += 1;
        rowB.drawn += 1;
        rowA.pts += 1;
        rowB.pts += 1;
      }
    }
  }

  const standings = Array.from(table.values()).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return b.stats.overallPower - a.stats.overallPower;
  });

  // İlk oyuncunun (tek insan varsa en yüksek sıralı rakiple) veya liderin öne çıkan maçını seç
  const humans = players.filter((p) => p.isHuman);
  let featuredMatch = null;
  if (humans.length === 1) {
    const humanId = humans[0].id;
    const rankedOpponents = standings.filter((row) => row.player.id !== humanId);
    for (const opp of rankedOpponents) {
      featuredMatch = matches.find(
        (m) =>
          (m.playerA.id === humanId && m.playerB.id === opp.player.id) ||
          (m.playerB.id === humanId && m.playerA.id === opp.player.id)
      );
      if (featuredMatch) break;
    }
  }
  if (!featuredMatch) {
    featuredMatch =
      matches.find((m) => m.playerA.id === standings[0].player.id && m.playerB.id === standings[1].player.id) ||
      matches.find((m) => m.playerA.id === standings[1].player.id && m.playerB.id === standings[0].player.id) ||
      matches[0];
  }

  return {
    isTournament: true,
    featuredMatch,
    matches,
    standings,
    champion: standings[0].player,
  };
}
