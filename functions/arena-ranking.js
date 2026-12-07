const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

async function ownedArenaFor(uid) {
  const arenas = await db.collection('arenas').where('ownerUid', '==', uid).limit(2).get();
  if (arenas.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada à conta.');
  if (arenas.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena.');
  if (arenas.docs[0].data().status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa pela administração da plataforma.');
  return arenas.docs[0];
}

exports.getOwnedMatch = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const matchId = String(request.data?.matchId || '').trim();
  if (!matchId) throw new HttpsError('invalid-argument', 'Partida inválida.');
  const arena = await ownedArenaFor(request.auth.uid);
  const matchSnap = await db.collection('matches').doc(matchId).get();
  if (!matchSnap.exists || matchSnap.data().arenaId !== arena.id) {
    throw new HttpsError('permission-denied', 'Esta partida não pertence à sua arena.');
  }
  return { match: { id: matchSnap.id, ...matchSnap.data() } };
});

exports.getArenaPlayerRanking = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  await ownedArenaFor(request.auth.uid);
  const sportId = String(request.data?.sportId || 'all');
  const playersSnap = await db.collection('players').orderBy('xp', 'desc').limit(150).get();
  const profiles = await Promise.all(playersSnap.docs.map(async (playerDoc) => {
    const profileSnap = await db.collection('publicPlayerProfiles').doc(playerDoc.id).get();
    if (!profileSnap.exists || profileSnap.data().visibility !== 'public') return null;
    const player = playerDoc.data();
    const profile = profileSnap.data();
    const sportStats = sportId === 'all' ? null : (player.statsBySport?.[sportId] || null);
    if (sportId !== 'all' && !sportStats) return null;
    const stats = sportStats || player;
    return {
      playerId: playerDoc.id,
      displayName: String(profile.displayName || 'Player').slice(0, 40),
      category: profile.category || 'unspecified',
      xp: Math.max(0, Number(stats.xp ?? player.xp ?? 0)),
      mmr: Math.max(100, Number(stats.mmr ?? player.mmr ?? 1000)),
      matches: Math.max(0, Number(stats.matches ?? player.matches ?? 0)),
      wins: Math.max(0, Number(stats.wins ?? player.wins ?? 0)),
      draws: Math.max(0, Number(stats.draws ?? player.draws ?? 0)),
      losses: Math.max(0, Number(stats.losses ?? player.losses ?? 0)),
    };
  }));
  const ranking = profiles.filter(Boolean).sort((a, b) => b.xp - a.xp || b.mmr - a.mmr).slice(0, 50);
  return { ranking, sportId, generatedAt: new Date().toISOString() };
});
