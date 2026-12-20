// Preferencias de módulos activos y desbloqueados por nivel.
// Persisten vía repo.js en settings/modules (users/{uid}/settings).
import { getDefaultEnabledIds, hasModule, isModuleLocked, listIds } from '../registry.js';

const COLLECTION = 'settings';
const DOC_ID = 'modules';

// Módulo de inicio: siempre activo para garantizar al menos una pantalla.
export const PROTECTED_ID = 'home';

// Quita ids desconocidos, respeta bloqueos por nivel, fuerza 'home' y ordena según el registro.
export function sanitize(ids, { level = null } = {}) {
  const valid = (Array.isArray(ids) ? ids : []).filter(
    (id) => hasModule(id) && (level === null || !isModuleLocked(id, level)),
  );
  const set = new Set(valid);
  set.add(PROTECTED_ID);
  return listIds().filter((id) => set.has(id));
}

export function sanitizeUnlocked(ids) {
  const set = new Set((Array.isArray(ids) ? ids : []).filter(hasModule));
  return listIds().filter((id) => set.has(id));
}

export async function loadModulesPrefs(repo, defaults = getDefaultEnabledIds(), { level = null } = {}) {
  const doc = await repo.get(COLLECTION, DOC_ID);
  const rawEnabled = doc?.enabled;
  const unlocked = sanitizeUnlocked(doc?.unlocked);

  if (!Array.isArray(rawEnabled)) {
    return { enabled: sanitize(defaults, { level }), unlocked };
  }

  const hasStale = rawEnabled.some((id) => !hasModule(id));
  const merged = hasStale ? [...rawEnabled, ...defaults] : rawEnabled;
  const enabled = sanitize(merged, { level });

  const changed =
    hasStale ||
    enabled.length !== rawEnabled.length ||
    enabled.some((id, i) => rawEnabled[i] !== id) ||
    !Array.isArray(doc?.unlocked);

  if (changed) {
    await repo.save(COLLECTION, { id: DOC_ID, enabled, unlocked });
  }

  return { enabled, unlocked };
}

export async function saveModulesPrefs(repo, { enabled, unlocked }, { level = null } = {}) {
  const nextEnabled = sanitize(enabled, { level });
  const nextUnlocked = sanitizeUnlocked(unlocked);
  await repo.save(COLLECTION, {
    id: DOC_ID,
    enabled: nextEnabled,
    unlocked: nextUnlocked,
  });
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
