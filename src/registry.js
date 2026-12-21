// Registro de módulos con carga diferida (import dinámico).
// Cada módulo exporta { id, meta, mount(container, ctx), unmount() }.

const coreModules = {
  home: { meta: { title: 'Home', icon: 'home' }, loader: () => import('./core/home/index.js') },
  mind: { meta: { title: 'Mind', icon: 'mind' }, loader: () => import('./core/mind/index.js') },
  todo: { meta: { title: 'To do', icon: 'todo' }, loader: () => import('./core/todo/index.js') },
  store: { meta: { title: 'Store', icon: 'store' }, loader: () => import('./modules/store/index.js') },
};

// Módulos opcionales: se activan o desactivan desde el botón "+" de la barra.
// El nivel de Entretenimiento se calcula secuencialmente: 2, 3, 4...
export const ENTERTAINMENT_CATEGORY = 'Entretenimiento';
const optionalModules = {
  rank: {
    meta: { title: 'Rank', icon: 'rank', category: ENTERTAINMENT_CATEGORY, minLevel: 2 },
    loader: () => import('./modules/rank/index.js'),
  },
  stonks: {
    meta: { title: 'Stonks', icon: 'stonks', category: ENTERTAINMENT_CATEGORY, minLevel: 3 },
    loader: () => import('./modules/stonks/index.js'),
  },
};

// Módulos custom: registerModule('id', () => import('./modules/custom/x/index.js'))
const customModules = {};

const all = () => ({ ...coreModules, ...optionalModules, ...customModules });

export function registerModule(id, loader) {
  if (id in all()) throw new Error(`Módulo duplicado: ${id}`);
  customModules[id] = { meta: { title: id, icon: id }, loader };
}

export const hasModule = (id) => id in all();
export const isCore = (id) => id in coreModules;
export const listIds = () => Object.keys(all());

export async function loadModule(id) {
  const entry = all()[id];
  if (!entry) throw new Error(`Módulo desconocido: ${id}`);
  return (await entry.loader()).default;
}

export async function loadEnabled(user) {
  return Promise.all(user.enabledModules.filter(hasModule).map(loadModule));
}

export function getModuleMeta(id) {
  return all()[id]?.meta ?? null;
}

export function getModuleMinLevel(id) {
  return getModuleMeta(id)?.minLevel ?? 1;
}

export function getEntertainmentModules() {
  return Object.entries(all())
    .filter(([, entry]) => entry.meta.category === ENTERTAINMENT_CATEGORY)
    .map(([id, entry], index) => ({
      id,
      ...entry.meta,
      minLevel: entry.meta.minLevel ?? index + 2,
    }));
}

// Solo devuelve metadatos: no importa el código de módulos opcionales hasta que estén activos.
export function listModules() {
  return listIds().map((id) => {
    const entry = all()[id];
    return { id, core: isCore(id), module: { meta: entry.meta } };
  });
}
