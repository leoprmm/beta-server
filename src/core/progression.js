// Progresión: XP, nivel y monedas. Solo usa repo.js (colección "stats", documento "main").
import { repo } from '../data/repo.js';
import { toLocalYmd } from './dateUtils.js';

const COLLECTION = 'stats';
const DOC_ID = 'main';
export const XP_PER_LEVEL = 100;

// Recompensa por tipo de ítem en "todos" (con fecha vs nota rápida).
export const REWARDS = {
  dated: { xp: 25, coins: 12 },
  note: { xp: 10, coins: 5 },
};

export const levelFromXp = (xp) => Math.floor(xp / XP_PER_LEVEL) + 1;

const DEFAULT_STATS = { id: DOC_ID, xp: 0, level: 1, coins: 0 };

export const rewardForTodo = (item) => (item?.dueDate ? REWARDS.dated : REWARDS.note);

export async function getStats() {
  return (await repo.get(COLLECTION, DOC_ID)) ?? { ...DEFAULT_STATS };
}

// Cola para serializar lecturas-escrituras y no perder sumas concurrentes.
let queue = Promise.resolve();

// xp y coins pueden ser negativos (revertir); nunca bajan de 0 y el nivel se recalcula.
export function addReward({ xp = 0, coins = 0 }) {
  const run = queue.then(async () => {
    const before = await getStats();
    const nextXp = Math.max(0, before.xp + xp);
    const after = await repo.save(COLLECTION, {
      ...before,
      id: DOC_ID,
      xp: nextXp,
      level: levelFromXp(nextXp),
      coins: Math.max(0, before.coins + coins),
    });
    return { stats: after, leveledUp: after.level > before.level };
  });
  queue = run.catch(() => {});
  return run;
}

export function subscribeStats(fn) {
  return repo.subscribe(COLLECTION, (docs) => {
    fn(docs.find((d) => d.id === DOC_ID) ?? { ...DEFAULT_STATS });
  });
}

// Calcula el monto exacto a revertir de un todo que ya otorgó recompensa.
export function awardedAmountOf(item) {
  if (!item?.xpAwarded) return { xp: 0, coins: 0 };
  const base = rewardForTodo(item);
  return {
    xp: typeof item.rewardedXp === 'number' && item.rewardedXp > 0 ? item.rewardedXp : base.xp,
    coins: typeof item.rewardedCoins === 'number' && item.rewardedCoins > 0 ? item.rewardedCoins : base.coins,
  };
}

// Días consecutivos (terminando hoy o ayer en hora local) con al menos un todo completado.
export function computeStreak(todos, now = new Date()) {
  const days = new Set(
    todos
      .filter((t) => t.done && t.completedAt)
      .map((t) => toLocalYmd(new Date(t.completedAt))),
  );
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(toLocalYmd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(toLocalYmd(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
