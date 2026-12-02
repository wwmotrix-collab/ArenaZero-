import { firebaseConfig } from './firebase-config.js';
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getFirestore, collection, query, where, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

const hasFirebase = firebaseConfig?.projectId && !String(firebaseConfig.projectId).includes('COLE_');
const app = hasFirebase ? (getApps().length ? getApp() : initializeApp(firebaseConfig)) : null;
const db = app ? getFirestore(app) : null;
const $ = (id) => document.getElementById(id);
let stopListening = null;
let knownPlayers = new Set();
let firstSnapshot = true;
let bannerTimer = null;

function tokenFromUrl() {
  const params = new URLSearchParams(location.search);
  const hash = decodeURIComponent(location.hash || '');
  return params.get('partida') || params.get('token') ||
    (hash.includes('partida=') ? hash.split('partida=')[1].split('&')[0] : '');
}

function sportTheme(name = '') {
  const value = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/basquete|basket/.test(value)) return 'basketball';
  if (/volei|volley/.test(value)) return 'volleyball';
  if (/tenis|tennis|padel/.test(value)) return 'tennis';
  if (/futebol|futsal|society|futevolei|futvolei/.test(value)) return 'football';
  return 'arena';
}

function applyTheme(match) {
  const screen = $('screen-invite');
  if (!screen) return;
  const theme = sportTheme(match?.sport?.name || '');
  screen.dataset.sportTheme = theme;
  screen.style.setProperty('--sport-accent', ({
    football: '#8cff00',
    basketball: '#ff8a32',
    volleyball: '#35d9ff',
    tennis: '#d6ff35',
    arena: '#00d4ff',
  })[theme]);
  const hero = screen.querySelector('.invite-hero2');
  if (hero) hero.dataset.sportTheme = theme;
}

const taunts = {
  football: ['O rival chegou. Fechem os espaços!', 'Tem mais um do outro lado. A resposta é dentro de campo.', 'O desafio aumentou. Bora mostrar serviço!'],
  basketball: ['Mais um adversário na quadra. Marcação ligada!', 'O outro lado ganhou reforço. A cesta responde!', 'Rival confirmado. Intensidade máxima!'],
  volleyball: ['O outro lado está completo? Então vamos subir o bloqueio!', 'Chegou mais um rival. A próxima bola é nossa!', 'Desafio aceito. Comunicação e saque forte!'],
  tennis: ['O adversário entrou. Prepare o saque!', 'Mais um desafio confirmado. Ponto a ponto!', 'A rivalidade está montada. Jogo limpo e foco!'],
  arena: ['Novo desafiante no lobby. Que comece o jogo!', 'O outro lado ganhou reforço. Desafio aceito!', 'Mais um rival confirmado. Hora de jogar!'],
};
const welcomes = [
  'Reforço confirmado! A arena ganhou mais um desafiante.',
  'Player conectado. O lobby está ficando quente!',
  'Mais um nome na escalação. Bora fazer história!',
];

function showJoinBanner(player, match, ownTeam) {
  const root = ensureEffectsRoot();
  const team = player.team === 'team1' ? 'TIME 1' : player.team === 'team2' ? 'TIME 2' : 'RESERVA';
  const opponent = ownTeam && player.team !== ownTeam && player.team !== 'reserve';
  const theme = sportTheme(match?.sport?.name || '');
  const phrases = opponent ? (taunts[theme] || taunts.arena) : welcomes;
  const line = phrases[Math.floor(Math.random() * phrases.length)];
  const banner = document.createElement('div');
  banner.className = `battle-join-banner ${opponent ? 'is-opponent' : 'is-ally'}`;
  const title = document.createElement('strong');
  title.textContent = opponent ? `⚔ RIVAL CONFIRMADO · ${team}` : `⚡ PLAYER CONFIRMADO · ${team}`;
  const name = document.createElement('span');
  name.textContent = player.name || 'Novo jogador';
  const message = document.createElement('small');
  message.textContent = line;
  banner.append(title, name, message);
  root.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('visible'));
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => {
    banner.classList.remove('visible');
    setTimeout(() => banner.remove(), 350);
  }, 4300);
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) launchFireworks(root, opponent ? 'rival' : 'ally');
}

function ensureEffectsRoot() {
  let root = $('battle-effects-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'battle-effects-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  return root;
}

function launchFireworks(root, kind) {
  const colors = kind === 'rival'
    ? ['#ff4d67', '#ff9a42', '#f7f7ff']
    : ['#9dff00', '#00e5ff', '#ffffff', '#b17cff'];
  for (let i = 0; i < 34; i += 1) {
    const particle = document.createElement('i');
    particle.className = 'battle-particle';
    particle.style.left = `${18 + Math.random() * 64}%`;
    particle.style.top = `${12 + Math.random() * 42}%`;
    particle.style.setProperty('--particle-color', colors[i % colors.length]);
    particle.style.setProperty('--particle-x', `${(Math.random() - .5) * 260}px`);
    particle.style.setProperty('--particle-y', `${(Math.random() - .8) * 260}px`);
    particle.style.setProperty('--particle-delay', `${Math.random() * 180}ms`);
    root.appendChild(particle);
    setTimeout(() => particle.remove(), 1500);
  }
}

function subscribeToMatch(token) {
  if (!db || !token) return;
  stopListening?.();
  firstSnapshot = true;
  knownPlayers = new Set();
  const q = query(collection(db, 'matches'), where('token', '==', token), limit(1));
  stopListening = onSnapshot(q, (snapshot) => {
    if (snapshot.empty) return;
    const match = snapshot.docs[0].data();
    applyTheme(match);
    const players = Array.isArray(match.players) ? match.players : [];
    const currentIds = new Set(players.map((p) => p.playerId || p.phone || p.id).filter(Boolean));
    if (firstSnapshot) {
      knownPlayers = currentIds;
      firstSnapshot = false;
      return;
    }
    const newcomer = players.find((p) => {
      const id = p.playerId || p.phone || p.id;
      return id && !knownPlayers.has(id);
    });
    knownPlayers = currentIds;
    if (newcomer) {
      const ownTeam = sessionStorage.getItem(`arenaZeroPlayerTeam:${token}`) || '';
      showJoinBanner(newcomer, match, ownTeam);
    }
  }, (error) => console.warn('[Arena Zerø battle lobby]', error));
}

window.addEventListener('arena:player-joined', (event) => {
  const token = tokenFromUrl();
  if (event.detail) {
    const playerKey = event.detail.playerId || event.detail.phone || event.detail.id;
    if (playerKey) knownPlayers.add(playerKey);
    showJoinBanner(event.detail, {}, event.detail.team || '');
  }
  if (token && db && !stopListening) subscribeToMatch(token);
});
window.addEventListener('load', () => {
  const token = tokenFromUrl();
  if (token && db) subscribeToMatch(token);
});
window.addEventListener('beforeunload', () => stopListening?.());
