// Progresión: XP, nivel y monedas. Solo usa repo.js (colección "stats", documento "main").
import { repo } from '../data/repo.js';

const COLLECTION = 'stats';
const DOC_ID = 'main';
export const XP_PER_LEVEL = 100;

export const REWARDS = {
  baja: { xp: 10, coins: 5 },
  media: { xp: 25, coins: 12 },
  alta: { xp: 50, coins: 25 },
};

// Recompensa por completar un bloque/rutina de la semana (una vez por semana y bloque).
export const BLOCK_REWARD = { xp: 15, coins: 8 };

export const levelFromXp = (xp) => Math.floor(xp / XP_PER_LEVEL) + 1;

const DEFAULT_STATS = { id: DOC_ID, xp: 0, level: 1, coins: 0 };

export const rewardFor = (priority) => REWARDS[priority] ?? REWARDS.media;

export async function getStats() {
  return (await repo.get(COLLECTION, DOC_ID)) ?? { ...DEFAULT_STATS };
}

// Cola para serializar lecturas-escrituras y no perder sumas concurrentes.
let queue = Promise.resolve();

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

// ---- Helpers compartidos (usados por Home; Task y Week tienen su propia lógica equivalente) ----
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function currentWeekKey(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d); // lunes de la semana
}

// Completa una tarea y otorga recompensa solo la primera vez.
export async function completeTask(task) {
  const reward = rewardFor(task.priority);
  await repo.save('tasks', { ...task, status: 'done', completedAt: Date.now(), rewarded: true });
  if (task.rewarded) return null;
  const { leveledUp } = await addReward(reward);
  return { ...reward, leveledUp };
}

// Completa un bloque de Week para la semana actual (recompensa una vez por semana).
export async function completeBlock(block) {
  const wk = currentWeekKey();
  await repo.save('week', { ...block, doneWeek: wk, rewardedWeek: wk });
  if (block.rewardedWeek === wk) return null;
  const { leveledUp } = await addReward(BLOCK_REWARD);
  return { ...BLOCK_REWARD, leveledUp };
}

// Días consecutivos (terminando hoy o ayer) con al menos una tarea completada.
export function computeStreak(tasks, now = new Date()) {
  const days = new Set(tasks.filter((t) => t.completedAt).map((t) => ymd(new Date(t.completedAt))));
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(ymd(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
