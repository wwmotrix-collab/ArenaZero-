const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function normalizeBrazilPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  return digits;
}
function phoneKey(phone) {
  return crypto.createHash('sha256').update(phone).digest('hex');
}

function publicPlayerEntry(entry) {
  const team = ['team1', 'team2', 'reserve'].includes(entry?.team) ? entry.team : 'reserve';
  return {
    id: String(entry?.id || ''),
    name: String(entry?.name || 'Jogador').trim().slice(0, 40),
    role: entry?.role === 'capitao' ? 'capitao' : 'player',
    team,
    joinedAt: String(entry?.joinedAt || ''),
    result: ['win', 'loss', 'draw'].includes(entry?.result) ? entry.result : null,
    bestPlayer: entry?.bestPlayer === true,
  };
}
function publicSport(sport = {}) {
  return {
    id: String(sport.id || ''),
    name: String(sport.name || 'Esporte').slice(0, 60),
    playersPerTeam: Math.max(1, Number(sport.playersPerTeam || 1)),
    teams: Math.max(2, Math.min(2, Number(sport.teams || 2))),
    reservePercent: Math.max(0, Math.min(100, Number(sport.reservePercent || 0))),
    theme: String(sport.theme || '').slice(0, 24),
    emoji: String(sport.emoji || '').slice(0, 8),
  };
}
function publicCourt(court = {}) {
  return { id: String(court.id || ''), name: String(court.name || 'Quadra').slice(0, 60) };
}


function publicPlayerEntry(entry) {
  const team = ['team1', 'team2', 'reserve'].includes(entry?.team) ? entry.team : 'reserve';
  return { id: String(entry?.id || ''), name: String(entry?.name || 'Jogador').trim().slice(0, 40), role: entry?.role === 'capitao' ? 'capitao' : 'player', team, joinedAt: String(entry?.joinedAt || ''), result: ['win', 'loss', 'draw'].includes(entry?.result) ? entry.result : null, bestPlayer: entry?.bestPlayer === true };
}
function publicSport(sport = {}) {
  return { id: String(sport.id || ''), name: String(sport.name || 'Esporte').slice(0, 60), playersPerTeam: Math.max(1, Number(sport.playersPerTeam || 1)), teams: 2, reservePercent: Math.max(0, Math.min(100, Number(sport.reservePercent || 0))), theme: String(sport.theme || '').slice(0, 24), emoji: String(sport.emoji || '').slice(0, 8) };
}
function publicCourt(court = {}) { return { id: String(court.id || ''), name: String(court.name || 'Quadra').slice(0, 60) }; }
function publicProjection(match, players = match.players || []) {
  return {
    projectionVersion: 2, matchId: String(match.id || match.matchId || ''), token: String(match.token || ''),
    arena: { id: String(match.arenaId || match.arena?.id || ''), name: String(match.arena?.name || 'Arena').slice(0, 80) },
    sportId: String(match.sportId || ''), sport: publicSport(match.sport || {}),
    courtId: String(match.courtId || ''), court: publicCourt(match.court || {}),
    date: String(match.date || ''), time: String(match.time || ''),
    captainName: String(match.captainName || '').slice(0, 40),
    required: Math.max(1, Number(match.required || 1)),
    players: players.map(publicPlayerEntry),
    result: match.result ? {
      team1Score: Number(match.result.team1Score || 0),
      team2Score: Number(match.result.team2Score || 0),
      winner: ['team1', 'team2', 'draw'].includes(match.result.winner) ? match.result.winner : 'draw',
      bestPlayerName: String(match.result.bestPlayerName || ''),
      submittedAt: String(match.result.submittedAt || ''),
    } : null,
    status: String(match.status || 'aberta'),
    createdAt: match.createdAt || null,
    updatedAt: match.updatedAt || null,
  };
}

function countTeam(players, team) {
  return players.filter((p) => p && p.team === team).length;
}
function joinClaimId(matchId, playerId) {
  return crypto.createHash('sha256').update(matchId + ':' + playerId).digest('hex');
}

