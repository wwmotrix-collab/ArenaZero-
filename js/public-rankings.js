import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

const list = document.getElementById('ranking-list');
const updated = document.getElementById('updated');
const filterWrap = document.getElementById('sport-filter');
const sportSelect = document.getElementById('sport-select');
const tabs = [...document.querySelectorAll('[data-tab]')];
let snapshot = null;
let activeTab = 'playersByMmr';

function esc(value='') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}
function metric(item, tab) {
  if (tab === 'arenasByActivity') return [item.completedMatches || 0, 'partidas concluídas'];
  if (tab === 'sportsByActivity') return [item.completedMatches || 0, 'partidas concluídas'];
  if (tab === 'playersByXp') return [item.xp || 0, 'XP'];
  return [Math.round(item.mmr || 1000), 'MMR'];
}
function render() {
  if (!snapshot) return;
  let items = [];
  let tab = activeTab;
  if (tab === 'female' || tab === 'male') {
    items = sportSelect.value && sportSelect.value !== 'all'
      ? (snapshot.playersBySportCategory?.[tab]?.[sportSelect.value] || [])
      : (snapshot.playersByCategory?.[tab] || []);
  } else if (tab === 'sport') items = snapshot.playersBySport?.[sportSelect.value] || [];
  else items = snapshot[tab] || [];

  filterWrap.hidden = !(tab === 'sport' || tab === 'female' || tab === 'male');
  if (!items.length) {
    list.innerHTML = '<div class="empty">Ainda não há dados suficientes publicados nesta categoria.</div>';
    return;
  }
  list.innerHTML = items.map((item, index) => {
    const [score, label] = metric(item, tab);
    const title = item.displayName || item.name || 'Atleta';
    const detail = tab === 'arenasByActivity'
      ? `${item.activePlayers || 0} atletas ativos`
      : tab === 'sportsByActivity'
        ? `${item.activePlayers || 0} atletas · ${item.activeArenas || 0} arenas`
        : `${item.matches || 0} partidas · ${item.wins || 0} vitórias`;
    return `<article class="row"><div class="rank">#${item.rank || index + 1}</div><div><div class="name">${esc(title)}</div><div class="meta">${esc(detail)}</div></div><div class="score">${Number(score).toLocaleString('pt-BR')}<small>${label}</small></div></article>`;
  }).join('');
}
function setTab(tab) {
  activeTab = tab;
  if (tab === 'sport' && sportSelect.value === 'all' && sportSelect.options.length > 1) sportSelect.selectedIndex = 1;
  tabs.forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  render();
}
async function init() {
  try {
    if (!firebaseConfig?.projectId || String(firebaseConfig.projectId).includes('COLE_')) {
      throw new Error('Firebase ainda não configurado.');
    }
    const app = initializeApp(firebaseConfig);
    const db = getFirestore(app);
    const snap = await getDoc(doc(db, 'publicRankings', 'current'));
    if (!snap.exists()) {
      updated.textContent = 'O primeiro ranking ainda não foi publicado.';
      list.innerHTML = '<div class="empty">Assim que houver partidas concluídas e atletas com perfil público, a classificação aparecerá aqui.</div>';
      return;
    }
    snapshot = snap.data();
    updated.textContent = `Atualizado em ${new Date(snapshot.generatedAt).toLocaleString('pt-BR')} · ${snapshot.playerCount || 0} atletas públicos · ${snapshot.arenaCount || 0} arenas · ${snapshot.sportCount || 0} modalidades`;
    const sports = Object.keys(snapshot.playersBySport || {});
    sportSelect.innerHTML = '<option value="all">Todas as modalidades</option>' + sports.map((id) => {
      const name = snapshot.playersBySport[id]?.[0]?.sportName || id;
      return `<option value="${esc(id)}">${esc(name)}</option>`;
    }).join('');
    sportSelect.addEventListener('change', render);
    tabs.forEach((button) => button.addEventListener('click', () => setTab(button.dataset.tab)));
    render();
  } catch (error) {
    updated.textContent = error?.message || 'Não foi possível carregar os rankings.';
    list.innerHTML = '<div class="empty">Tente novamente mais tarde.</div>';
  }
}
init();
