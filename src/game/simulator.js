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

function pickWeightedPlayer(squad) {
  if (!squad.length) return { name: 'Oyuncu', pos: 'OK', rating: 85 };
  const weights = squad.map((p) => 0.8 + Math.max(0, (p.rating - 70) / 25));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < squad.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return squad[i];
  }
  return squad[0];
}

function simulateSportSeriesMatch(playerA, playerB, pack, allowDraw = false) {
  const matchType = pack.matchType; // 'basketball' | 'esports'
  const isBasket = matchType === 'basketball';
  const statsA = computeSquadStats(playerA.squad, pack);
  const statsB = computeSquadStats(playerB.squad, pack);
  const diff = statsA.overallPower - statsB.overallPower;

  let goalsA;
  let goalsB;
  if (isBasket) {
    const base = 92 + Math.floor(Math.random() * 14);
    const swing = Math.round(diff * 1.15 + (Math.random() * 14 - 7));
    goalsA = Math.max(76, Math.min(126, base + Math.round(swing / 2)));
    goalsB = Math.max(76, Math.min(126, base - Math.round(swing / 2)));
    if (goalsA === goalsB && !allowDraw) {
      if (Math.random() < 0.5 + Math.max(-0.2, Math.min(0.2, diff * 0.02))) goalsA += 3;
      else goalsB += 3;
    }
  } else {
    const winProbA = Math.max(0.2, Math.min(0.8, 0.5 + diff * 0.032));
    const aWins = Math.random() < winProbA;
    const loserRounds = 5 + Math.floor(Math.random() * 7); // 5..11
    goalsA = aWins ? 13 : loserRounds;
    goalsB = aWins ? loserRounds : 13;
  }

  const basketVerbs = [
    'köşeden kritik üçlük gönderdi',
    'pota altında smacı bastı',
    'step-back şutuyla fileleri buldu',
    'hızlı hücumu turnikeyle bitirdi',
  ];
  const esportsVerbs = [
    '1v3 clutch ile raundu çevirdi',
    'AWP ile çift açılış vuruşu yaptı',
    'site savunmasında 4K attı',
    'kusursuz takım oyunuyla raundu aldı',
  ];

  const highlightCount = 10;
  const events = [];
  let curA = 0;
  let curB = 0;

  for (let i = 0; i < highlightCount; i += 1) {
    const isLast = i === highlightCount - 1;
    const minute = Math.round(7 + (i * 80) / (highlightCount - 1));
    const remA = goalsA - curA;
    const remB = goalsB - curB;
    let side = 'A';
    if (remA <= 0) side = 'B';
    else if (remB <= 0) side = 'A';
    else side = Math.random() < remA / (remA + remB) ? 'A' : 'B';

    const team = side === 'A' ? playerA : playerB;
    const opp = side === 'A' ? playerB : playerA;
    const scorer = pickWeightedPlayer(team.squad);
    const defender = pickWeightedPlayer(opp.squad);
    const remainingSteps = highlightCount - i;

    if (isLast) {
      curA = goalsA;
      curB = goalsB;
    } else if (side === 'A') {
      const step = isBasket
        ? Math.max(2, Math.min(remA, Math.round(remA / Math.max(1, remainingSteps * 0.55))))
        : Math.max(1, Math.min(remA, Math.ceil(remA / Math.max(1, remainingSteps * 0.6))));
      curA = Math.min(goalsA, curA + step);
      if (remB > 0 && Math.random() < 0.65) {
        const oppStep = isBasket ? Math.min(remB, Math.max(2, Math.round(remB / remainingSteps))) : Math.min(remB, 1);
        curB = Math.min(goalsB, curB + oppStep);
      }
    } else {
      const step = isBasket
        ? Math.max(2, Math.min(remB, Math.round(remB / Math.max(1, remainingSteps * 0.55))))
        : Math.max(1, Math.min(remB, Math.ceil(remB / Math.max(1, remainingSteps * 0.6))));
      curB = Math.min(goalsB, curB + step);
      if (remA > 0 && Math.random() < 0.65) {
        const oppStep = isBasket ? Math.min(remA, Math.max(2, Math.round(remA / remainingSteps))) : Math.min(remA, 1);
        curA = Math.min(goalsA, curA + oppStep);
      }
    }

    const verbList = isBasket ? basketVerbs : esportsVerbs;
    const verb = verbList[Math.floor(Math.random() * verbList.length)];
    events.push({
      minute,
      round: i + 1,
      side,
      attackingSide: side,
      type: 'goal',
      scorer,
      attacker: scorer,
      defender,
      assist: null,
      scoreA: curA,
      scoreB: curB,
      shotY: Number((0.28 + Math.random() * 0.44).toFixed(2)),
      teamName: team.name,
      teamColor: team.color,
      text: `${scorer.name} ${verb}! (${curA}-${curB})`,
    });
  }

  const winnerId = goalsA > goalsB ? playerA.id : goalsB > goalsA ? playerB.id : null;
  const winnerPlayer = winnerId === playerB.id ? playerB : playerA;
  const mvp = pickMarvelMvp(winnerPlayer.squad);
  const possessionA = Math.max(38, Math.min(62, Math.round(50 + diff * 1.2 + (Math.random() * 6 - 3))));

  return {
    matchType,
    playerA,
    playerB,
    statsA,
    statsB,
    goalsA,
    goalsB,
    possessionA,
    possessionB: 100 - possessionA,
    shotsA: isBasket ? Math.round(goalsA * 0.82) : goalsA + 6,
    shotsB: isBasket ? Math.round(goalsB * 0.82) : goalsB + 6,
    events,
    winnerId,
    decidedBy: 'normal',
    penalties: null,
    mvp,
  };
}

