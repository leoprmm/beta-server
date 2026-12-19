// Registro de módulos con carga diferida (import dinámico).
// Cada módulo exporta { id, meta, mount(container, ctx), unmount() }.

const coreModules = {
  home: () => import('./modules/home/index.js'),
  task: () => import('./modules/task/index.js'),
  week: () => import('./modules/week/index.js'),
  store: () => import('./modules/store/index.js'),
};

// Módulos custom: registerModule('id', () => import('./modules/custom/x/index.js'))
const customModules = {};

export function registerModule(id, loader) {
  if (coreModules[id] || customModules[id]) throw new Error(`Módulo duplicado: ${id}`);
  customModules[id] = loader;
}

export const hasModule = (id) => id in coreModules || id in customModules;

export async function loadModule(id) {
  const loader = coreModules[id] ?? customModules[id];
  if (!loader) throw new Error(`Módulo desconocido: ${id}`);
  const mod = (await loader()).default;
  return mod;
}

export async function loadEnabled(user) {
  const ids = user.enabledModules.filter(hasModule);
  return Promise.all(ids.map(loadModule));
}
