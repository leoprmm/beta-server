// Normalización y consolidación de perfiles para Track (lógica pura, sin DOM ni Firestore).
// Regla: una sola entrada por persona. Primero se une por uid (clave del perfil en users/{uid}) y,
// si dos uids distintos comparten el mismo correo, se unen también (misma persona con más de un doc).
import { normalizeDueDate, toLocalYmd } from '../../core/dateUtils.js';
import { levelFromXp } from '../../core/progression.js';

const toCount = (v) => Math.max(0, Math.floor(Number(v) || 0));
const toTs = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function normalizeUserRow(raw, today) {
  const xp = toCount(raw?.xp);
  const computedLevel = levelFromXp(xp);
  const storedLevel = Math.max(1, toCount(raw?.level));
  const level = Math.max(computedLevel, xp === 0 ? storedLevel : computedLevel);
  const streakCurrent = toCount(raw?.streakCurrent);
  const streakBest = Math.max(streakCurrent, toCount(raw?.streakBest));
  const lastActiveDate = normalizeDueDate(raw?.lastActiveDate);
  const lastSeenAt = toTs(raw?.lastSeenAt) || toTs(raw?.updatedAt);
  const activeToday =
    lastActiveDate === today || (lastSeenAt > 0 && toLocalYmd(new Date(lastSeenAt)) === today);
  const enabledCount = Array.isArray(raw?.enabledModules) ? raw.enabledModules.length : 3;
  const email = String(raw?.email || '').trim();
  const username = String(raw?.username || raw?.displayName || 'sin_usuario').trim();
  const usernameLower = String(raw?.usernameLower || username).trim().toLowerCase().replace(/^@/, '');

  return {
    uid: String(raw?.uid || raw?.id || ''),
    username,
    usernameLower,
    displayName: String(raw?.displayName || '').trim(),
    email,
    isAdmin: raw?.role === 'admin' || raw?.isAdmin === true,
    xp,
    level,
    streakCurrent,
    streakBest,
    lastActiveDate,
    lastSeenAt,
    activeToday,
    enabledCount,
    uids: new Set(raw?.uid || raw?.id ? [String(raw.uid || raw.id)] : []),
  };
}

// Más reciente primero: última conexión, luego XP, luego uid (orden estable y determinista).
const byFreshness = (a, b) =>
  b.lastSeenAt - a.lastSeenAt || b.xp - a.xp || a.uid.localeCompare(b.uid);

// Une varias filas de la misma persona en una sola. Los acumulados nunca retroceden (máximo);
// la racha actual viene de la fila con actividad más reciente; la identidad, de la más fresca.
function mergeGroup(group, currentUid = '') {
  if (group.length === 1) return group[0];

  const sorted = [...group].sort((a, b) =>
    (b.uid === currentUid) - (a.uid === currentUid) ||
    Number(Boolean(b.email?.includes('@'))) - Number(Boolean(a.email?.includes('@'))) ||
    Number(Boolean(b.isAdmin)) - Number(Boolean(a.isAdmin)) ||
    byFreshness(a, b),
  );
  const primary = sorted[0];
  const max = (pick) => Math.max(...group.map(pick));

  // Racha actual: la de la fila con lastActiveDate más reciente (YYYY-MM-DD ordena lexicográficamente).
  const streakRow = [...group].sort(
    (a, b) =>
      String(b.lastActiveDate ?? '').localeCompare(String(a.lastActiveDate ?? '')) ||
      b.streakCurrent - a.streakCurrent,
  )[0];
  const streakCurrent = streakRow.streakCurrent;

  const xp = max((r) => r.xp);
  return {
    uid: primary.uid || sorted.find((r) => r.uid)?.uid || '',
    username: primary.username,
    usernameLower: primary.usernameLower || String(primary.username).trim().toLowerCase().replace(/^@/, ''),
    displayName: primary.displayName || primary.username,
    email: primary.email || sorted.find((r) => r.email)?.email || '',
    isAdmin: group.some((r) => r.isAdmin),
    xp,
    level: Math.max(max((r) => r.level), levelFromXp(xp)),
    streakCurrent,
    streakBest: Math.max(max((r) => r.streakBest), streakCurrent),
    lastActiveDate: streakRow.lastActiveDate,
    lastSeenAt: max((r) => r.lastSeenAt),
    activeToday: group.some((r) => r.activeToday),
    enabledCount: max((r) => r.enabledCount),
    uids: new Set(group.flatMap((r) => [...r.uids])),
  };
}

function groupBy(rows, keyOf) {
  const map = new Map();
  rows.forEach((row, i) => {
    const key = keyOf(row) ?? `__solo:${i}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  });
  return [...map.values()];
}

// rows: filas ya normalizadas con normalizeUserRow. Devuelve una fila por persona, con `accounts`
// (cuántos uids distintos se unieron; >1 solo si hay cuentas duplicadas de la misma persona).
export function consolidateProfiles(rows, currentUid = '') {
  const list = Array.isArray(rows) ? rows : [];

  // 1) Por uid: nunca puede haber dos fichas del mismo perfil.
  const byUid = groupBy(list, (r) => r.uid || null).map((group) => mergeGroup(group, currentUid));

  // 2) Por correo (sin distinguir mayúsculas): uids distintos con el mismo correo son la misma persona.
  const byEmail = groupBy(byUid, (r) => r.email.toLowerCase() || null).map((group) => mergeGroup(group, currentUid));

  // 3) Sin correo, o como respaldo con nombre coincidente, agrupa por username/displayName normalizados.
  const byName = groupBy(byEmail, (r) => {
    const name = String(r.usernameLower || r.displayName || r.username || '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    return name && name !== 'sin_usuario' ? name : null;
  }).map((group) => mergeGroup(group, currentUid));

  return byName.map((r) => ({ ...r, accounts: Math.max(1, r.uids.size) }));
}

// Números compactos para cuadritos pequeños: 9 999 → "9999", 12 480 → "12.5k", 1 200 000 → "1.2M".
export function formatCompactNumber(n) {
  const v = toCount(n);
  if (v < 10000) return String(v);
  const trim = (x) => x.toFixed(1).replace(/\.0$/, '');
  if (v < 1000000) return `${trim(v / 1000)}k`;
  return `${trim(v / 1000000)}M`;
}
