// Preferencias de módulos activos y desbloqueados por nivel/acceso.
// Persisten vía repo.js en settings/modules (users/{uid}/settings).
import {
  getDefaultEnabledIds,
  getModuleConfig,
  hasModule,
  isModuleLocked,
  listIds,
} from '../registry.js';
import { canAccessModule } from './access.js';

const COLLECTION = 'settings';
const DOC_ID = 'modules';

// Módulo de inicio: siempre activo para garantizar al menos una pantalla.
export const PROTECTED_ID = 'home';

// Quita ids desconocidos, respeta permisos de categoría y bloqueos por nivel, fuerza 'home' y ordena.
export function sanitize(ids, { level = null, user = null, unlocked = null } = {}) {
  const permanent = new Set(Array.isArray(unlocked) ? unlocked : []);
  const valid = (Array.isArray(ids) ? ids : []).filter((id) => {
    if (!hasModule(id)) return false;
    if (level !== null && !permanent.has(id) && isModuleLocked(id, level)) return false;
    if (user && !canAccessModule(user, getModuleConfig(id))) return false;
    return true;
  });
  const set = new Set(valid);
  set.add(PROTECTED_ID);
  return listIds().filter((id) => set.has(id));
}

export function sanitizeUnlocked(ids) {
  const set = new Set((Array.isArray(ids) ? ids : []).filter(hasModule));
  return listIds().filter((id) => set.has(id));
}

export async function loadModulesPrefs(
  repo,
  defaults = getDefaultEnabledIds(),
  { level = null, user = null, profileDoc = null, hydrated = true } = {},
) {
  const doc = await (repo.getFromServer
    ? repo.getFromServer(COLLECTION, DOC_ID)
    : repo.get(COLLECTION, DOC_ID)
  ).catch(() => null);

  const rawEnabled = Array.isArray(doc?.enabled)
    ? doc.enabled
    : Array.isArray(profileDoc?.enabledModules)
      ? profileDoc.enabledModules
      : null;

  // Unión de unlockedModules desde users/{uid} y settings/modules para no perder desbloqueos previos.
  const unlocked = sanitizeUnlocked([
    ...(Array.isArray(profileDoc?.unlockedModules) ? profileDoc.unlockedModules : []),
    ...(Array.isArray(doc?.unlocked) ? doc.unlocked : []),
  ]);

  if (!Array.isArray(rawEnabled)) {
    const enabled = sanitize(defaults, { level, user });
    if (hydrated && repo.saveProfile) {
      await repo.saveProfile({ enabledModules: enabled, unlockedModules: unlocked }).catch(() => {});
    }
    return { enabled, unlocked };
  }

  const hasStale = rawEnabled.some((id) => !hasModule(id));
  const merged = hasStale ? [...rawEnabled, ...defaults] : rawEnabled;
  // Si aún no se hidrató el nivel desde Firestore, no recortar módulos por nivel para evitar pérdida.
  const enabled = sanitize(merged, { level: hydrated ? level : null, user, unlocked });

  const profileUnlocked = sanitizeUnlocked(profileDoc?.unlockedModules);
  const profileEnabled = Array.isArray(profileDoc?.enabledModules) ? profileDoc.enabledModules : [];
  const profileOutOfSync =
    profileUnlocked.length !== unlocked.length ||
    profileUnlocked.some((id, i) => unlocked[i] !== id) ||
    profileEnabled.length !== enabled.length ||
    profileEnabled.some((id, i) => enabled[i] !== id);

  const settingsChanged =
    hasStale ||
    enabled.length !== rawEnabled.length ||
    enabled.some((id, i) => rawEnabled[i] !== id) ||
    !Array.isArray(doc?.unlocked) ||
    doc.unlocked.length !== unlocked.length;

  if (hydrated && settingsChanged) {
    await repo.save(COLLECTION, { id: DOC_ID, enabled, unlocked });
  }
  if (hydrated && profileOutOfSync && repo.saveProfile) {
    await repo
      .saveProfile({ enabledModules: enabled, unlockedModules: unlocked })
      .catch(() => {});
  }

  return { enabled, unlocked };
}

export async function saveModulesPrefs(
  repo,
  { enabled, unlocked },
  { level = null, user = null } = {},
) {
  const nextEnabled = sanitize(enabled, { level, user, unlocked });
  const nextUnlocked = sanitizeUnlocked(unlocked);
  await Promise.all([
    repo.save(COLLECTION, {
      id: DOC_ID,
      enabled: nextEnabled,
      unlocked: nextUnlocked,
    }),
    repo.saveProfile
      ? repo.saveProfile({
          enabledModules: nextEnabled,
          unlockedModules: nextUnlocked,
        })
      : Promise.resolve(),
  ]);
  return { enabled: nextEnabled, unlocked: nextUnlocked };
}

export async function loadEnabledModules(repo, defaults, opts) {
  const { enabled } = await loadModulesPrefs(repo, defaults, opts);
  return enabled;
}

export async function saveEnabledModules(repo, ids, opts) {
  const prev = await repo.get(COLLECTION, DOC_ID);
  const { enabled } = await saveModulesPrefs(
    repo,
    { enabled: ids, unlocked: prev?.unlocked ?? [] },
    opts,
  );
  return enabled;
}
