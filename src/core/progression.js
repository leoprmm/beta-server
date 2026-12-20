// Progresión: XP, nivel y monedas con actualización optimista.
// Solo usa repo.js (colección "stats", documento "main").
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

let cachedStats = { ...DEFAULT_STATS };
let statsUnsub = null;
const statsListeners = new Set();
let pendingWrites = 0;

// Cola para serializar escrituras en Firestore y no perder sumas concurrentes.
let queue = Promise.resolve();

function normalizeStats(doc) {
  const xp = Math.max(0, Number(doc?.xp) || 0);
  const coins = Math.max(0, Number(doc?.coins) || 0);
  return {
    id: DOC_ID,
    xp,
    level: levelFromXp(xp),
    coins,
  };
}

function emitStats() {
  const snapshot = { ...cachedStats };
  statsListeners.forEach((fn) => fn(snapshot));
}

export function startStatsStore() {
  if (statsUnsub) return;
  statsUnsub = repo.subscribe(COLLECTION, (docs) => {
    if (pendingWrites > 0) return;
    cachedStats = normalizeStats(docs.find((d) => d.id === DOC_ID));
    emitStats();
  });
}

export async function initStatsStore() {
  try {
    const doc = await repo.get(COLLECTION, DOC_ID);
    cachedStats = normalizeStats(doc);
  } catch (err) {
    console.error('[progression] error al cargar stats iniciales:', err);
    cachedStats = { ...DEFAULT_STATS };
  }
  startStatsStore();
  emitStats();
  return { ...cachedStats };
}

export function stopStatsStore() {
  statsUnsub?.();
  statsUnsub = null;
  cachedStats = { ...DEFAULT_STATS };
  pendingWrites = 0;
  emitStats();
}

export function getCachedStats() {
  return { ...cachedStats };
}

export const rewardForTodo = (item) => (item?.dueDate ? REWARDS.dated : REWARDS.note);

export async function getStats() {
  if (statsUnsub) return { ...cachedStats };
  return normalizeStats(await repo.get(COLLECTION, DOC_ID));
}

// Reinicia únicamente al usuario activo a Nivel 1 (xp: 0, coins: 0) y persiste en Firestore/local.
export async function resetStatsToLevel1() {
  const next = { ...DEFAULT_STATS };
  cachedStats = next;
  emitStats();

  pendingWrites++;
  const persisted = queue.then(async () => {
    try {
      const saved = await repo.save(COLLECTION, { ...DEFAULT_STATS });
      cachedStats = normalizeStats(saved);
      emitStats();
      return { ...cachedStats };
    } finally {
      pendingWrites = Math.max(0, pendingWrites - 1);
    }
  });
  queue = persisted.catch(() => {});
  return persisted;
}

// Aplica delta de XP/monedas en memoria de inmediato y persiste en cola con rollback en error.
export function applyRewardOptimistic({ xp = 0, coins = 0 }) {
  const before = { ...cachedStats };
  const nextXp = Math.max(0, before.xp + xp);
  const nextCoins = Math.max(0, before.coins + coins);
  const next = {
    id: DOC_ID,
    xp: nextXp,
    level: levelFromXp(nextXp),
    coins: nextCoins,
  };
  const leveledUp = next.level > before.level;

  cachedStats = next;
  emitStats();

  pendingWrites++;
  const persisted = queue.then(async () => {
    try {
      const remote = normalizeStats(await repo.get(COLLECTION, DOC_ID));
      const targetXp = Math.max(0, remote.xp + xp);
      const targetCoins = Math.max(0, remote.coins + coins);
      const saved = await repo.save(COLLECTION, {
        ...remote,
        id: DOC_ID,
        xp: targetXp,
        level: levelFromXp(targetXp),
        coins: targetCoins,
      });
      return normalizeStats(saved);
    } catch (err) {
      console.error('[progression] error al guardar stats, revirtiendo:', err);
      const rolledXp = Math.max(0, cachedStats.xp - xp);
      const rolledCoins = Math.max(0, cachedStats.coins - coins);
      cachedStats = {
        id: DOC_ID,
        xp: rolledXp,
        level: levelFromXp(rolledXp),
        coins: rolledCoins,
      };
      emitStats();
      throw err;
    } finally {
      pendingWrites = Math.max(0, pendingWrites - 1);
    }
  });
  queue = persisted.catch(() => {});

  return { stats: next, leveledUp, persisted };
}

// Mantiene compatibilidad async directa.
export async function addReward({ xp = 0, coins = 0 }) {
  const { leveledUp, persisted } = applyRewardOptimistic({ xp, coins });
  const stats = await persisted;
  return { stats, leveledUp };
}

export function subscribeStats(fn) {
  startStatsStore();
  statsListeners.add(fn);
  fn({ ...cachedStats });
  return () => {
    statsListeners.delete(fn);
  };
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
