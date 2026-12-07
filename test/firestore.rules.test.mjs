import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

const projectId = 'demo-arena-zero-rules';
const rules = readFileSync('firestore.rules', 'utf8');
let env;

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules } });
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'publicMatches', 'INVITE-TEST-123'), {
      projectionVersion: 2,
      matchId: 'match-private-1',
      token: 'INVITE-TEST-123',
      arena: { id: 'arena-1', name: 'Arena Teste' },
      players: [{ name: 'Atleta Teste', team: 'team1' }],
    });
    await setDoc(doc(db, 'publicMatches', 'LEGACY-UNSANITIZED'), { matchId: 'match-private-1', phone: '51999999999' });
    await setDoc(doc(db, 'publicRankings', 'current'), {
      schemaVersion: 1,
      playersByMmr: [],
    });
    await setDoc(doc(db, 'publicRankings', 'previous'), { playersByMmr: [] });
    await setDoc(doc(db, 'arenas', 'arena-1'), { name: 'Privada', phone: '51999999999' });
    await setDoc(doc(db, 'matches', 'match-private-1'), { captainPhone: '51999999999' });
  });
});

after(async () => {
  await env?.cleanup();
});

test('convite público permite somente leitura direta por token', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'publicMatches', 'INVITE-TEST-123')));
  await assertFails(setDoc(doc(db, 'publicMatches', 'INVITE-TEST-123'), { injected: true }));
  await assertFails(getDoc(doc(db, 'publicMatches', 'LEGACY-UNSANITIZED')));
  await assertFails(getDocs(collection(db, 'publicMatches')));
});

test('snapshot atual de rankings é público e somente leitura', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'publicRankings', 'current')));
  await assertFails(getDoc(doc(db, 'publicRankings', 'previous')));
  await assertFails(setDoc(doc(db, 'publicRankings', 'current'), { injected: true }));
});

test('coleções privadas negam leitura e gravação para visitante', async () => {
  const db = env.unauthenticatedContext().firestore();
  for (const collection of ['arenas', 'courts', 'sports', 'matches', 'participations', 'players', 'rankings', 'matchPrivate', 'playerPhoneIndex', 'arenaPhoneIndex']) {
    await assertFails(getDoc(doc(db, collection, 'private-document')));
    await assertFails(setDoc(doc(db, collection, 'injected-document'), { injected: true }));
  }
});

test('coleções privadas negam leitura e gravação mesmo para usuário autenticado', async () => {
  const db = env.authenticatedContext('attacker-uid', { phone_number: '+5511999999999' }).firestore();
  for (const collection of ['arenas', 'courts', 'sports', 'matches', 'participations', 'players', 'rankings', 'matchPrivate', 'playerPhoneIndex', 'arenaPhoneIndex']) {
    await assertFails(getDoc(doc(db, collection, 'private-document')));
    await assertFails(setDoc(doc(db, collection, 'injected-document'), { injected: true }));
  }
});
