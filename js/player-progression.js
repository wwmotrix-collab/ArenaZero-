export const PLAYER_LEVELS = Object.freeze([
  { level: 1, minXp: 0, title: 'Recruta' },
  { level: 2, minXp: 50, title: 'Presença Confirmada' },
  { level: 3, minXp: 120, title: 'Player de Lobby' },
  { level: 4, minXp: 250, title: 'Titular' },
  { level: 5, minXp: 500, title: 'Destaque da Arena' },
  { level: 6, minXp: 900, title: 'Lenda Local' },
]);

export function playerProgress(totalXp = 0) {
  const xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let current = PLAYER_LEVELS[0];
  let next = null;
  for (let i = 0; i < PLAYER_LEVELS.length; i += 1) {
    if (xp >= PLAYER_LEVELS[i].minXp) current = PLAYER_LEVELS[i];
    else { next = PLAYER_LEVELS[i]; break; }
  }
  const progressPercent = next
    ? Math.max(0, Math.min(100, ((xp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;
  return {
    xp,
    level: current.level,
    title: current.title,
    nextLevel: next?.level || current.level,
    nextTitle: next?.title || 'Nível máximo',
    xpToNext: next ? Math.max(0, next.minXp - xp) : 0,
    progressPercent: Math.round(progressPercent),
  };
}
