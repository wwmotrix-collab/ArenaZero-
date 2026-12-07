const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function requirePlatformAdmin(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  if (request.auth.token.platform_admin !== true) {
    throw new HttpsError('permission-denied', 'Acesso exclusivo ao administrador da plataforma.');
  }
  return request.auth.uid;
}

exports.getPlatformOverview = onCall({ region: 'southamerica-east1' }, async (request) => {
  requirePlatformAdmin(request);
  const [arenasCount, playersCount, matchesCount, recentArenas] = await Promise.all([
    db.collection('arenas').count().get(),
    db.collection('players').count().get(),
    db.collection('matches').count().get(),
    db.collection('arenas').orderBy('createdAt', 'desc').limit(12).get(),
  ]);

  return {
    totals: {
      arenas: arenasCount.data().count,
      players: playersCount.data().count,
      matches: matchesCount.data().count,
    },
    arenas: recentArenas.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        name: String(data.name || 'Arena sem nome'),
        phone: String(data.phone || ''),
        status: String(data.status || 'active'),
        courts: (Array.isArray(data.courts) ? data.courts : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60) })),
        sports: (Array.isArray(data.sports) ? data.sports : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60) })),
        spaces: (Array.isArray(data.spaces) ? data.spaces : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60), type: String(item.type || 'outro'), capacity: Number(item.capacity || 0), active: item.active !== false })),
        products: (Array.isArray(data.products) ? data.products : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60), category: String(item.category || 'outro'), priceCents: Math.max(0, Number(item.priceCents || 0)), active: item.active !== false })),
        createdAt: data.createdAt || null,
      };
    }),
    generatedAt: new Date().toISOString(),
  };
});

exports.setArenaPlatformStatus = onCall({ region: 'southamerica-east1' }, async (request) => {
  const adminUid = requirePlatformAdmin(request);
  const arenaId = String(request.data?.arenaId || '').trim();
  const status = String(request.data?.status || '').trim();
  const reason = String(request.data?.reason || '').trim().slice(0, 500);

  if (!arenaId || !['active', 'suspended'].includes(status) || !reason) {
    throw new HttpsError('invalid-argument', 'Informe arenaId, status válido e justificativa.');
  }

  const arenaRef = db.collection('arenas').doc(arenaId);
  const auditRef = db.collection('platformAudit').doc();

  await db.runTransaction(async (transaction) => {
    const arenaSnap = await transaction.get(arenaRef);
    if (!arenaSnap.exists) throw new HttpsError('not-found', 'Arena não encontrada.');
    transaction.update(arenaRef, {
      status,
      platformStatusUpdatedAt: FieldValue.serverTimestamp(),
      platformStatusUpdatedBy: adminUid,
    });
    transaction.set(auditRef, {
      action: status === 'suspended' ? 'arena_suspended' : 'arena_reactivated',
      arenaId,
      reason,
      actorUid: adminUid,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { success: true, arenaId, status };
});

exports.listPlatformArenas = onCall({ region: 'southamerica-east1' }, async (request) => {
  requirePlatformAdmin(request);
  const pageSize = Math.min(100, Math.max(1, Number(request.data?.pageSize) || 25));
  let query = db.collection('arenas').orderBy('createdAt', 'desc').limit(pageSize);
  const cursorId = String(request.data?.cursorId || '').trim();
  if (cursorId) {
    const cursor = await db.collection('arenas').doc(cursorId).get();
    if (cursor.exists) query = query.startAfter(cursor);
  }
  const snapshot = await query.get();
  return {
    arenas: snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        name: String(data.name || 'Arena sem nome'),
        phone: String(data.phone || ''),
        status: String(data.status || 'active'),
        courts: (Array.isArray(data.courts) ? data.courts : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60) })),
        sports: (Array.isArray(data.sports) ? data.sports : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60) })),
        spaces: (Array.isArray(data.spaces) ? data.spaces : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60), type: String(item.type || 'outro'), capacity: Number(item.capacity || 0), active: item.active !== false })),
        products: (Array.isArray(data.products) ? data.products : []).map((item) => ({ id: String(item.id || ''), name: String(item.name || '').slice(0, 60), category: String(item.category || 'outro'), priceCents: Math.max(0, Number(item.priceCents || 0)), active: item.active !== false })),
        createdAt: data.createdAt || null,
      };
    }),
    nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null,
  };
});


exports.listPlatformPlayers = onCall({ region: 'southamerica-east1' }, async (request) => {
  requirePlatformAdmin(request);
  const pageSize = Math.min(50, Math.max(1, Number(request.data?.pageSize) || 25));
  let query = db.collection('players').orderBy('createdAt', 'desc').limit(pageSize);
  const cursorId = String(request.data?.cursorId || '').trim();
  if (cursorId) {
    const cursor = await db.collection('players').doc(cursorId).get();
    if (cursor.exists) query = query.startAfter(cursor);
  }
  const snapshot = await query.get();
  const players = await Promise.all(snapshot.docs.map(async (playerDoc) => {
    const player = playerDoc.data();
    const profileSnap = await db.collection('publicPlayerProfiles').doc(playerDoc.id).get();
    const profile = profileSnap.exists ? profileSnap.data() : {};
    return {
      id: playerDoc.id,
      displayName: String(profile.displayName || player.name || 'Jogador').slice(0, 40),
      visibility: String(profile.visibility || 'private'),
      category: String(profile.category || 'unspecified'),
      xp: Math.max(0, Number(player.xp || 0)),
      mmr: Math.max(100, Number(player.mmr || 1000)),
      matches: Math.max(0, Number(player.matches || 0)),
      wins: Math.max(0, Number(player.wins || 0)),
      draws: Math.max(0, Number(player.draws || 0)),
      losses: Math.max(0, Number(player.losses || 0)),
      createdAt: player.createdAt || null,
    };
  }));
  return {
    players,
    nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null,
  };
});

exports.listPlatformMatches = onCall({ region: 'southamerica-east1' }, async (request) => {
  requirePlatformAdmin(request);
  const pageSize = Math.min(50, Math.max(1, Number(request.data?.pageSize) || 25));
  let query = db.collection('matches').orderBy('createdAt', 'desc').limit(pageSize);
  const cursorId = String(request.data?.cursorId || '').trim();
  if (cursorId) {
    const cursor = await db.collection('matches').doc(cursorId).get();
    if (cursor.exists) query = query.startAfter(cursor);
  }
  const snapshot = await query.get();
  const matches = await Promise.all(snapshot.docs.map(async (matchDoc) => {
    const match = matchDoc.data();
    const arenaSnap = match.arenaId ? await db.collection('arenas').doc(match.arenaId).get() : null;
    return {
      id: matchDoc.id,
      arenaId: String(match.arenaId || ''),
      arenaName: String(arenaSnap?.exists ? arenaSnap.data().name || 'Arena' : match.arena?.name || 'Arena').slice(0, 80),
      sportName: String(match.sport?.name || match.sportId || 'Esporte').slice(0, 60),
      courtName: String(match.court?.name || match.courtId || 'Quadra').slice(0, 60),
      date: String(match.date || ''),
      time: String(match.time || ''),
      status: String(match.status || 'aberta'),
      playerCount: Array.isArray(match.players) ? match.players.length : 0,
      required: Math.max(0, Number(match.required || 0)),
      result: match.result ? {
        team1Score: Number(match.result.team1Score || 0),
        team2Score: Number(match.result.team2Score || 0),
      } : null,
      createdAt: match.createdAt || null,
    };
  }));
  return {
    matches,
    nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null,
  };
});
