import { repo } from '../data/repo.js';

export const THEMES = ['dark', 'light'];
export const DEFAULT_THEME = 'dark';

const THEME_META_COLOR = {
  dark: '#0b0b0c',
  light: '#ffffff',
};

const COLLECTION = 'settings';
const DOC_ID = 'theme';

let current = DEFAULT_THEME;

// Fallback seguro: cualquier valor antiguo o inválido cae automáticamente a dark.
export function normalizeTheme(name) {
  if (name === 'light') return 'light';
  if (name === 'dark') return 'dark';
  return DEFAULT_THEME;
}

function apply(name) {
  current = normalizeTheme(name);
  document.documentElement.setAttribute('data-theme', current);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_META_COLOR[current]);
  document.dispatchEvent(new CustomEvent('themechange', { detail: current }));
}

// Aplica el tema guardado. Mientras no haya data-theme el body está oculto (ver style.css),
// por eso siempre se aplica un tema válido, incluso si existe un valor antiguo o falla la lectura.
export async function initTheme() {
  try {
    const doc = await repo.get(COLLECTION, DOC_ID);
    const saved = doc?.value;
    apply(saved);
    if (saved && saved !== current) {
      repo.save(COLLECTION, { id: DOC_ID, value: current }).catch(() => {});
    }
  } catch {
    apply(DEFAULT_THEME);
  }
  return current;
}

export async function setTheme(name) {
  apply(name);
  try {
    await repo.save(COLLECTION, { id: DOC_ID, value: current });
  } catch (err) {
    console.error('[theme] error al guardar tema:', err);
  }
  return current;
}

export function toggleTheme() {
  return setTheme(current === 'dark' ? 'light' : 'dark');
}

// Objeto para ctx.theme
export const theme = {
  get: () => current,
  set: setTheme,
  toggle: toggleTheme,
  list: () => [...THEMES],
};
