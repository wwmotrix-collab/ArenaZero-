/**
 * ArenaZero — carga de dados fictícios para ambiente de demonstração.
 *
 * Uso:
 *   cd functions
 *   ARENAZERO_SEED_CONFIRM=YES GCLOUD_PROJECT=SEU-PROJETO-STAGING \
 *     GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json \
 *     node ../scripts/seed-demo-data.js
 *
 * Segurança:
 * - Recusa projetos cujo ID não contenha demo, test ou staging.
 * - Não cria usuários no Firebase Authentication nem usa telefones reais.
 * - Todos os documentos recebem demoData: true e IDs determinísticos.
 * - Reexecutar atualiza os mesmos documentos (não duplica).
 * - Para apagar somente os documentos criados por este script:
 *     ARENAZERO_SEED_CONFIRM=YES ARENAZERO_SEED_DELETE=YES ... node ...
 */
const { initializeApp, applicationDefault, getApps } = require('../functions/node_modules/firebase-admin/app');
const { getFirestore, Timestamp } = require('../functions/node_modules/firebase-admin/firestore');

const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (process.env.ARENAZERO_SEED_CONFIRM !== 'YES') {
  throw new Error('Confirme a carga definindo ARENAZERO_SEED_CONFIRM=YES.');
}
if (!projectId || !/(demo|test|staging)/i.test(projectId)) {
  throw new Error('Projeto recusado. Informe um project ID contendo demo, test ou staging. Nunca execute em produção.');
}
if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore();

const sports = [
  { id: 'futebol-7', name: 'Futebol 7', playersPerTeam: 7, teams: 2, reservePercent: 20, theme: 'football', emoji: '⚽' },
  { id: 'futsal', name: 'Futsal', playersPerTeam: 5, teams: 2, reservePercent: 20, theme: 'football', emoji: '🥅' },
  { id: 'basketball', name: 'Basquete', playersPerTeam: 5, teams: 2, reservePercent: 20, theme: 'basketball', emoji: '🏀' },
  { id: 'volleyball', name: 'Vôlei', playersPerTeam: 6, teams: 2, reservePercent: 15, theme: 'volleyball', emoji: '🏐' },
  { id: 'tennis', name: 'Tênis', playersPerTeam: 1, teams: 2, reservePercent: 0, theme: 'tennis', emoji: '🎾' },
];

const arenaNames = [
  'Distrito 12 Sports', 'Quadra Norte', 'Arena Horizonte', 'Estação do Jogo',
  'Complexo Vértice', 'Arena Farol', 'Ponto de Encontro Sports',
  'Clube Linha de Fundo', 'Arena Pulsar', 'Base Central',
];
const neighborhoods = ['Centro', 'Moinhos', 'Tristeza', 'Partenon', 'Bom Fim', 'Menino Deus', 'Sarandi', 'Auxiliadora', 'Azenha', 'Petrópolis'];
const firstNames = ['Lívia','Caio','Rafaela','Davi','Marina','Enzo','Bianca','Theo','Camila','Miguel','Júlia','Arthur','Isabela','Heitor','Manuela','Lucas','Valentina','Pedro','Sofia','Gabriel','Luana','Breno','Alice','Nicolas','Helena','Samuel','Yasmin','Gustavo','Clara','Felipe','Ana','Murilo','Cecília','João','Laura','Daniel','Vitória','Matheus','Elisa','Bernardo','Bruna','André','Melissa','Diego','Nina','Eduardo','Olívia','Vitor','Lara','Ravi','Maitê','Leonardo','Esther','Tomás','Nicole','Ian','Ayla','Antônio','Catarina','Otávio'];
const surnames = ['Almeida','Barbosa','Cardoso','Duarte','Esteves','Ferreira','Gomes','Lima','Machado','Nogueira','Oliveira','Pereira','Queiroz','Ribeiro','Silva','Teixeira','Vieira','Xavier','Monteiro','Azevedo'];
const now = Timestamp.now();
const iso = new Date().toISOString();

