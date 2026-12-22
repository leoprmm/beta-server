// Registro de módulos con carga diferida (import dinámico) y metadatos declarativos.
// Cada módulo exporta { id, meta, mount(container, ctx), unmount() }.
// Metadatos soportados por entrada:
// - category: 'core' | 'entretenimiento' | 'leo' | 'admin'
// - pack?: string (opcional, ej. 'ibel' para agrupar módulos a medida sin hardcodear en UI)
// - unlockLevel?: number (nivel mínimo requerido para desbloquear/activar)
// - defaultEnabled: boolean (true solo para home, mind, todo; los demás core se activan desde "+")

const ENTERTAINMENT_START_LEVEL = 2;

export const MODULE_CATEGORIES = [
  { id: 'core', label: 'Core' },
  { id: 'entretenimiento', label: 'Fun' },
  { id: 'leo', label: 'LEO' },
  { id: 'admin', label: 'Admin' },
];

const builtInModules = {
  home: {
    loader: () => import('./core/home/index.js'),
    category: 'core',
    meta: { title: 'Home', icon: 'home' },
    defaultEnabled: true,
  },
  mind: {
    loader: () => import('./core/mind/index.js'),
    category: 'core',
    meta: { title: 'Mind', icon: 'mind' },
    defaultEnabled: true,
  },
  todo: {
    loader: () => import('./core/todo/index.js'),
    category: 'core',
    meta: { title: 'To-Do', icon: 'todo' },
    defaultEnabled: true,
  },
  // Core opcional: se activa desde el panel "+" (no cambia el nav de usuarios existentes ni nuevos).
  // Risk (antes "Termómetro"): se conserva el id 'termometro' y la colección 'termometroEvents'
  // para no perder los módulos activados ni los eventos ya guardados.
  termometro: {
    loader: () => import('./core/termometro/index.js'),
    category: 'core',
    meta: { title: 'Risk', icon: 'termometro' },
    defaultEnabled: false,
  },
  store: {
    loader: () => import('./modules/store/index.js'),
    category: 'entretenimiento',
    meta: { title: 'Store', icon: 'store' },
    defaultEnabled: false,
  },
  rank: {
    loader: () => import('./modules/rank/index.js'),
    category: 'entretenimiento',
    meta: { title: 'Rank', icon: 'rank' },
    defaultEnabled: false,
  },
  stonks: {
    loader: () => import('./modules/stonks/index.js'),
    category: 'leo',
    meta: { title: 'Stonks', icon: 'stonks' },
    defaultEnabled: false,
  },
  tell: {
    loader: () => import('./modules/tell/index.js'),
    category: 'admin',
    meta: { title: 'Tell', icon: 'tell' },
    defaultEnabled: false,
  },
  track: {
    loader: () => import('./modules/track/index.js'),
    category: 'admin',
    meta: { title: 'Track', icon: 'track' },
    defaultEnabled: false,
  },
};

// Módulos custom: registerModule('id', () => import('./modules/custom/x/index.js'), { category: 'leo', pack: 'ibel' })
const customModules = {};

const all = () => ({ ...builtInModules, ...customModules });

function normalizeEntry(id, entry) {
  const category = entry.category ?? 'core';
  const meta = entry.meta && typeof entry.meta === 'object'
    ? entry.meta
    : { title: id, icon: id };
  return {
    id,
    loader: entry.loader,
    category,
    core: category === 'core',
    pack: typeof entry.pack === 'string' && entry.pack.trim() ? entry.pack.trim() : undefined,
    meta,
    unlockLevel:
      category === 'entretenimiento'
        ? getEntertainmentUnlockLevel(id)
        : typeof entry.unlockLevel === 'number' && entry.unlockLevel > 1
          ? entry.unlockLevel
          : undefined,
    defaultEnabled: Boolean(entry.defaultEnabled),
  };
}

// El orden declarado en el registro define la progresión: 2, 3, 4...
// Añadir un módulo nuevo a Entretenimiento al final del bloque lo desbloquea
// automáticamente en el siguiente nivel sin tocar la UI.
function getEntertainmentUnlockLevel(id) {
  const ids = listIds().filter(
    (moduleId) => (all()[moduleId]?.category ?? 'core') === 'entretenimiento',
  );
  const index = ids.indexOf(id);
  return index >= 0 ? ENTERTAINMENT_START_LEVEL + index : undefined;
}

export function registerModule(id, loaderOrEntry, meta = {}) {
  if (id in all()) throw new Error(`Módulo duplicado: ${id}`);
  const entry =
    typeof loaderOrEntry === 'function'
      ? { loader: loaderOrEntry, ...meta }
      : { ...loaderOrEntry, ...meta };
  if (typeof entry.loader !== 'function') {
    throw new Error(`Módulo inválido (${id}): falta función loader`);
  }
  customModules[id] = entry;
}

export const hasModule = (id) => id in all();
export const listIds = () => Object.keys(all());

export function getModuleConfig(id) {
  const raw = all()[id];
  return raw ? normalizeEntry(id, raw) : null;
}

export const isCore = (id) => getModuleConfig(id)?.core ?? false;

export function getDefaultEnabledIds() {
  return listIds().filter((id) => getModuleConfig(id)?.defaultEnabled);
}

export function getUnlockableModules() {
  return listIds()
    .map((id) => getModuleConfig(id))
    .filter((cfg) => typeof cfg?.unlockLevel === 'number');
}

export function isModuleLocked(id, level = 1) {
  const req = getModuleConfig(id)?.unlockLevel;
  return typeof req === 'number' && level < req;
}

// Packs presentes dinámicamente en los módulos registrados (sin nombres hardcodeados en la UI).
export function listPacks() {
  const seen = new Set();
  for (const id of listIds()) {
    const pack = getModuleConfig(id)?.pack;
    if (pack) seen.add(pack);
  }
  return [...seen];
}

export async function loadModule(id) {
  const entry = all()[id];
  if (!entry) throw new Error(`Módulo desconocido: ${id}`);
  return (await entry.loader()).default;
}

export async function loadEnabled(user) {
  return Promise.all(user.enabledModules.filter(hasModule).map(loadModule));
}

// Todos los módulos registrados con su meta y configuración (usar al abrir el panel "+").
export async function listModules() {
  return listIds().map((id) => {
    const cfg = getModuleConfig(id);
    return {
      ...cfg,
      module: { meta: cfg.meta },
    };
  });
}
