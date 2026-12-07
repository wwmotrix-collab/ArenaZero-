const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();


function publicPlayerEntry(entry) {
  const team = ['team1', 'team2', 'reserve'].includes(entry?.team) ? entry.team : 'reserve';
  return { id: String(entry?.id || ''), name: String(entry?.name || 'Jogador').trim().slice(0, 40), role: entry?.role === 'capitao' ? 'capitao' : 'player', team, joinedAt: String(entry?.joinedAt || ''), result: ['win', 'loss', 'draw'].includes(entry?.result) ? entry.result : null, bestPlayer: entry?.bestPlayer === true };
}
function publicSport(sport = {}) {
  return { id: String(sport.id || ''), name: String(sport.name || 'Esporte').slice(0, 60), playersPerTeam: Math.max(1, Number(sport.playersPerTeam || 1)), teams: 2, reservePercent: Math.max(0, Math.min(100, Number(sport.reservePercent || 0))), theme: String(sport.theme || '').slice(0, 24), emoji: String(sport.emoji || '').slice(0, 8) };
}
function publicCourt(court = {}) { return { id: String(court.id || ''), name: String(court.name || 'Quadra').slice(0, 60) }; }

function expectedScore(own, opponent) {
  return 1 / (1 + Math.pow(10, (opponent - own) / 400));
}

function safeCount(value) {
  return Math.max(0, Number(value) || 0);
}

