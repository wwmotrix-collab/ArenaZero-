const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function digits(value) {
  let normalized = String(value || '').replace(/\D/g, '');
  if (normalized.startsWith('55') && (normalized.length === 12 || normalized.length === 13)) normalized = normalized.slice(2);
  return normalized;
}

function cleanDisplayName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 40);
}

exports.claimPlayerIdentity = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta de jogador.');
  const verifiedPhone = digits(request.auth.token.phone_number);
  if (verifiedPhone.length < 10) {
    throw new HttpsError('failed-precondition', 'A conta precisa ter telefone verificado pelo Firebase Authentication.');
  }

  const playerId = String(request.data?.playerId || '').trim();
  const displayName = cleanDisplayName(request.data?.displayName);
  const publicOptIn = request.data?.publicOptIn === true;
  const category = String(request.data?.category || 'unspecified');
  const allowedCategories = ['unspecified', 'female', 'male', 'nonbinary', 'prefer_not_to_say'];
  if (!playerId || !displayName || !allowedCategories.includes(category)) {
    throw new HttpsError('invalid-argument', 'Informe jogador, nome público e uma categoria válida.');
  }

  const playerRef = db.collection('players').doc(playerId);
  const identityRef = db.collection('playerIdentities').doc(request.auth.uid);
  const publicRef = db.collection('publicPlayerProfiles').doc(playerId);
  const claimRef = db.collection('playerIdentityClaims').doc(playerId);

  return db.runTransaction(async (tx) => {
    const [playerSnap, identitySnap, claimSnap] = await Promise.all([
      tx.get(playerRef),
      tx.get(identityRef),
      tx.get(claimRef),
    ]);
    if (!playerSnap.exists) throw new HttpsError('not-found', 'Jogador legado não encontrado.');
    if (digits(playerSnap.data().phone) !== verifiedPhone) {
      throw new HttpsError('permission-denied', 'O telefone verificado não corresponde ao cadastro deste jogador.');
    }
    if (identitySnap.exists && identitySnap.data().playerId !== playerId) {
      throw new HttpsError('already-exists', 'Esta conta já está vinculada a outro perfil de jogador.');
    }
    if (claimSnap.exists && claimSnap.data().uid !== request.auth.uid) {
      throw new HttpsError('already-exists', 'Este perfil já foi reivindicado por outra conta.');
    }

    tx.set(claimRef, { uid: request.auth.uid, claimedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(identityRef, {
      playerId,
      verifiedPhone: true,
      linkedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    const publicProfile = {
      playerId,
      displayName,
      visibility: publicOptIn ? 'public' : 'private',
      category: publicOptIn ? category : 'unspecified',
      consentVersion: 'player-public-profile-1.0',
      consentAt: publicOptIn ? FieldValue.serverTimestamp() : null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(publicRef, publicProfile, { merge: true });
    return { playerId, visibility: publicProfile.visibility, publicProfileUpdated: true };
  });
});

exports.setPlayerProfileVisibility = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta de jogador.');
  const identityRef = db.collection('playerIdentities').doc(request.auth.uid);
  const identitySnap = await identityRef.get();
  if (!identitySnap.exists) throw new HttpsError('failed-precondition', 'Vincule primeiro seu perfil de jogador.');
  const playerId = identitySnap.data().playerId;
  const publicOptIn = request.data?.publicOptIn === true;
  const category = String(request.data?.category || 'unspecified');
  const allowedCategories = ['unspecified', 'female', 'male', 'nonbinary', 'prefer_not_to_say'];
  if (!allowedCategories.includes(category)) throw new HttpsError('invalid-argument', 'Categoria inválida.');
  const publicRef = db.collection('publicPlayerProfiles').doc(playerId);
  const snap = await publicRef.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Perfil público não encontrado.');
  const displayName = cleanDisplayName(request.data?.displayName || snap.data().displayName);
  if (!displayName) throw new HttpsError('invalid-argument', 'Informe um nome público válido.');
  const update = {
    displayName,
    visibility: publicOptIn ? 'public' : 'private',
    category: publicOptIn ? category : 'unspecified',
    consentAt: publicOptIn ? FieldValue.serverTimestamp() : null,
    updatedAt: FieldValue.serverTimestamp(),
  };
  await publicRef.update(update);
  return { playerId, visibility: update.visibility };
});

exports.getMyPlayerProfile = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre com seu telefone verificado.');
  const identitySnap = await db.collection('playerIdentities').doc(request.auth.uid).get();
  if (!identitySnap.exists) return { linked: false };
  const playerId = identitySnap.data().playerId;
  const profileSnap = await db.collection('publicPlayerProfiles').doc(playerId).get();
  if (!profileSnap.exists) return { linked: true, playerId, visibility: 'private', displayName: '' };
  const profile = profileSnap.data();
  return {
    linked: true,
    playerId,
    displayName: profile.displayName || '',
    visibility: profile.visibility || 'private',
    category: profile.category || 'unspecified',
  };
});
