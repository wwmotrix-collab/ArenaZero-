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
const listPlayersCall = httpsCallable(functions, 'listPlatformPlayers');
const listMatchesCall = httpsCallable(functions, 'listPlatformMatches');
const rebuildRankingsCall = httpsCallable(functions, 'rebuildPublicRankings');
const sanitizePublicMatchesCall = httpsCallable(functions, 'sanitizePublicMatchProjections');
let nextCursor = null;
let loadingArenas = false;
let playersCursor = null, matchesCursor = null;
let loadingPlayers = false, loadingMatches = false;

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
    const meta = document.createElement('small'); meta.textContent = [arena.phone, arena.status, (arena.courts||[]).length + ' quadras', (arena.sports||[]).length + ' esportes', (arena.spaces||[]).length + ' espaços', (arena.products||[]).length + ' produtos/serviços'].filter(Boolean).join(' · ');
    info.append(name, meta);
    const catalog = document.createElement('details');
    const summary = document.createElement('summary'); summary.textContent = 'Ver catálogo';
    const catalogInfo = document.createElement('small');
    const lines = [
      'Quadras: ' + (arena.courts || []).map((item) => item.name).join(', '),
      'Esportes: ' + (arena.sports || []).map((item) => item.name).join(', '),
      'Espaços: ' + (arena.spaces || []).map((item) => item.name + ' (' + item.type + ', capacidade ' + (item.capacity || '—') + ', ' + (item.active ? 'ativo' : 'inativo') + ')').join('; '),
      'Produtos/serviços: ' + (arena.products || []).map((item) => item.name + ' (' + item.category + ', R$ ' + (Number(item.priceCents || 0) / 100).toFixed(2).replace('.', ',') + ', ' + (item.active ? 'ativo' : 'inativo') + ')').join('; ')
    ];
    catalogInfo.textContent = lines.join(' | ');
    catalog.append(summary, catalogInfo);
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
    row.append(info, catalog, action); list.append(row);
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
function renderPlayers(players, append = false) {
  const list = $('players-list');
  if (!append) list.replaceChildren();
  if (!players.length && !append) { list.textContent = 'Nenhum jogador cadastrado.'; return; }
  players.forEach((player) => {
    const row = document.createElement('div'); row.className = 'admin-row';
    const info = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = player.displayName;
    const meta = document.createElement('small');
    meta.textContent = (player.visibility === 'public' ? 'Perfil público' : 'Perfil privado') + ' · ' + player.xp + ' XP · MMR ' + player.mmr + ' · ' + player.matches + ' partidas · ' + player.wins + 'V/' + player.draws + 'E/' + player.losses + 'D';
    info.append(name, meta); row.append(info); list.append(row);
  });
}
async function loadPlayers(reset = false) {
  if (loadingPlayers) return;
  loadingPlayers = true;
  try {
    if (reset) playersCursor = null;
    const response = await listPlayersCall({ pageSize: 25, cursorId: reset ? null : playersCursor });
    renderPlayers(response.data.players || [], !reset);
    playersCursor = response.data.nextCursor || null;
    $('load-more-players').classList.toggle('admin-hidden', !playersCursor);
  } finally { loadingPlayers = false; }
}
function renderMatches(matches, append = false) {
  const list = $('matches-list');
  if (!append) list.replaceChildren();
  if (!matches.length && !append) { list.textContent = 'Nenhuma partida cadastrada.'; return; }
  matches.forEach((match) => {
    const row = document.createElement('div'); row.className = 'admin-row';
    const info = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = match.sportName + ' · ' + match.arenaName;
    const meta = document.createElement('small');
    const score = match.result ? ' · ' + match.result.team1Score + ' x ' + match.result.team2Score : '';
    meta.textContent = match.date + ' ' + match.time + ' · ' + match.courtName + ' · ' + match.playerCount + '/' + match.required + ' atletas · ' + match.status + score;
    info.append(name, meta); row.append(info); list.append(row);
  });
}
async function loadMatches(reset = false) {
  if (loadingMatches) return;
  loadingMatches = true;
  try {
    if (reset) matchesCursor = null;
    const response = await listMatchesCall({ pageSize: 25, cursorId: reset ? null : matchesCursor });
    renderMatches(response.data.matches || [], !reset);
    matchesCursor = response.data.nextCursor || null;
    $('load-more-matches').classList.toggle('admin-hidden', !matchesCursor);
  } finally { loadingMatches = false; }
}
function setAdminView(view) {
  const valid = ['arenas', 'players', 'matches'].includes(view) ? view : 'arenas';
  document.querySelectorAll('[data-admin-view]').forEach((button) => button.classList.toggle('active', button.dataset.adminView === valid));
  ['arenas', 'players', 'matches'].forEach((name) => $('admin-' + name + '-panel').classList.toggle('admin-hidden', name !== valid));
  if (valid === 'players' && !playersCursor && !$('players-list').children.length) loadPlayers(true).catch((error) => setStatus(error.message));
  if (valid === 'matches' && !matchesCursor && !$('matches-list').children.length) loadMatches(true).catch((error) => setStatus(error.message));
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
$('refresh-players').addEventListener('click', () => loadPlayers(true).catch((error) => setStatus(error.message)));
$('load-more-players').addEventListener('click', () => loadPlayers(false).catch((error) => setStatus(error.message)));
$('refresh-matches').addEventListener('click', () => loadMatches(true).catch((error) => setStatus(error.message)));
$('load-more-matches').addEventListener('click', () => loadMatches(false).catch((error) => setStatus(error.message)));
document.querySelectorAll('[data-admin-view]').forEach((button) => button.addEventListener('click', () => setAdminView(button.dataset.adminView)));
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