function arenaDoc(i) {
  const id = 'demo-arena-' + String(i + 1).padStart(2, '0');
  const selectedSports = [sports[i % sports.length], sports[(i + 2) % sports.length]];
  return {
    id,
    data: {
      demoData: true, name: arenaNames[i], phone: '00000000000',
      ownerUid: 'demo-owner-' + String(i + 1).padStart(2, '0'),
      status: 'active', authMigrationVersion: 'demo-seed',
      neighborhood: neighborhoods[i], city: 'Porto Alegre', state: 'RS', country: 'BR',
      courts: [
        { id: id + '-court-a', name: selectedSports[0].name + ' · Principal', active: true },
        { id: id + '-court-b', name: selectedSports[1].name + ' · 2', active: true },
      ],
      sports: selectedSports,
      spaces: [
        { id: id + '-space-vest', name: 'Vestiário', type: 'vestiario', capacity: 20, active: true },
        { id: id + '-space-bar', name: 'Bar da Arena', type: 'bar_lancheria', capacity: 30, active: true },
        { id: id + '-space-event', name: 'Espaço de convivência', type: 'salao_eventos', capacity: 40, active: true },
      ],
      products: [
        { id: id + '-product-water', name: 'Água mineral', category: 'bebida', description: 'Garrafa 500 ml', priceCents: 400, currency: 'BRL', active: true },
        { id: id + '-product-isotonic', name: 'Bebida esportiva', category: 'bebida', description: 'Garrafa 500 ml', priceCents: 800, currency: 'BRL', active: true },
        { id: id + '-product-rental', name: 'Aluguel de colete', category: 'servico', description: 'Kit por partida', priceCents: 1500, currency: 'BRL', active: true },
      ],
      createdAt: now, updatedAt: now,
    },
  };
}

function playerDoc(i) {
  const id = 'demo-player-' + String(i + 1).padStart(3, '0');
  const name = firstNames[i] + ' ' + surnames[(i * 7) % surnames.length];
  const category = i % 2 === 0 ? 'female' : 'male';
  const xp = 180 + ((i * 347) % 5200);
  const mmr = 850 + ((i * 53) % 650);
  const matches = 2 + (i % 18);
  const wins = Math.floor(matches * (0.25 + (i % 5) * 0.12));
  const draws = i % 3;
  const losses = Math.max(0, matches - wins - draws);
  const sport = sports[i % sports.length];
  return {
    id, name, category,
    player: {
      demoData: true, name, phone: '00000000000',
      xp, mmr, matches, wins, draws, losses,
      bestPlayerCount: Math.floor(wins / 4),
      statsBySport: {
        [sport.id]: {
          xp: Math.floor(xp * 0.7), mmr: mmr + ((i % 7) - 3) * 9,
          matches: Math.max(1, matches - 1), wins: Math.max(0, wins - 1),
          draws, losses: Math.max(0, losses), bestPlayerCount: Math.floor(wins / 5),
        },
      },
      createdAt: now, updatedAt: now,
    },
    profile: {
      demoData: true, playerId: id, displayName: name,
      visibility: 'public', category,
      consentVersion: 'demo-seed-only', consentAt: now, updatedAt: now,
    },
  };
}

const arenas = Array.from({ length: 10 }, (_, i) => arenaDoc(i));
const players = Array.from({ length: 60 }, (_, i) => playerDoc(i));

function makeMatch(index) {
  const arena = arenas[index % arenas.length];
  const arenaData = arena.data;
  const sport = arenaData.sports[index % arenaData.sports.length];
  const court = arenaData.courts[index % arenaData.courts.length];
  const matchId = 'demo-match-' + String(index + 1).padStart(3, '0');
  const token = 'DEMO' + String(index + 1).padStart(6, '0');
  const isOpen = index % 7 === 6;
  const date = new Date(Date.now() + (index - 12) * 86400000).toISOString().slice(0, 10);
  const time = ['09:00','11:00','14:00','18:30','20:00'][index % 5];
  const perTeam = sport.playersPerTeam;
  const team1Score = index % 4 + 2;
  const team2Score = index % 3;
  const winner = team1Score === team2Score ? 'draw' : team1Score > team2Score ? 'team1' : 'team2';
  const participantCount = isOpen ? Math.max(2, perTeam) : perTeam * 2;
  const entries = Array.from({ length: participantCount }, (_, slot) => {
    const p = players[(index * 2 + slot) % players.length];
    const team = slot % 2 === 0 ? 'team1' : 'team2';
    const result = isOpen ? null : (winner === 'draw' ? 'draw' : winner === team ? 'win' : 'loss');
    return {
      id: matchId + '-entry-' + (slot + 1), playerId: p.id, name: p.name,
      role: slot === 0 ? 'capitao' : 'player', team,
      xp: p.player.xp, mmr: p.player.mmr, joinedAt: iso,
      xpEarned: 0, mmrDelta: 0, result, bestPlayer: !isOpen && slot === 0,
    };
  });
  const status = isOpen ? 'aberta' : 'finalizada';
  const result = isOpen ? null : {
    team1Score, team2Score, winner,
    bestPlayerId: entries[0].playerId, bestPlayerName: entries[0].name,
    xpRulesVersion: 'demo-seed', mmrRulesVersion: 'demo-seed',
    xpApplied: true, submittedAt: iso, submittedBy: 'demo-owner-' + String(index % 10 + 1).padStart(2, '0'),
  };
  const privateMatch = {
    demoData: true, token, arenaId: arena.id,
    arena: { id: arena.id, name: arenaData.name },
    sportId: sport.id, sport, courtId: court.id, court,
    date, time, captainName: entries[0].name,
    required: Math.max(2, perTeam * 2), status, players: entries,
    result, createdAt: now, updatedAt: now,
  };
  const publicPlayers = entries.map((p) => ({
    id: p.id, name: p.name, role: p.role, team: p.team,
    joinedAt: p.joinedAt, result: p.result, bestPlayer: p.bestPlayer,
  }));
  const publicMatch = {
    demoData: true, projectionVersion: 2, matchId, token,
    arena: { id: arena.id, name: arenaData.name },
    sportId: sport.id,
    sport: { id: sport.id, name: sport.name, playersPerTeam: sport.playersPerTeam, teams: 2, reservePercent: sport.reservePercent, theme: sport.theme, emoji: sport.emoji },
    courtId: court.id, court: { id: court.id, name: court.name },
    date, time, captainName: entries[0].name,
    required: Math.max(2, perTeam * 2), status,
    players: publicPlayers,
    result: result ? { team1Score: result.team1Score, team2Score: result.team2Score, winner: result.winner, bestPlayerName: result.bestPlayerName, submittedAt: iso } : null,
    createdAt: now, updatedAt: now,
  };
  return { id: matchId, token, privateMatch, publicMatch };
}
const matches = Array.from({ length: 30 }, (_, i) => makeMatch(i));

