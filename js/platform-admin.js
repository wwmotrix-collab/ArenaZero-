import { firebaseConfig } from './firebase-config.js';
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const functions = getFunctions(app, 'southamerica-east1');
const $ = (id) => document.getElementById(id);
const overviewCall = httpsCallable(functions, 'getPlatformOverview');
const statusCall = httpsCallable(functions, 'setArenaPlatformStatus');
const listArenasCall = httpsCallable(functions, 'listPlatformArenas');
const rebuildRankingsCall = httpsCallable(functions, 'rebuildPublicRankings');
const sanitizePublicMatchesCall = httpsCallable(functions, 'sanitizePublicMatchProjections');
let nextCursor = null;
let loadingArenas = false;

function setStatus(message) { $('admin-status').textContent = message || ''; }
function showLoginError(message) { $('login-error').textContent = message || ''; }
function renderArenas(arenas, append = false) {
  const list = $('arenas-list');
  if (!append) list.replaceChildren();
  if (!arenas.length) { list.textContent = 'Nenhuma arena cadastrada.'; return; }
  arenas.forEach((arena) => {
    const row = document.createElement('div'); row.className = 'admin-arena';
    const info = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = arena.name;
    const meta = document.createElement('small'); meta.textContent = [arena.phone, arena.status].filter(Boolean).join(' · ');
    info.append(name, meta);
    const action = document.createElement('button'); action.type = 'button';
    action.textContent = arena.status === 'suspended' ? 'Reativar' : 'Suspender';
    action.addEventListener('click', async () => {
      const suspend = arena.status !== 'suspended';
      const reason = window.prompt(suspend ? 'Justificativa da suspensão:' : 'Justificativa da reativação:');
      if (!reason?.trim()) return;
      try {
        await statusCall({ arenaId: arena.id, status: suspend ? 'suspended' : 'active', reason: reason.trim() });
        setStatus('Status atualizado e registrado na trilha de auditoria.');
        await loadOverview();
      } catch (error) { setStatus(error.message || 'Não foi possível atualizar a arena.'); }
    });
    row.append(info, action); list.append(row);
  });
}
async function loadArenas(reset = false) {
  if (loadingArenas) return;
  loadingArenas = true;
  try {
    if (reset) nextCursor = null;
    const response = await listArenasCall({ pageSize: 25, cursorId: reset ? null : nextCursor });
    renderArenas(response.data.arenas || [], !reset);
    nextCursor = response.data.nextCursor || null;
    $('load-more').classList.toggle('admin-hidden', !nextCursor);
  } finally { loadingArenas = false; }
}
async function loadOverview() {
  setStatus('Carregando dados globais…');
  const response = await overviewCall();
  const data = response.data;
  $('total-arenas').textContent = data.totals.arenas;
  $('total-players').textContent = data.totals.players;
  $('total-matches').textContent = data.totals.matches;
  await loadArenas(true);
  setStatus(`Atualizado em ${new Date(data.generatedAt).toLocaleString('pt-BR')}.`);
}
async function checkRole(user) {
  if (!user) return;
  const token = await user.getIdTokenResult(true);
  if (token.claims.platform_admin !== true) {
    await signOut(auth);
    $('login-panel').classList.remove('admin-hidden');
    $('dashboard').classList.add('admin-hidden');
    showLoginError('Esta conta não possui a permissão platform_admin.');
    return;
  }
  $('login-panel').classList.add('admin-hidden');
  $('dashboard').classList.remove('admin-hidden');
  $('logout').classList.remove('admin-hidden');
  showLoginError('');
  await loadOverview();
}
$('login').addEventListener('click', async () => {
  showLoginError('');
  try { await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value); }
  catch (error) { showLoginError(error.message || 'Falha no login.'); }
});
$('logout').addEventListener('click', () => signOut(auth));
$('refresh').addEventListener('click', () => loadOverview().catch((error) => setStatus(error.message)));
$('rebuild-rankings').addEventListener('click', async () => {
  const button = $('rebuild-rankings'); button.disabled = true; setStatus('Recalculando rankings públicos…');
  try {
    const response = await rebuildRankingsCall({});
    const data = response.data || {};
    setStatus(`Rankings publicados: ${data.playerCount || 0} atletas, ${data.arenaCount || 0} arenas e ${data.sportCount || 0} modalidades. Atualizado em ${new Date(data.generatedAt).toLocaleString('pt-BR')}.`);
  } catch (error) { setStatus(error.message || 'Não foi possível atualizar os rankings.'); }
  finally { button.disabled = false; }
});
$('load-more').addEventListener('click', () => loadArenas(false).catch((error) => setStatus(error.message)));
$('sanitize-public-matches').addEventListener('click', async () => {
  const button = $('sanitize-public-matches');
  if (!window.confirm('Sanitizar os convites públicos antigos? Documentos sem partida correspondente serão removidos.')) return;
  button.disabled = true;
  let cursorId = null, scanned = 0, sanitized = 0, deleted = 0;
  try {
    do {
      const response = await sanitizePublicMatchesCall({ pageSize: 50, cursorId });
      const data = response.data || {};
      scanned += Number(data.scanned || 0);
      sanitized += Number(data.sanitized || 0);
      deleted += Number(data.deleted || 0);
      cursorId = data.nextCursor || null;
      setStatus(`Sanitizando convites… ${scanned} verificados, ${sanitized} corrigidos, ${deleted} removidos.`);
      if (data.complete) break;
    } while (cursorId);
    setStatus(`Concluído: ${scanned} convites verificados, ${sanitized} sanitizados e ${deleted} órfãos removidos.`);
  } catch (error) { setStatus(error.message || 'Falha ao sanitizar convites.'); }
  finally { button.disabled = false; }
});
onAuthStateChanged(auth, (user) => { if (user) checkRole(user).catch((error) => setStatus(error.message)); });