export function simulateMatch(playerA, playerB, pack, allowDraw = false) {
  if (pack?.matchType === 'basketball' || pack?.matchType === 'esports') {
    return simulateSportSeriesMatch(playerA, playerB, pack, allowDraw);
  }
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
        ? `BLOK! ${gkA.name}, ${shooterB.name} hamlesine karşı ${blockVerb}!`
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
        ? `BLOK! ${gkB.name}, ${shooterA.name} hamlesine karşı ${blockVerb}!`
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
  let runA = 0;
  let runB = 0;
  const regularEvents = events.filter((ev) => ev.minute < 90);
  regularEvents.forEach((ev, idx) => {
    const minSlot = Math.max(lastMin + 1, Math.min(88 - (regularEvents.length - 1 - idx), ev.minute));
    ev.minute = Math.max(2, Math.min(88, minSlot));
    lastMin = ev.minute;
    roundCounter += 1;
    ev.round = roundCounter;
    if (ev.type === 'goal') {
      if (ev.side === 'A') runA += 1;
      else runB += 1;
    }
    ev.scoreA = runA;
    ev.scoreB = runB;
  });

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
  const mvpTeam = winnerId === playerB.id ? playerB : winnerId === playerA.id ? playerA : (diff >= 0 ? playerA : playerB);
  const mvpSide = mvpTeam.id === playerA.id ? 'A' : 'B';
  const goalCounts = new Map();
  for (const ev of events) {
    if (ev.type === 'goal' && ev.side === mvpSide && ev.scorer?.id) {
      goalCounts.set(ev.scorer.id, (goalCounts.get(ev.scorer.id) || 0) + 1);
    }
  }
  const mvp =
    [...mvpTeam.squad].sort((a, b) => {
      const gDiff = (goalCounts.get(b.id) || 0) - (goalCounts.get(a.id) || 0);
      if (gDiff !== 0) return gDiff;
      return (b.rating || 0) - (a.rating || 0);
    })[0] || pickMarvelMvp(mvpTeam.squad);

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
    mvp,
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
