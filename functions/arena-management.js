const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();
const allowedFields = new Set(['courts', 'sports', 'spaces', 'products']);

exports.updateOwnedArenaConfig = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const patch = request.data?.patch;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new HttpsError('invalid-argument', 'Configuração inválida.');
  }
  const keys = Object.keys(patch);
  if (!keys.length || keys.some((key) => !allowedFields.has(key))) {
    throw new HttpsError('invalid-argument', 'Apenas quadras, esportes, espaços e produtos podem ser alterados por esta operação.');
  }
  for (const key of keys) {
    if (!Array.isArray(patch[key]) || patch[key].length > 100) {
      throw new HttpsError('invalid-argument', 'A lista enviada é inválida ou excede 100 itens.');
    }
  }
  const arenas = await db.collection('arenas').where('ownerUid', '==', request.auth.uid).limit(2).get();
  if (arenas.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada à conta.');
  if (arenas.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena.');
  const ref = arenas.docs[0].ref;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().ownerUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Você não administra esta arena.');
    }
    if (snap.data().status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa pela administração da plataforma.');
    tx.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp() });
  });
  return { updated: keys };
});

exports.listOwnedArenaMatches = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const arenas = await db.collection('arenas').where('ownerUid', '==', request.auth.uid).limit(2).get();
  if (arenas.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada à conta.');
  if (arenas.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena.');
  if (arenas.docs[0].data().status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa pela administração da plataforma.');
  const arenaId = arenas.docs[0].id;
  const snap = await db.collection('matches').where('arenaId', '==', arenaId).orderBy('createdAt', 'desc').limit(50).get();
  return {
    matches: snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
  };
});


exports.cancelOwnedMatch = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na conta da arena.');
  const matchId = String(request.data?.matchId || '').trim();
  if (!matchId) throw new HttpsError('invalid-argument', 'Partida inválida.');
  const arenas = await db.collection('arenas').where('ownerUid', '==', request.auth.uid).limit(2).get();
  if (arenas.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada à conta.');
  if (arenas.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena.');
  if (arenas.docs[0].data().status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa pela administração da plataforma.');
  const arenaId = arenas.docs[0].id;
  const matchRef = db.collection('matches').doc(matchId);
  return db.runTransaction(async (tx) => {
    const matchSnap = await tx.get(matchRef);
    if (!matchSnap.exists || matchSnap.data().arenaId !== arenaId) {
      throw new HttpsError('permission-denied', 'Esta partida não pertence à sua arena.');
    }
    const match = matchSnap.data();
    if (match.status === 'finalizada') throw new HttpsError('failed-precondition', 'Partidas finalizadas não podem ser canceladas.');
    if (match.status === 'cancelada') return { matchId, status: 'cancelada', alreadyCancelled: true };
    const publicRef = db.collection('publicMatches').doc(String(match.token || ''));
    const publicSnap = await tx.get(publicRef);
    const update = {
      status: 'cancelada',
      cancelledAt: FieldValue.serverTimestamp(),
      cancelledBy: request.auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.update(matchRef, update);
    if (publicSnap.exists) tx.update(publicRef, update);
    return { matchId, status: 'cancelada', alreadyCancelled: false };
  });
});
