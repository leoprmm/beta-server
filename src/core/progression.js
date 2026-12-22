// Progresión: XP y nivel con actualización optimista.
// Fuente única de verdad: documento users/{uid} en Firestore (vía repo.js).
// Incluye bandera profileHydrated para impedir escrituras de defaults antes de hidratar Firestore.
import { repo } from '../data/repo.js';
import { toLocalYmd } from './dateUtils.js';

const LEGACY_COLLECTION = 'stats';
const LEGACY_DOC_ID = 'main';
export const XP_PER_LEVEL = 100;

// Recompensa por tipo de ítem (con fecha vs nota/entrada rápida).
export const REWARDS = {
  dated: { xp: 25 },
  note: { xp: 10 },
};

export const levelFromXp = (xp) => Math.floor(xp / XP_PER_LEVEL) + 1;

const DEFAULT_STATS = { xp: 0, level: 1, streakCurrent: 0, streakBest: 0 };

let cachedStats = { ...DEFAULT_STATS };
let profileHydrated = false;
let profileUnsub = null;
const statsListeners = new Set();
let pendingWrites = 0;

// Cola para serializar escrituras en Firestore y no perder sumas concurrentes.
let queue = Promise.resolve();

export function isProfileHydrated() {
  return profileHydrated;
}

function hasProgressionFields(doc) {
  return (
    doc != null &&
    (typeof doc.xp === 'number' || typeof doc.level === 'number')
  );
}

function normalizeStats(doc) {
  const xp = Math.max(0, Math.floor(Number(doc?.xp) || 0));
  const computedLevel = levelFromXp(xp);
  const storedLevel = Math.max(1, Math.floor(Number(doc?.level) || 1));
  return {
    xp,
    level: Math.max(computedLevel, xp === 0 ? storedLevel : computedLevel),
    streakCurrent: Math.max(0, Math.floor(Number(doc?.streakCurrent) || 0)),
    streakBest: Math.max(0, Math.floor(Number(doc?.streakBest) || 0)),
  };
}

function emitStats() {
  const snapshot = { ...cachedStats };
  statsListeners.forEach((fn) => fn(snapshot));
}

export function startStatsStore() {
  if (profileUnsub) return;
  profileUnsub = repo.subscribeProfile((profileDoc, meta = {}) => {
    if (pendingWrites > 0) return;
    if (!profileDoc) {
      // Nunca pisar con defaults si viene de una caché vacía o incompleta.
      if (!meta.fromCache) profileHydrated = true;
      return;
    }
    if (!meta.fromCache) profileHydrated = true;
    if (!hasProgressionFields(profileDoc)) return;
    const next = normalizeStats(profileDoc);
    if (
      next.xp !== cachedStats.xp ||
      next.level !== cachedStats.level ||
      next.streakCurrent !== cachedStats.streakCurrent ||
      next.streakBest !== cachedStats.streakBest
    ) {
      cachedStats = next;
      emitStats();
    }
  });
}

// Hidrata la progresión desde users/{uid} (y migra una única vez desde stats/main si existía).
// Jamás escribe { xp: 0, level: 1 } en Firestore si no hay datos previos.
export async function initStatsStore(hydratedResult = null) {
  profileHydrated = false;
  try {
    const res = hydratedResult ?? (await repo.getProfileFromServer());
    const profileDoc = res?.data ?? null;
    const fromServer = Boolean(res?.fromServer);

    if (hasProgressionFields(profileDoc)) {
      cachedStats = normalizeStats(profileDoc);
      profileHydrated = true;
    } else {
      // Migración única y segura desde el documento legado users/{uid}/stats/main.
      const legacy = await repo.getFromServer(LEGACY_COLLECTION, LEGACY_DOC_ID).catch(() => null);
      if (legacy && Number(legacy.xp) > 0) {
        const migrated = normalizeStats(legacy);
        cachedStats = migrated;
        profileHydrated = true;
        await repo
          .saveProfile({
            xp: migrated.xp,
            level: migrated.level,
          })
          .catch((err) => {
            console.error('[progression] error al migrar stats a users/{uid}:', err);
          });
      } else {
        cachedStats = { ...DEFAULT_STATS };
        // Solo marcamos hidratado si confirmamos lectura real del servidor o perfil existente.
        profileHydrated = fromServer || Boolean(profileDoc);
      }
    }
  } catch (err) {
    console.error('[progression] error al hidratar progresión:', err);
    cachedStats = { ...DEFAULT_STATS };
    profileHydrated = false;
  }

  startStatsStore();
  emitStats();
  return { ...cachedStats };
}

