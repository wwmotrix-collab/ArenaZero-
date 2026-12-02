const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const crypto = require('crypto');

if (!getApps().length) initializeApp();
const db = getFirestore();

function normalizeBrazilPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  return digits;
}

exports.registerArena = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Confirme seu telefone para cadastrar a arena.');
  const phone = normalizeBrazilPhone(request.auth.token.phone_number);
  const name = String(request.data?.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (phone.length < 10 || phone.length > 11) throw new HttpsError('failed-precondition', 'Telefone brasileiro verificado inválido.');
  if (!name) throw new HttpsError('invalid-argument', 'Informe o nome da arena.');
  const phoneKey = crypto.createHash('sha256').update(phone).digest('hex');
  const phoneIndexRef = db.collection('arenaPhoneIndex').doc(phoneKey);
  const ref = db.collection('arenas').doc();
  await db.runTransaction(async (tx) => {
    const indexSnap = await tx.get(phoneIndexRef);
    if (indexSnap.exists) throw new HttpsError('already-exists', 'Este telefone já está associado a uma arena. Entre ou solicite recuperação.');
    tx.create(ref, {
      name,
      phone,
      ownerUid: request.auth.uid,
      authMigrationVersion: 'firebase-phone-1.1.0',
      courts: [],
      sports: [],
      spaces: [],
      products: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(phoneIndexRef, { arenaId: ref.id, createdAt: FieldValue.serverTimestamp() });
  });
  return { arenaId: ref.id, created: true };
});
