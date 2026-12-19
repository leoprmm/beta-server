// Progresión: XP, nivel y monedas. Solo usa repo.js (colección "stats", documento "main").
import { repo } from '../data/repo.js';

const COLLECTION = 'stats';
const DOC_ID = 'main';
export const XP_PER_LEVEL = 100;

// Recompensa por tipo de ítem de la colección "tasks".
export const REWARDS = {
  pending: { xp: 25, coins: 12 },
  reminder: { xp: 10, coins: 5 },
};

export const levelFromXp = (xp) => Math.floor(xp / XP_PER_LEVEL) + 1;

const DEFAULT_STATS = { id: DOC_ID, xp: 0, level: 1, coins: 0 };

export const rewardFor = (kind) => REWARDS[kind] ?? REWARDS.pending;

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

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Marca/desmarca un ítem de "tasks".
// Completar: suma XP/monedas y las guarda en el ítem (xpAwarded/coinsAwarded).
// Desmarcar: resta exactamente lo que se había sumado y lo regresa a pendiente.
export async function toggleComplete(item) {
  if (!item.completed) {
    const r = rewardFor(item.kind);
    const { leveledUp } = await addReward(r);
    await repo.save('tasks', {
      ...item,
      completed: true,
      xpAwarded: r.xp,
      coinsAwarded: r.coins,
      completedAt: Date.now(),
    });
    return { xp: r.xp, coins: r.coins, leveledUp, undone: false };
  }

  const xp = item.xpAwarded ?? 0;
  const coins = item.coinsAwarded ?? 0;
  if (xp || coins) await addReward({ xp: -xp, coins: -coins });
  await repo.save('tasks', { ...item, completed: false, xpAwarded: 0, coinsAwarded: 0, completedAt: null });
  return { xp: -xp, coins: -coins, leveledUp: false, undone: true };
}

// Días consecutivos (terminando hoy o ayer) con al menos un ítem completado.
export function computeStreak(tasks, now = new Date()) {
  const days = new Set(tasks.filter((t) => t.completed && t.completedAt).map((t) => ymd(new Date(t.completedAt))));
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(ymd(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
