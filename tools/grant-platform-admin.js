#!/usr/bin/env node
/*
 * Execute com credenciais administrativas fora do navegador:
 * GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json node tools/grant-platform-admin.js UID_DO_ADMIN
 */
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

async function main() {
  const uid = process.argv[2];
  if (!uid) throw new Error('Uso: node tools/grant-platform-admin.js UID_DO_ADMIN');
  if (!getApps().length) initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), platform_admin: true });
  process.stdout.write(`platform_admin concedido para UID ${uid}. Faça logout/login para renovar o token.\n`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