exports.submitMatchResult = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const matchId = String(request.data?.matchId || '').trim();
  const team1Score = Number(request.data?.team1Score);
  const team2Score = Number(request.data?.team2Score);
  const bestPlayerId = request.data?.bestPlayerId ? String(request.data.bestPlayerId) : null;

  if (!matchId || !Number.isSafeInteger(team1Score) || !Number.isSafeInteger(team2Score) ||
      team1Score < 0 || team2Score < 0 || team1Score > 99 || team2Score > 99) {
    throw new HttpsError('invalid-argument', 'Informe uma partida e um placar válido entre 0 e 99.');
  }

  const matchRef = db.collection('matches').doc(matchId);
  const processedRef = db.collection('processedMatchResults').doc(matchId);

  const response = await db.runTransaction(async (transaction) => {
    const [matchSnap, processedSnap] = await Promise.all([
      transaction.get(matchRef),
      transaction.get(processedRef),
    ]);
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Partida não encontrada.');
    const match = matchSnap.data();
    if (processedSnap.exists || match.status === 'finalizada') {
      throw new HttpsError('already-exists', 'Esta partida já teve o resultado processado.');
    }
    if (!['em_andamento', 'formada'].includes(match.status)) {
      throw new HttpsError('failed-precondition', 'Somente partidas em andamento ou formadas podem receber resultado.');
    }

    const publicRef = db.collection('publicMatches').doc(String(match.token || ''));
    const publicSnap = await transaction.get(publicRef);
    const arenaId = String(match.arenaId || '');
    if (!arenaId) throw new HttpsError('failed-precondition', 'Partida sem arena vinculada.');
    const arenaRef = db.collection('arenas').doc(arenaId);
    const arenaSnap = await transaction.get(arenaRef);
    if (!arenaSnap.exists || arenaSnap.data().ownerUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Somente a arena responsável pode registrar o resultado.');
    }
    if (arenaSnap.data().status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa e não pode registrar resultados.');

    const active = (Array.isArray(match.players) ? match.players : [])
      .filter((p) => p && (p.team === 'team1' || p.team === 'team2'));
    const team1 = active.filter((p) => p.team === 'team1');
    const team2 = active.filter((p) => p.team === 'team2');
    const required = Math.max(1, Number(match.sport?.playersPerTeam || 0) * Number(match.sport?.teams || 2));
    if (active.length < required || !team1.length || !team2.length) {
      throw new HttpsError('failed-precondition', 'A partida não atingiu o mínimo de jogadores titulares.');
    }
    const playerIds = active.map((p) => String(p.playerId || '')).filter(Boolean);
    if (playerIds.length !== active.length || new Set(playerIds).size !== playerIds.length) {
      throw new HttpsError('failed-precondition', 'A escalação contém jogadores inválidos ou duplicados.');
    }
    if (bestPlayerId && !playerIds.includes(bestPlayerId)) {
      throw new HttpsError('invalid-argument', 'O destaque precisa estar entre os jogadores titulares.');
    }

    const playerRefs = playerIds.map((id) => db.collection('players').doc(id));
    const playerSnaps = await Promise.all(playerRefs.map((ref) => transaction.get(ref)));
    const playerData = new Map(playerSnaps.map((snap, index) => [
      playerIds[index],
      snap.exists ? snap.data() : null,
    ]));
    if (playerSnaps.some((snap) => !snap.exists)) {
      throw new HttpsError('failed-precondition', 'Um ou mais jogadores da escalação não existem.');
    }

    const mmrFor = (entry) => safeCount(playerData.get(entry.playerId).statsBySport?.[match.sportId]?.mmr) || 1000;
    const globalMmrFor = (entry) => safeCount(playerData.get(entry.playerId).mmr) || 1000;
    const average = (team, getter) => team.reduce((sum, p) => sum + getter(p), 0) / team.length;
    const avg1 = average(team1, mmrFor);
    const avg2 = average(team2, mmrFor);
    const globalAvg1 = average(team1, globalMmrFor);
    const globalAvg2 = average(team2, globalMmrFor);
    const winner = team1Score === team2Score ? 'draw' : team1Score > team2Score ? 'team1' : 'team2';
    const actualFor = (team) => winner === 'draw' ? 0.5 : winner === team ? 1 : 0;
    const resultPlayers = [];

    for (const entry of active) {
      const old = playerData.get(entry.playerId);
      const sportId = String(match.sportId || 'unknown');
      const sportStats = old.statsBySport?.[sportId] || {};
      const won = winner !== 'draw' && winner === entry.team;
      const draw = winner === 'draw';
      const isBest = bestPlayerId === entry.playerId;
      const xpEarned = 10 + (draw ? 15 : won ? 30 : 5) +
        (entry.role === 'capitao' ? 5 : 0) + (isBest ? 20 : 0);
      const ownAverage = entry.team === 'team1' ? avg1 : avg2;
      const opponentAverage = entry.team === 'team1' ? avg2 : avg1;
      const actual = actualFor(entry.team);
      const mmrDelta = Math.round(32 * (actual - expectedScore(ownAverage, opponentAverage)));
      const oldSportMmr = safeCount(sportStats.mmr) || 1000;
      const oldGlobalMmr = safeCount(old.mmr) || 1000;
      const globalOwnAverage = entry.team === 'team1' ? globalAvg1 : globalAvg2;
      const globalOpponentAverage = entry.team === 'team1' ? globalAvg2 : globalAvg1;
      const globalMmrDelta = Math.round(32 * (actual - expectedScore(globalOwnAverage, globalOpponentAverage)));
      const wins = safeCount(sportStats.wins) + (won ? 1 : 0);
      const draws = safeCount(sportStats.draws) + (draw ? 1 : 0);
      const losses = safeCount(sportStats.losses) + (!won && !draw ? 1 : 0);
      const patch = {
        xp: safeCount(old.xp) + xpEarned,
        mmr: Math.max(100, oldGlobalMmr + globalMmrDelta),
        matches: safeCount(old.matches) + 1,
        wins: safeCount(old.wins) + (won ? 1 : 0),
        draws: safeCount(old.draws) + (draw ? 1 : 0),
        losses: safeCount(old.losses) + (!won && !draw ? 1 : 0),
        bestPlayerCount: safeCount(old.bestPlayerCount) + (isBest ? 1 : 0),
        updatedAt: FieldValue.serverTimestamp(),
        statsBySport: {
          ...(old.statsBySport || {}),
          [sportId]: {
            ...sportStats,
            xp: safeCount(sportStats.xp) + xpEarned,
            mmr: Math.max(100, oldSportMmr + mmrDelta),
            matches: safeCount(sportStats.matches) + 1,
            wins, draws, losses,
            bestPlayerCount: safeCount(sportStats.bestPlayerCount) + (isBest ? 1 : 0),
          },
        },
      };
      transaction.update(playerRefs[playerIds.indexOf(entry.playerId)], patch);
      resultPlayers.push({
        ...entry,
        xpEarned,
        mmrDelta,
        globalMmrDelta,
        result: draw ? 'draw' : won ? 'win' : 'loss',
        bestPlayer: isBest,
      });
    }

    const result = {
      team1Score,
      team2Score,
      winner,
      bestPlayerId,
      xpRulesVersion: 'arena-zero-server-1.0.0',
      mmrRulesVersion: 'elo-sport-1.0.0',
      xpApplied: true,
      submittedAt: new Date().toISOString(),
      submittedBy: request.auth.uid,
    };
    transaction.update(matchRef, {
      players: resultPlayers,
      result,
      status: 'finalizada',
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (publicSnap.exists) transaction.set(publicRef, {
      projectionVersion: 2, matchId, token: String(match.token || ''),
      arena: { id: arenaId, name: String(match.arena?.name || arenaSnap.data().name || 'Arena').slice(0, 80) },
      sportId: String(match.sportId || ''), sport: publicSport(match.sport || {}),
      courtId: String(match.courtId || ''), court: publicCourt(match.court || {}),
      date: String(match.date || ''), time: String(match.time || ''),
      captainName: String(match.captainName || '').slice(0, 40),
      required: Math.max(1, Number(match.required || 1)),
      players: resultPlayers.map(publicPlayerEntry),
      result: { team1Score, team2Score, winner, bestPlayerName: resultPlayers.find((p) => p.playerId === bestPlayerId)?.name || null, submittedAt: result.submittedAt },
      status: 'finalizada', createdAt: match.createdAt || FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: false });
    transaction.create(processedRef, {
      matchId,
      arenaId,
      sportId: match.sportId || null,
      result,
      playerIds,
      processedAt: FieldValue.serverTimestamp(),
    });
    return { matchId, winner, team1Score, team2Score, playersUpdated: resultPlayers.length };
  });

  return response;
});
