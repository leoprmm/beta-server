import './shell/themes.css';
import './style.css';
import './shell/shell.css';
import { repo } from './data/repo.js';
import { getCurrentUser, setCurrentUser } from './core/user.js';
import { loadEnabledModules } from './core/modulesPrefs.js';
import { initTheme, theme } from './shell/theme.js';
import { mountShell } from './shell/shell.js';
import { monito } from './core/monito.js';

async function boot() {
  await initTheme();
  // Módulos activos guardados vía repo.js (o los del usuario por defecto).
  const base = getCurrentUser();
  const user = { ...base, enabledModules: await loadEnabledModules(repo, base.enabledModules) };
  setCurrentUser(user);
  const ctx = { repo, user, theme, monito };
  await mountShell(document.querySelector('#app'), ctx);
}

boot();