async function writeDocs(items) {
  let count = 0;
  for (let offset = 0; offset < items.length; offset += 400) {
    const chunk = items.slice(offset, offset + 400);
    const refs = chunk.map((item) => db.collection(item.collection).doc(item.id));
    const existing = await db.getAll(...refs);
    const conflict = existing.find((snap) => snap.exists && snap.data()?.demoData !== true);
    if (conflict) throw new Error('Documento existente não marcado como demo; carga interrompida sem sobrescrever: ' + conflict.ref.path);
    const batch = db.batch();
    chunk.forEach((item, index) => batch.set(refs[index], item.data, { merge: false }));
    await batch.commit();
    count += chunk.length;
  }
  return count;
}

async function main() {
  const collections = [
    { collection: 'arenas', items: arenas.map((x) => ({ id: x.id, data: x.data })) },
    { collection: 'players', items: players.map((x) => ({ id: x.id, data: x.player })) },
    { collection: 'publicPlayerProfiles', items: players.map((x) => ({ id: x.id, data: x.profile })) },
    { collection: 'matches', items: matches.map((x) => ({ id: x.id, data: x.privateMatch })) },
    { collection: 'publicMatches', items: matches.map((x) => ({ id: x.token, data: x.publicMatch })) },
  ];
  if (process.env.ARENAZERO_SEED_DELETE === 'YES') {
    let deleted = 0;
    for (const group of collections) {
      const refs = group.items.map((x) => db.collection(group.collection).doc(x.id));
      for (let i = 0; i < refs.length; i += 400) {
        const chunk = refs.slice(i, i + 400);
        const snapshots = await db.getAll(...chunk);
        const demoRefs = snapshots.filter((snap) => snap.exists && snap.data()?.demoData === true).map((snap) => snap.ref);
        if (!demoRefs.length) continue;
        const batch = db.batch();
        demoRefs.forEach((ref) => batch.delete(ref));
        await batch.commit();
        deleted += demoRefs.length;
      }
    }
    console.log('Documentos de demonstração removidos:', deleted);
  } else {
    let written = 0;
    for (const group of collections) {
      written += await writeDocs(group.items.map((x) => ({ collection: group.collection, ...x })));
    }
    console.log('Carga de demonstração concluída:', {
      arenas: arenas.length, players: players.length, matches: matches.length,
      openMatches: matches.filter((m) => m.privateMatch.status === 'aberta').length,
      finalizedMatches: matches.filter((m) => m.privateMatch.status === 'finalizada').length,
      documentsWritten: written, projectId,
    });
    console.log('Para publicar os rankings, use o botão "Atualizar rankings públicos" no painel ADM.');
  }
  await getFirestore().terminate();
}
main().catch(async (error) => {
  console.error(error);
  await getFirestore().terminate();
  process.exitCode = 1;
});
