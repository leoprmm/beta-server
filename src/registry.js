// Registro de módulos con carga diferida (import dinámico).
// Cada módulo exporta { id, meta, mount(container, ctx), unmount() }.

const coreModules = {
  home: () => import('./core/home/index.js'),
  task: () => import('./core/task/index.js'),
  today: () => import('./core/today/index.js'),
  store: () => import('./modules/store/index.js'),
};

// Módulos opcionales: se activan o desactivan desde el botón "+" de la barra.
const optionalModules = {
  rank: () => import('./modules/rank/index.js'),
  stonks: () => import('./modules/stonks/index.js'),
};

// Módulos custom: registerModule('id', () => import('./modules/custom/x/index.js'))
const customModules = {};

const all = () => ({ ...coreModules, ...optionalModules, ...customModules });

export function registerModule(id, loader) {
  if (id in all()) throw new Error(`Módulo duplicado: ${id}`);
  customModules[id] = loader;
}

export const hasModule = (id) => id in all();
export const isCore = (id) => id in coreModules;
export const listIds = () => Object.keys(all());

export async function loadModule(id) {
  const loader = all()[id];
  if (!loader) throw new Error(`Módulo desconocido: ${id}`);
  return (await loader()).default;
}

export async function loadEnabled(user) {
  return Promise.all(user.enabledModules.filter(hasModule).map(loadModule));
}

// Todos los módulos registrados con su meta (carga cada chunk; usar solo al abrir el panel).
export async function listModules() {
  return Promise.all(
    listIds().map(async (id) => ({ id, core: isCore(id), module: await loadModule(id) })),
  );
}
