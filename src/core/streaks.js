// Cálculo puro de rachas diarias (Streaks) en hora local (nunca toISOString).
// Solo debe invocarse después de hidratar el perfil del usuario desde Firestore.
import { addDaysYmd, normalizeDueDate, todayYmd } from './dateUtils.js';

// Intervalo mínimo para refrescar lastSeenAt el mismo día sin escrituras en bucle.
const LAST_SEEN_REFRESH_MS = 5 * 60 * 1000;

// Patch de racha/última conexión para users/{uid}, listo para repo.updateProfileAtomic.
// Devuelve { next, patch }: `next` es el cálculo completo y `patch` es null si no hay nada que escribir.
// lastSeenAt es monótono: un dispositivo con reloj atrasado nunca hace retroceder la última conexión.
export function buildStreakPatch(current, now = new Date()) {
  const next = computeDailyStreak(current ?? {}, now);
  if (!next.changed) return { next, patch: null };
  return {
    next,
    patch: {
      streakCurrent: next.streakCurrent,
      streakBest: next.streakBest,
      lastActiveDate: next.lastActiveDate,
      lastSeenAt: Math.max(next.lastSeenAt, Number(current?.lastSeenAt) || 0),
    },
  };
}

export function computeDailyStreak(profile = {}, now = new Date()) {
  const today = todayYmd(now);
  const yesterday = addDaysYmd(today, -1);
  const nowTs = now.getTime();

  const prevCurrent = Math.max(0, Math.floor(Number(profile?.streakCurrent) || 0));
  const prevBest = Math.max(0, Math.floor(Number(profile?.streakBest) || 0));
  const prevDate = normalizeDueDate(profile?.lastActiveDate);
  const prevSeenAt = typeof profile?.lastSeenAt === 'number' && Number.isFinite(profile.lastSeenAt)
    ? profile.lastSeenAt
    : 0;

  // Mismo día: conserva la racha actual y evita escrituras redundantes en bucle.
  if (prevDate === today) {
    const streakCurrent = Math.max(1, prevCurrent);
    const streakBest = Math.max(prevBest, streakCurrent);
    const shouldTouchSeen = !prevSeenAt || nowTs - prevSeenAt >= LAST_SEEN_REFRESH_MS;
    const needsRepair = streakCurrent !== prevCurrent || streakBest !== prevBest;
    return {
      streakCurrent,
      streakBest,
      lastActiveDate: today,
      lastSeenAt: shouldTouchSeen ? nowTs : prevSeenAt,
      changed: shouldTouchSeen || needsRepair,
    };
  }

  // Día consecutivo: incrementa racha y actualiza récord.
  if (prevDate === yesterday) {
    const streakCurrent = Math.max(1, prevCurrent + 1);
    const streakBest = Math.max(prevBest, streakCurrent);
    return {
      streakCurrent,
      streakBest,
      lastActiveDate: today,
      lastSeenAt: nowTs,
      changed: true,
    };
  }

  // Primera vez o racha rota (anterior a ayer): reinicia racha actual a 1 conservando récord.
  const streakCurrent = 1;
  const streakBest = Math.max(prevBest, 1);
  return {
    streakCurrent,
    streakBest,
    lastActiveDate: today,
    lastSeenAt: nowTs,
    changed: true,
  };
}