export function stopStatsStore() {
  profileUnsub?.();
  profileUnsub = null;
  cachedStats = { ...DEFAULT_STATS };
  profileHydrated = false;
  pendingWrites = 0;
  emitStats();
}

export function getCachedStats() {
  return { ...cachedStats };
}

export const rewardForTodo = (item) => (item?.dueDate ? REWARDS.dated : REWARDS.note);

export async function getStats() {
  if (profileUnsub && profileHydrated) return { ...cachedStats };
  const res = await repo.getProfileFromServer();
  return hasProgressionFields(res?.data) ? normalizeStats(res.data) : { ...cachedStats };
}

// Reinicia únicamente al usuario activo a Nivel 1 (xp: 0) para pruebas manuales.
export async function resetStatsToLevel1() {
  const next = { ...DEFAULT_STATS };
  cachedStats = next;
  profileHydrated = true;
  emitStats();

  pendingWrites++;
  const persisted = queue.then(async () => {
    try {
      await repo.saveProfile({ xp: 0, level: 1 });
      await repo
        .save(LEGACY_COLLECTION, { id: LEGACY_DOC_ID, xp: 0, level: 1 })
        .catch(() => {});
      cachedStats = { ...DEFAULT_STATS };
      emitStats();
      return { ...cachedStats };
    } finally {
      pendingWrites = Math.max(0, pendingWrites - 1);
    }
  });
  queue = persisted.catch(() => {});
  return persisted;
}

// Aplica delta de XP en memoria al instante y persiste con transacción atómica en users/{uid}.
export function applyRewardOptimistic({ xp = 0 }) {
  const before = { ...cachedStats };
  const nextXp = Math.max(0, before.xp + xp);
  const next = {
    xp: nextXp,
    level: levelFromXp(nextXp),
    streakCurrent: before.streakCurrent,
    streakBest: before.streakBest,
  };
  const leveledUp = next.level > before.level;

  cachedStats = next;
  emitStats();
  if (xp > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('lighter:xp-gained', { detail: { xp } }));
  }

  pendingWrites++;
  const persisted = queue.then(async () => {
    try {
      const saved = await repo.applyProgressionDelta({
        xpDelta: xp,
        xpPerLevel: XP_PER_LEVEL,
      });
      const synced = normalizeStats(saved);
      cachedStats = synced;
      profileHydrated = true;
      emitStats();
      return synced;
    } catch (err) {
      console.error('[progression] error al guardar stats, revirtiendo:', err);
      const rolledXp = Math.max(0, cachedStats.xp - xp);
      cachedStats = {
        xp: rolledXp,
        level: levelFromXp(rolledXp),
        streakCurrent: before.streakCurrent,
        streakBest: before.streakBest,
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
export async function addReward({ xp = 0 }) {
  const { leveledUp, persisted } = applyRewardOptimistic({ xp });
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

// Calcula el monto exacto a revertir de un ítem que ya otorgó recompensa.
export function awardedAmountOf(item) {
  if (!item?.xpAwarded) return { xp: 0 };
  const base = rewardForTodo(item);
  return {
    xp: typeof item.rewardedXp === 'number' && item.rewardedXp > 0 ? item.rewardedXp : base.xp,
  };
}

export function spendXp(amount) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (!cost) return applyRewardOptimistic({ xp: 0 });
  return applyRewardOptimistic({ xp: -cost });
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
