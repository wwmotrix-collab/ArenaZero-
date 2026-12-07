const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldPath, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function requirePlatformAdmin(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  if (request.auth.token.platform_admin !== true) throw new HttpsError('permission-denied', 'Somente o administrador global pode sanitizar convites.');
}
function safePlayer(entry) {
  return {
    id: String(entry?.id || ''),
    name: String(entry?.name || 'Jogador').trim().slice(0, 40),
    role: entry?.role === 'capitao' ? 'capitao' : 'player',
    team: ['team1', 'team2', 'reserve'].includes(entry?.team) ? entry.team : 'reserve',
    joinedAt: String(entry?.joinedAt || ''),
    result: ['win', 'loss', 'draw'].includes(entry?.result) ? entry.result : null,
    bestPlayer: entry?.bestPlayer === true,
  };
}
function safeSport(sport = {}) {
  return {
    id: String(sport.id || ''),
    name: String(sport.name || 'Esporte').slice(0, 60),
    playersPerTeam: Math.max(1, Number(sport.playersPerTeam || 1)),
    teams: 2,
    reservePercent: Math.max(0, Math.min(100, Number(sport.reservePercent || 0))),
    theme: String(sport.theme || '').slice(0, 24),
    emoji: String(sport.emoji || '').slice(0, 8),
  };
}
function safeCourt(court = {}) {
  return { id: String(court.id || ''), name: String(court.name || 'Quadra').slice(0, 60) };
}
function projection(match, id) {
  return {
    projectionVersion: 2,
    matchId: id,
    token: String(match.token || ''),
    arena: { id: String(match.arenaId || ''), name: String(match.arena?.name || 'Arena').slice(0, 80) },
    sportId: String(match.sportId || ''),
    sport: safeSport(match.sport || {}),
    courtId: String(match.courtId || ''),
    court: safeCourt(match.court || {}),
    date: String(match.date || ''),
    time: String(match.time || ''),
    captainName: String(match.captainName || '').slice(0, 40),
    required: Math.max(1, Number(match.required || 1)),
    players: (Array.isArray(match.players) ? match.players : []).map(safePlayer),
    result: match.result ? {
      team1Score: Number(match.result.team1Score || 0),
      team2Score: Number(match.result.team2Score || 0),
      winner: ['team1', 'team2', 'draw'].includes(match.result.winner) ? match.result.winner : 'draw',
      bestPlayerName: String(match.result.bestPlayerName || ''),
      submittedAt: String(match.result.submittedAt || ''),
    } : null,
    status: String(match.status || 'aberta'),
    createdAt: match.createdAt || null,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

exports.sanitizePublicMatchProjections = onCall({ region: 'southamerica-east1' }, async (request) => {
  requirePlatformAdmin(request);
  const pageSize = Math.min(100, Math.max(1, Number(request.data?.pageSize) || 50));
  const cursorId = String(request.data?.cursorId || '').trim();
  let query = db.collection('publicMatches').orderBy(FieldPath.documentId()).limit(pageSize);
  if (cursorId) {
    const cursor = await db.collection('publicMatches').doc(cursorId).get();
    if (cursor.exists) query = query.startAfter(cursor);
  }
  const snapshot = await query.get();
  const batch = db.batch();
  let sanitized = 0;
  let deleted = 0;
  for (const publicDoc of snapshot.docs) {
    const matchId = String(publicDoc.data().matchId || '');
    if (!matchId) {
      batch.delete(publicDoc.ref);
      deleted += 1;
      continue;
    }
    const matchSnap = await db.collection('matches').doc(matchId).get();
    if (!matchSnap.exists) {
      batch.delete(publicDoc.ref);
      deleted += 1;
      continue;
    }
    batch.set(publicDoc.ref, projection(matchSnap.data(), matchId), { merge: false });
    sanitized += 1;
  }
  if (snapshot.size) await batch.commit();
  return {
    scanned: snapshot.size,
    sanitized,
    deleted,
    nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null,
    complete: snapshot.size < pageSize,
  };
});
