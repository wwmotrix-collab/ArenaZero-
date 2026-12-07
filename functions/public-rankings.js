const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!getApps().length) initializeApp();
const db = getFirestore();

function numeric(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function ranked(items, key, limit = 100) {
  return items.sort((a, b) => numeric(b[key]) - numeric(a[key]) || numeric(b.mmr) - numeric(a.mmr))
    .slice(0, limit)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

async function buildPublicRankingsSnapshot() {
  const [profileSnap, matchesSnap] = await Promise.all([
    db.collection('publicPlayerProfiles').where('visibility', '==', 'public').limit(500).get(),
    db.collection('matches').where('status', '==', 'finalizada').limit(2000).get(),
  ]);

  const publicPlayers = await Promise.all(profileSnap.docs.map(async (profileDoc) => {
    const playerSnap = await db.collection('players').doc(profileDoc.id).get();
    if (!playerSnap.exists) return null;
    const profile = profileDoc.data();
    const player = playerSnap.data();
    const statsBySport = player.statsBySport || {};
    const sportStats = {};
    for (const [sportId, stats] of Object.entries(statsBySport)) {
      sportStats[sportId] = {
        xp: numeric(stats.xp),
        mmr: numeric(stats.mmr, 1000),
        matches: numeric(stats.matches),
        wins: numeric(stats.wins),
        draws: numeric(stats.draws),
        losses: numeric(stats.losses),
      };
    }
    return {
      playerId: profileDoc.id,
      displayName: String(profile.displayName || 'Player').slice(0, 40),
      category: profile.category || 'unspecified',
      xp: numeric(player.xp),
      mmr: numeric(player.mmr, 1000),
      matches: numeric(player.matches),
      wins: numeric(player.wins),
      draws: numeric(player.draws),
      losses: numeric(player.losses),
      statsBySport: sportStats,
    };
  }));
  const players = publicPlayers.filter(Boolean);
  const playersBySport = {};
  const playersBySportCategory = { female: {}, male: {} };
  for (const player of players) {
    for (const [sportId, stats] of Object.entries(player.statsBySport)) {
      if (!playersBySport[sportId]) playersBySport[sportId] = [];
      const row = {
        playerId: player.playerId,
        displayName: player.displayName,
        category: player.category,
        xp: stats.xp,
        mmr: stats.mmr,
        matches: stats.matches,
        wins: stats.wins,
        draws: stats.draws,
        losses: stats.losses,
        sportName: null,
      };
      playersBySport[sportId].push(row);
      if (player.category === 'female' || player.category === 'male') {
        if (!playersBySportCategory[player.category][sportId]) playersBySportCategory[player.category][sportId] = [];
        playersBySportCategory[player.category][sportId].push(row);
      }
    }
  }

  const arenaAgg = new Map();
  const sportAgg = new Map();
  for (const matchDoc of matchesSnap.docs) {
    const match = matchDoc.data();
    const playerIds = [...new Set((Array.isArray(match.players) ? match.players : [])
      .map((p) => String(p?.playerId || '')).filter(Boolean))];
    if (match.arenaId) {
      const item = arenaAgg.get(match.arenaId) || { arenaId: match.arenaId, completedMatches: 0, activePlayerIds: new Set() };
      item.completedMatches += 1;
      playerIds.forEach((id) => item.activePlayerIds.add(id));
      arenaAgg.set(match.arenaId, item);
    }
    if (match.sportId) {
      const item = sportAgg.get(match.sportId) || {
        sportId: match.sportId,
        name: String(match.sport?.name || match.sportId).slice(0, 60),
        completedMatches: 0,
        activePlayerIds: new Set(),
        activeArenaIds: new Set(),
      };
      item.completedMatches += 1;
      playerIds.forEach((id) => item.activePlayerIds.add(id));
      if (match.arenaId) item.activeArenaIds.add(match.arenaId);
      sportAgg.set(match.sportId, item);
    }
  }

  const arenaRows = await Promise.all([...arenaAgg.values()].map(async (item) => {
    const arenaSnap = await db.collection('arenas').doc(item.arenaId).get();
    return {
      arenaId: item.arenaId,
      name: String(arenaSnap.exists ? arenaSnap.data().name || 'Arena' : 'Arena').slice(0, 80),
      completedMatches: item.completedMatches,
      activePlayers: item.activePlayerIds.size,
    };
  }));
  const sportRows = [...sportAgg.values()].map((item) => ({
    sportId: item.sportId,
    name: item.name,
    completedMatches: item.completedMatches,
    activePlayers: item.activePlayerIds.size,
    activeArenas: item.activeArenaIds.size,
  }));

  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    playerCount: players.length,
    arenaCount: arenaRows.length,
    sportCount: sportRows.length,
    playersByXp: ranked(players.map(({ statsBySport, ...item }) => item), 'xp'),
    playersByMmr: ranked(players.map(({ statsBySport, ...item }) => item), 'mmr'),
    playersByCategory: {
      female: ranked(players.filter((p) => p.category === 'female').map(({ statsBySport, ...item }) => item), 'mmr'),
      male: ranked(players.filter((p) => p.category === 'male').map(({ statsBySport, ...item }) => item), 'mmr'),
    },
    playersBySport: Object.fromEntries(Object.entries(playersBySport).map(([sportId, items]) => [
      sportId, ranked(items.map((item) => ({ ...item, sportName: sportAgg.get(sportId)?.name || sportId })), 'mmr'),
    ])),
    playersBySportCategory: Object.fromEntries(Object.entries(playersBySportCategory).map(([category, bySport]) => [
      category, Object.fromEntries(Object.entries(bySport).map(([sportId, items]) => [
        sportId, ranked(items.map((item) => ({ ...item, sportName: sportAgg.get(sportId)?.name || sportId })), 'mmr'),
      ])),
    ])),
    arenasByActivity: ranked(arenaRows, 'completedMatches'),
    sportsByActivity: ranked(sportRows, 'completedMatches'),
    sourceLimits: { publicPlayers: 500, completedMatches: 2000 },
    updatedAt: FieldValue.serverTimestamp(),
  };

  await db.collection('publicRankings').doc('current').set(snapshot);
  return { generatedAt: snapshot.generatedAt, playerCount: snapshot.playerCount, arenaCount: snapshot.arenaCount, sportCount: snapshot.sportCount };
}

exports.refreshPublicRankings = onSchedule({
  schedule: 'every 24 hours',
  timeZone: 'America/Sao_Paulo',
  region: 'southamerica-east1',
}, buildPublicRankingsSnapshot);

exports.rebuildPublicRankings = onCall({ region: 'southamerica-east1' }, async (request) => {
  if (!request.auth || request.auth.token.platform_admin !== true) {
    throw new HttpsError('permission-denied', 'Somente o administrador global pode republicar os rankings.');
  }
  return buildPublicRankingsSnapshot();
});
