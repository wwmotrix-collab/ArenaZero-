const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const crypto = require('crypto');

if (!getApps().length) initializeApp();
const db = getFirestore();

function normalizeBrazilPhone(value) {
  let valueDigits = String(value || '').replace(/\D/g, '');
  if (valueDigits.startsWith('55') && (valueDigits.length === 12 || valueDigits.length === 13)) {
    valueDigits = valueDigits.slice(2);
  }
  return valueDigits;
}

exports.claimArenaOwnership = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre com o telefone da arena.');
  const verifiedPhone = normalizeBrazilPhone(request.auth.token.phone_number);
  if (verifiedPhone.length < 10 || verifiedPhone.length > 11) {
    throw new HttpsError('failed-precondition', 'É necessário autenticar com telefone brasileiro verificado.');
  }

  const matches = await db.collection('arenas').where('phone', '==', verifiedPhone).limit(2).get();
  if (matches.empty) throw new HttpsError('not-found', 'Nenhuma arena encontrada para este telefone.');
  if (matches.size > 1) throw new HttpsError('failed-precondition', 'Telefone associado a mais de uma arena. Solicite revisão.');

  const arenaRef = matches.docs[0].ref;
  const phoneIndexRef = db.collection('arenaPhoneIndex').doc(crypto.createHash('sha256').update(verifiedPhone).digest('hex'));
  return db.runTransaction(async (tx) => {
    const [arenaSnap, phoneIndexSnap] = await Promise.all([tx.get(arenaRef), tx.get(phoneIndexRef)]);
    if (!arenaSnap.exists || normalizeBrazilPhone(arenaSnap.data().phone) !== verifiedPhone) {
      throw new HttpsError('permission-denied', 'O telefone não corresponde à arena.');
    }
    const arena = arenaSnap.data();
    if (arena.ownerUid && arena.ownerUid !== request.auth.uid) {
      throw new HttpsError('already-exists', 'Esta arena já está vinculada a outra conta.');
    }
    if (phoneIndexSnap.exists && phoneIndexSnap.data().arenaId !== arenaRef.id) {
      throw new HttpsError('already-exists', 'Este telefone já está vinculado a outra arena. Solicite revisão.');
    }
    if (!arena.ownerUid) {
      const legacyPassword = String(request.data?.legacyPassword || '');
      if (!legacyPassword || legacyPassword !== String(arena.password || '')) {
        throw new HttpsError('permission-denied', 'Confirme também a senha antiga da arena para migrar o acesso.');
      }
    }
    if (!phoneIndexSnap.exists) tx.create(phoneIndexRef, { arenaId: arenaRef.id, migratedFromLegacy: true, createdAt: FieldValue.serverTimestamp() });
    tx.update(arenaRef, {
      ownerUid: request.auth.uid,
      ownerClaimedAt: arena.ownerUid ? (arena.ownerClaimedAt || FieldValue.serverTimestamp()) : FieldValue.serverTimestamp(),
      authMigrationVersion: 'firebase-phone-1.1.0',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { arenaId: arenaRef.id, ownershipClaimed: true };
  });
});

exports.getOwnedArena = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Faça login para acessar sua arena.');
  const matches = await db.collection('arenas').where('ownerUid', '==', request.auth.uid).limit(2).get();
  if (matches.empty) throw new HttpsError('not-found', 'Nenhuma arena vinculada a esta conta.');
  if (matches.size > 1) throw new HttpsError('failed-precondition', 'Conta vinculada a mais de uma arena. Solicite revisão.');
  const data = matches.docs[0].data();
  if (data.status === 'suspended') throw new HttpsError('permission-denied', 'Esta arena está suspensa pela administração da plataforma.');
  const { password, ...safeArena } = data;
  return { id: matches.docs[0].id, ...safeArena };
});
