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
        createdAt: data.createdAt || null,
      };
    }),
    nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null,
  };
});
