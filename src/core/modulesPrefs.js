// Preferencias de módulos activos. Persisten vía repo.js en settings/modules (users/{uid}/settings).
import { hasModule, listIds } from '../registry.js';

const COLLECTION = 'settings';
const DOC_ID = 'modules';

// Módulo de inicio: siempre activo para garantizar al menos una pantalla.
export const PROTECTED_ID = 'home';

// Quita ids desconocidos, fuerza 'home' y ordena según el registro.
export function sanitize(ids) {
  const set = new Set(ids.filter(hasModule));
  set.add(PROTECTED_ID);
  return listIds().filter((id) => set.has(id));
}

export async function loadEnabledModules(repo, defaults) {
  const doc = await repo.get(COLLECTION, DOC_ID);
  const raw = doc?.enabled;
  if (!Array.isArray(raw)) return sanitize(defaults);
  const hasStale = raw.some((id) => !hasModule(id));
  const enabled = sanitize(hasStale ? [...raw, ...defaults] : raw);
  if (hasStale) await repo.save(COLLECTION, { id: DOC_ID, enabled });
  return enabled;
}

export async function saveEnabledModules(repo, ids) {
  const enabled = sanitize(ids);
  await repo.save(COLLECTION, { id: DOC_ID, enabled });
  return enabled;
}
