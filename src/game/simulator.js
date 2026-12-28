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

function pickMarvelAttacker(squad) {
  if (!squad.length) return { name: 'Kahraman', pos: 'ATK', rating: 80 };
  const weights = squad.map((p) => {
    let w = p.pos === 'ATK' ? 5.4 : p.pos === 'MYS' ? 4.8 : p.pos === 'TEK' ? 3.5 : 3.2;
    w *= 0.7 + Math.max(0, (p.rating - 68) / 28);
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

function pickMarvelCombo(squad, attackerId) {
  const candidates = squad.filter((p) => p.id !== attackerId);
  if (!candidates.length) return null;
  const weights = candidates.map((p) =>
    p.pos === 'TEK' ? 4.6 : p.pos === 'MYS' ? 4.4 : p.pos === 'ATK' ? 3.0 : 2.2
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

function pickMarvelTank(squad) {
  if (!squad.length) return null;
  const tanks = squad.filter((p) => p.pos === 'TNK');
  if (tanks.length > 0) {
    return tanks[Math.floor(Math.random() * tanks.length)];
  }
  return [...squad].sort((a, b) => b.rating - a.rating)[0] || squad[0];
}

function pickMarvelDefender(squad) {
  if (!squad.length) return { name: 'Rakip', pos: 'TNK', rating: 80 };
  const weights = squad.map((p) => (p.pos === 'TNK' ? 3.2 : p.pos === 'ATK' ? 2.2 : 1.8));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < squad.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return squad[i];
  }
  return squad[0];
}

function pickMarvelMvp(squad) {
  if (!squad.length) return { name: 'Kahraman', pos: 'ATK', rating: 85 };
  return [...squad].sort((a, b) => (b.rating || 0) - (a.rating || 0))[0];
}

const MARVEL_HIT_VERBS = [
  'yıkıcı komboyla vurdu',
  'enerji patlamasıyla sarstı',
  'ağır darbe indirdi',
  'özel gücüyle üstünlük kurdu',
];

const MARVEL_BLOCK_VERBS = [
  'kritik saldırıyı blokladı',
  'enerji kalkanıyla atağı kesti',
  'rakip hamlesini savuşturdu',
];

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
  const isBattle = pack?.matchType === 'battle';
  const statsA = computeSquadStats(playerA.squad, pack);
  const statsB = computeSquadStats(playerB.squad, pack);

  const diff = statsA.overallPower - statsB.overallPower;
  const baseLambda = isBattle ? 1.95 : 1.45;
  const diffSlope = isBattle ? 0.17 : 0.14;
  const lambdaA = Math.max(0.45, Math.min(4.2, baseLambda + diff * diffSlope));
  const lambdaB = Math.max(0.45, Math.min(4.2, baseLambda - diff * diffSlope));

  const goalsA = samplePoisson(lambdaA);
  const goalsB = samplePoisson(lambdaB);

  const events = [];

  const gkA = isBattle
    ? pickMarvelTank(playerA.squad)
    : playerA.squad.find((p) => p.pos === 'KL') || playerA.squad[0] || null;
  const gkB = isBattle
    ? pickMarvelTank(playerB.squad)
    : playerB.squad.find((p) => p.pos === 'KL') || playerB.squad[0] || null;

  for (let i = 0; i < goalsA; i += 1) {
    const scorer = isBattle ? pickMarvelAttacker(playerA.squad) : pickScorer(playerA.squad);
    const defender = isBattle ? pickMarvelDefender(playerB.squad) : gkB;
    const assist =
      Math.random() < 0.72
        ? isBattle
          ? pickMarvelCombo(playerA.squad, scorer.id)
          : pickAssister(playerA.squad, scorer.id)
        : null;
    const hitVerb = MARVEL_HIT_VERBS[Math.floor(Math.random() * MARVEL_HIT_VERBS.length)];
    const damage = isBattle ? 15 + Math.floor(Math.random() * 14) + (assist ? 4 : 0) : 0;
    events.push({
      minute: 4 + Math.floor(Math.random() * 84),
      side: 'A',
      attackingSide: 'A',
      type: 'goal',
      scorer,
      attacker: scorer,
      defender,
      assist,
      keeper: defender,
      damage,
      shotY: Number((0.24 + Math.random() * 0.52).toFixed(2)),
      teamName: playerA.name,
      teamColor: playerA.color,
      text: isBattle
        ? assist
          ? `DARBE! ${scorer.name} → ${defender?.name || 'Rakip'} (-${damage} HP, Kombo: ${assist.name})`
          : `KRİTİK! ${scorer.name}, ${defender?.name || 'rakibe'} ${hitVerb} (-${damage} HP)`
        : assist
          ? `GOL! ${scorer.name} (Asist: ${assist.name})`
          : `GOL! ${scorer.name}`,
    });
  }

  for (let i = 0; i < goalsB; i += 1) {
    const scorer = isBattle ? pickMarvelAttacker(playerB.squad) : pickScorer(playerB.squad);
    const defender = isBattle ? pickMarvelDefender(playerA.squad) : gkA;
    const assist =
      Math.random() < 0.72
        ? isBattle
          ? pickMarvelCombo(playerB.squad, scorer.id)
          : pickAssister(playerB.squad, scorer.id)
        : null;
    const hitVerb = MARVEL_HIT_VERBS[Math.floor(Math.random() * MARVEL_HIT_VERBS.length)];
    const damage = isBattle ? 15 + Math.floor(Math.random() * 14) + (assist ? 4 : 0) : 0;
    events.push({
      minute: 4 + Math.floor(Math.random() * 84),
      side: 'B',
      attackingSide: 'B',
      type: 'goal',
      scorer,
      attacker: scorer,
      defender,
      assist,
      keeper: defender,
      damage,
      shotY: Number((0.24 + Math.random() * 0.52).toFixed(2)),
      teamName: playerB.name,
      teamColor: playerB.color,
      text: isBattle
        ? assist
          ? `DARBE! ${scorer.name} → ${defender?.name || 'Rakip'} (-${damage} HP, Kombo: ${assist.name})`
          : `KRİTİK! ${scorer.name}, ${defender?.name || 'rakibe'} ${hitVerb} (-${damage} HP)`
        : assist
          ? `GOL! ${scorer.name} (Asist: ${assist.name})`
          : `GOL! ${scorer.name}`,
    });
  }

  // Renkli maç / savaş anları (kaleci kurtarışı veya blok / direkten dönen veya sıyrılma)
  if (gkA) {
    const shooterB = isBattle ? pickMarvelAttacker(playerB.squad) : pickScorer(playerB.squad);
    const blockVerb = MARVEL_BLOCK_VERBS[Math.floor(Math.random() * MARVEL_BLOCK_VERBS.length)];
    events.push({
      minute: 18 + Math.floor(Math.random() * 66),
      side: 'A',
      attackingSide: 'B',
      type: 'save',
      shooter: shooterB,
      attacker: shooterB,
      defender: gkA,
      keeper: gkA,
      damage: 0,
      shotY: Number((0.28 + Math.random() * 0.44).toFixed(2)),
      teamName: playerA.name,
      teamColor: playerA.color,
      text: isBattle
        ? `BLOK! ${gkA.name}, ${shooterB.name} saldırısını ${blockVerb}!`
        : `${gkA.name} mutlak golü çıkardı!`,
    });
  }
  if (gkB) {
    const shooterA = isBattle ? pickMarvelAttacker(playerA.squad) : pickScorer(playerA.squad);
    const blockVerb = MARVEL_BLOCK_VERBS[Math.floor(Math.random() * MARVEL_BLOCK_VERBS.length)];
    events.push({
      minute: 18 + Math.floor(Math.random() * 66),
      side: 'B',
      attackingSide: 'A',
      type: 'save',
      shooter: shooterA,
      attacker: shooterA,
      defender: gkB,
      keeper: gkB,
      damage: 0,
      shotY: Number((0.28 + Math.random() * 0.44).toFixed(2)),
      teamName: playerB.name,
      teamColor: playerB.color,
      text: isBattle
        ? `BLOK! ${gkB.name}, ${shooterA.name} saldırısını ${blockVerb}!`
        : `${gkB.name} kritik kurtarış yaptı!`,
    });
  }

  if (goalsA + goalsB <= 1) {
    const postSide = diff >= 0 ? 'A' : 'B';
    const postTeam = postSide === 'A' ? playerA : playerB;
    const oppTeam = postSide === 'A' ? playerB : playerA;
    const shooter = isBattle ? pickMarvelAttacker(postTeam.squad) : pickScorer(postTeam.squad);
    const defender = isBattle ? pickMarvelDefender(oppTeam.squad) : null;
    events.push({
      minute: 28 + Math.floor(Math.random() * 48),
      side: postSide,
      attackingSide: postSide,
      type: 'post',
      shooter,
      attacker: shooter,
      defender,
      damage: 0,
      shotY: Math.random() < 0.5 ? 0.21 : 0.79,
      teamName: postTeam.name,
      teamColor: postTeam.color,
      text: isBattle
        ? `SIYRILDI! ${defender?.name || 'Rakip'}, ${shooter.name} saldırısından son anda kaçtı!`
        : `${shooter.name}'in sert şutu direkten döndü!`,
    });
  }

  events.sort((a, b) => a.minute - b.minute);
  let lastMin = 0;
  let roundCounter = 0;
  for (const ev of events) {
    if (ev.minute < 90) {
      if (ev.minute <= lastMin) {
        ev.minute = Math.min(89, lastMin + 1);
      }
      lastMin = ev.minute;
      roundCounter += 1;
      ev.round = roundCounter;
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
    // Beraberlikte penaltı atışları / Final Düellosu!
    decidedBy = 'penalties';
    const penEdge = 0.5 + Math.max(-0.18, Math.min(0.18, diff * 0.02));
    let penA = 3 + Math.floor(Math.random() * 3);
    let penB = 3 + Math.floor(Math.random() * 3);
    if (penA === penB) {
      if (Math.random() < penEdge) penA += 1;
      else penB += 1;
    }
    penalties = { a: penA, b: penB };
    winnerId = penA > penB ? playerA.id : playerB.id;
    const mvpA = pickMarvelMvp(playerA.squad);
    const mvpB = pickMarvelMvp(playerB.squad);
    const winnerIsA = winnerId === playerA.id;
    events.push({
      minute: 120,
      round: null,
      side: winnerIsA ? 'A' : 'B',
      attackingSide: winnerIsA ? 'A' : 'B',
      type: 'pen',
      attacker: winnerIsA ? mvpA : mvpB,
      defender: winnerIsA ? mvpB : mvpA,
      damage: 25,
      teamName: winnerIsA ? playerA.name : playerB.name,
      teamColor: winnerIsA ? playerA.color : playerB.color,
      text: isBattle
        ? `FİNAL DÜELLOSU! ${(winnerIsA ? mvpA : mvpB).name} son darbeyle zaferi getirdi (${penA}-${penB})`
        : `Penaltılar: ${penA} - ${penB}`,
    });
  }

  // Maç / Arena istatistikleri
  const possessionA = Math.max(36, Math.min(64, Math.round(50 + diff * 1.4 + (Math.random() * 6 - 3))));
  const shotsA = Math.max(goalsA + 2, Math.round(goalsA * 2.4 + 4 + Math.max(0, diff * 0.4) + Math.random() * 4));
  const shotsB = Math.max(goalsB + 2, Math.round(goalsB * 2.4 + 4 + Math.max(0, -diff * 0.4) + Math.random() * 4));

  return {
    matchType: pack?.matchType || 'football',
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
  const matchType = pack?.matchType || 'football';
  if (players.length === 2) {
    const match = simulateMatch(players[0], players[1], pack, false);
    const standings = [
      { player: players[0], stats: match.statsA, played: 1, won: match.winnerId === players[0].id ? 1 : 0, drawn: 0, lost: match.winnerId === players[1].id ? 1 : 0, gf: match.goalsA, ga: match.goalsB, pts: match.winnerId === players[0].id ? 3 : 0 },
      { player: players[1], stats: match.statsB, played: 1, won: match.winnerId === players[1].id ? 1 : 0, drawn: 0, lost: match.winnerId === players[0].id ? 1 : 0, gf: match.goalsB, ga: match.goalsA, pts: match.winnerId === players[1].id ? 3 : 0 },
    ].sort((a, b) => b.pts - a.pts);

    return {
      matchType,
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
    matchType,
    isTournament: true,
    featuredMatch,
    matches,
    standings,
    champion: standings[0].player,
  };
}