exports.joinMatchAsPlayer = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Confirme seu telefone para entrar na partida.');
  const phone = normalizeBrazilPhone(request.auth.token.phone_number);
  const displayName = String(request.data?.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const matchId = String(request.data?.matchId || '').trim();
  const inviteToken = String(request.data?.token || '').trim().toUpperCase();
  const preferredTeam = ['auto', 'team1', 'team2'].includes(request.data?.preferredTeam) ? request.data.preferredTeam : 'auto';
  if (phone.length < 10 || phone.length > 11) throw new HttpsError('failed-precondition', 'Telefone verificado inválido.');
  if (displayName.length < 2 || !matchId || !/^[A-Z0-9]{10,20}$/.test(inviteToken)) throw new HttpsError('invalid-argument', 'Informe nome e convite válidos.');

  const matchRef = db.collection('matches').doc(matchId);
  const indexRef = db.collection('playerPhoneIndex').doc(phoneKey(phone));
  const newPlayerRef = db.collection('players').doc();

  return db.runTransaction(async (tx) => {
    const [matchSnap, indexSnap] = await Promise.all([tx.get(matchRef), tx.get(indexRef)]);
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Partida não encontrada.');
    const match = matchSnap.data();
    if (String(match.token || '').toUpperCase() !== inviteToken) throw new HttpsError('permission-denied', 'O convite não corresponde a esta partida.');
    const publicRef = db.collection('publicMatches').doc(inviteToken);
    const publicSnap = await tx.get(publicRef);
    if (!publicSnap.exists || publicSnap.data().matchId !== matchId || publicSnap.data().projectionVersion !== 2) {
      throw new HttpsError('failed-precondition', 'Este convite precisa ser atualizado pela arena antes de aceitar jogadores.');
    }
    if (match.status === 'finalizada' || match.status === 'cancelada') throw new HttpsError('failed-precondition', 'Esta partida não aceita novas entradas.');
    const players = Array.isArray(match.players) ? match.players.slice() : [];
    const capacity = Math.max(1, Number(match.required || 0));
    if (players.length >= capacity) throw new HttpsError('resource-exhausted', 'O lobby está completo.');

    let playerRef = newPlayerRef;
    let player = null;
    let playerSnap = null;
    if (indexSnap.exists) {
      const playerId = String(indexSnap.data().playerId || '');
      if (!playerId) throw new HttpsError('failed-precondition', 'Índice de jogador inconsistente.');
      playerRef = db.collection('players').doc(playerId);
      playerSnap = await tx.get(playerRef);
      if (!playerSnap.exists) throw new HttpsError('failed-precondition', 'Perfil de jogador não encontrado.');
      player = playerSnap.data();
    } else {
      const legacyPlayers = await tx.get(db.collection('players').where('phone', '==', phone).limit(1));
      if (!legacyPlayers.empty) {
        playerSnap = legacyPlayers.docs[0];
        playerRef = playerSnap.ref;
        player = playerSnap.data();
      }
    }

    const sport = match.sport || {};
    const playersPerTeam = Math.max(1, Number(sport.playersPerTeam || Math.ceil(capacity / 2)));
    const team1Count = countTeam(players, 'team1');
    const team2Count = countTeam(players, 'team2');
    const team1Open = team1Count < playersPerTeam;
    const team2Open = team2Count < playersPerTeam;
    let team = 'reserve';
    if (preferredTeam === 'team1' && team1Open) team = 'team1';
    else if (preferredTeam === 'team2' && team2Open) team = 'team2';
    else if (preferredTeam === 'auto' && team1Open && team2Open) team = team1Count <= team2Count ? 'team1' : 'team2';
    else if (team1Open) team = 'team1';
    else if (team2Open) team = 'team2';

    const playerId = playerRef.id;
    const joinClaimRef = db.collection('matchJoinClaims').doc(joinClaimId(matchId, playerId));
    const joinClaimSnap = await tx.get(joinClaimRef);
    if (joinClaimSnap.exists || players.some((p) => p && p.playerId === playerId)) {
      throw new HttpsError('already-exists', 'Este jogador já confirmou presença.');
    }
    const name = player?.name || displayName;
    const xp = Math.max(0, Number(player?.xp || 0));
    const mmr = Math.max(100, Number(player?.mmr || 1000));
    const entry = {
      id: crypto.randomBytes(8).toString('hex').toUpperCase(),
      playerId,
      name,
      role: 'player',
      team,
      xp,
      mmr,
      joinedAt: new Date().toISOString(),
      xpEarned: 0,
      mmrDelta: 0,
    };
    players.push(entry);
    const requiredStarters = Math.max(1, playersPerTeam * Math.max(2, Number(sport.teams || 2)));
    const nextStatus = players.filter((p) => p.team === 'team1' || p.team === 'team2').length >= requiredStarters ? 'em_andamento' : 'aberta';

    if (!player) {
      tx.create(playerRef, {
        name: displayName,
        phone,
        xp: 0,
        mmr: 1000,
        matches: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        statsBySport: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(indexRef, { playerId, createdAt: FieldValue.serverTimestamp() });
    } else {
      if (!indexSnap.exists) tx.create(indexRef, { playerId, migratedFromLegacy: true, createdAt: FieldValue.serverTimestamp() });
      tx.update(playerRef, { lastSeenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    tx.create(joinClaimRef, { matchId, playerId, joinedAt: FieldValue.serverTimestamp() });
    tx.update(matchRef, { players, status: nextStatus, updatedAt: FieldValue.serverTimestamp() });
    if (publicSnap.exists) tx.set(publicRef, publicProjection({ ...match, id: matchId, status: nextStatus, updatedAt: FieldValue.serverTimestamp() }, players), { merge: false });
    return { entry, playerId, team, playerCount: players.length, status: nextStatus };
  });
});
