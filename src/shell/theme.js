import { repo } from '../data/repo.js';

export const THEMES = ['negro', 'blanco', 'og', 'pixel'];
export const DEFAULT_THEME = 'negro';

const COLLECTION = 'settings';
const DOC_ID = 'theme';

let current = DEFAULT_THEME;

function apply(name) {
  current = THEMES.includes(name) ? name : DEFAULT_THEME;
  document.documentElement.setAttribute('data-theme', current);
  document.dispatchEvent(new CustomEvent('themechange', { detail: current }));
}

// Aplica el tema guardado. Mientras no haya data-theme el body está oculto (ver style.css),
// por eso siempre se aplica algo, incluso si falla la lectura.
export async function initTheme() {
  try {
    const doc = await repo.get(COLLECTION, DOC_ID);
    apply(doc?.value);
  } catch {
    apply(DEFAULT_THEME);
  }
  return current;
}

export async function setTheme(name) {
  apply(name);
  await repo.save(COLLECTION, { id: DOC_ID, value: current });
  return current;
}

// Objeto para ctx.theme
export const theme = {
  get: () => current,
  set: setTheme,
  list: () => [...THEMES],
};
