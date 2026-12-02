const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function digits(value) {
  return String(value || '').replace(/\\D/g, '').slice(-11);
}

exports.claimArenaOwnership = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre com o telefone da arena.');
  const verifiedPhone = digits(request.auth.token.phone_number);
  if (verifiedPhone.length < 10) {
    throw new HttpsError('failed-precondition', 'É necessário autenticar com telefone verificado.');
  }

  const matches = await db.collection('arenas').where('phone', '==', verifiedPhone).limit(2).get();
  if (matches.empty) throw new HttpsError('not-found', 'Nenhuma arena encontrada para este telefone.');
  if (matches.size > 1) throw new HttpsError('failed-precondition', 'Telefone associado a mais de uma arena. Solicite revisão.');

  const arenaRef = matches.docs[0].ref;
  return db.runTransaction(async (tx) => {
    const arenaSnap = await tx.get(arenaRef);
    if (!arenaSnap.exists || digits(arenaSnap.data().phone) !== verifiedPhone) {
      throw new HttpsError('permission-denied', 'O telefone não corresponde à arena.');
    }
    const arena = arenaSnap.data();
    if (arena.ownerUid && arena.ownerUid !== request.auth.uid) {
      throw new HttpsError('already-exists', 'Esta arena já está vinculada a outra conta.');
    }
    tx.update(arenaRef, {
      ownerUid: request.auth.uid,
      ownerClaimedAt: FieldValue.serverTimestamp(),
      authMigrationVersion: 'firebase-phone-1.0.0',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { arenaId: arenaRef.id, ownershipClaimed: true };
  });
});
