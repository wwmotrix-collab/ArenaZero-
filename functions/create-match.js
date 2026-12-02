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

function token() {
  return crypto.randomBytes(6).toString('hex').toUpperCase() + Date.now().toString(36).slice(-4).toUpperCase();
}

exports.createArenaMatch = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const sportId = String(request.data?.sportId || '').trim();
  const courtId = String(request.data?.courtId || '').trim();
  const date = String(request.data?.date || '');
  const time = String(request.data?.time || '');
  const captainName = String(request.data?.captainName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const captainPhone = normalizeBrazilPhone(request.data?.captainPhone);
  if (!sportId || !courtId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      captainName.length < 2 || captainPhone.length < 10 || captainPhone.length > 11) {
    throw new HttpsError('invalid-argument', 'Confira esporte, quadra, data, horário e contato do capitão.');
  }

  const arenas = await db.collection('arenas').where('ownerUid', '==', request.auth.uid).limit(2).get();
  if (arenas.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada à conta.');
  if (arenas.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena.');
  const arenaRef = arenas.docs[0].ref;
  const arena = arenas.docs[0].data();
  if (arena.status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa e não pode criar partidas.');
  const sport = (Array.isArray(arena.sports) ? arena.sports : []).find((item) => item.id === sportId);
  const court = (Array.isArray(arena.courts) ? arena.courts : []).find((item) => item.id === courtId);
  if (!sport || !court) throw new HttpsError('failed-precondition', 'Esporte ou quadra não pertence à arena.');
  const starters = Math.max(2, Number(sport.playersPerTeam || 0) * Number(sport.teams || 2));
  const required = starters + Math.ceil(starters * Math.max(0, Number(sport.reservePercent || 0)) / 100);
  if (starters < 2 || required > 100) throw new HttpsError('failed-precondition', 'Configuração de vagas inválida.');

  const playerIndexRef = db.collection('playerPhoneIndex').doc(phoneKey(captainPhone));
  const newPlayerRef = db.collection('players').doc();
  const matchRef = db.collection('matches').doc();
  const privateRef = db.collection('matchPrivate').doc(matchRef.id);
  const matchToken = token();
  const publicRef = db.collection('publicMatches').doc(matchToken);

  const match = await db.runTransaction(async (tx) => {
    const indexSnap = await tx.get(playerIndexRef);
    let playerRef = newPlayerRef;
    let player = null;
    if (indexSnap.exists) {
      playerRef = db.collection('players').doc(String(indexSnap.data().playerId || ''));
      const playerSnap = await tx.get(playerRef);
      if (!playerSnap.exists) throw new HttpsError('failed-precondition', 'Perfil do capitão não encontrado.');
      player = playerSnap.data();
    } else {
      const legacyPlayers = await tx.get(db.collection('players').where('phone', '==', captainPhone).limit(1));
      if (!legacyPlayers.empty) {
        playerRef = legacyPlayers.docs[0].ref;
        player = legacyPlayers.docs[0].data();
      }
    }
    const playerId = playerRef.id;
    const captain = {
      id: crypto.randomBytes(8).toString('hex').toUpperCase(),
      playerId,
      name: player?.name || captainName,
      role: 'capitao',
      team: 'team1',
      xp: Math.max(0, Number(player?.xp || 0)),
      mmr: Math.max(100, Number(player?.mmr || 1000)),
      joinedAt: new Date().toISOString(),
      xpEarned: 0,
      mmrDelta: 0,
    };
    const publicArena = { id: arenaRef.id, name: String(arena.name || 'Arena').slice(0, 80) };
    const publicSportData = publicSport(sport);
    const publicCourtData = publicCourt(court);
    const newMatch = {
      token: matchToken,
      arenaId: arenaRef.id,
      arena: publicArena,
      sportId,
      sport,
      courtId,
      court,
      date,
      time,
      captainName,
      required,
      status: 'aberta',
      players: [captain],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!player) {
      tx.create(playerRef, {
        name: captainName,
        phone: captainPhone,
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
      tx.create(playerIndexRef, { playerId, createdAt: FieldValue.serverTimestamp() });
    } else {
      if (!indexSnap.exists) tx.create(playerIndexRef, { playerId, migratedFromLegacy: true, createdAt: FieldValue.serverTimestamp() });
      tx.update(playerRef, { lastSeenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    tx.create(matchRef, newMatch);
    tx.create(publicRef, {
      projectionVersion: 2,
      matchId: matchRef.id,
      token: matchToken,
      arena: publicArena,
      sportId,
      sport: publicSportData,
      courtId,
      court: publicCourtData,
      date,
      time,
      captainName,
      required,
      status: 'aberta',
      players: [publicPlayerEntry(captain)],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(privateRef, {
      matchId: matchRef.id,
      captainPhone,
      arenaPhone: normalizeBrazilPhone(arena.phone),
      createdAt: FieldValue.serverTimestamp(),
    });
    return { id: matchRef.id, ...newMatch, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  });
  return { match, captainPhone };
});
