#!/usr/bin/env node
/*
 * Use apenas em ambiente confiável com credencial de serviço.
 * Exemplo:
 * GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json node grant-platform-admin.js UID
 */
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

async function main() {
  const uid = process.argv[2];
  if (!uid) throw new Error('Uso: node grant-platform-admin.js UID_DO_ADMIN');
  if (!getApps().length) initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), platform_admin: true });
  process.stdout.write(`Permissão platform_admin concedida a ${uid}. Faça logout/login para renovar o token.\n`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
