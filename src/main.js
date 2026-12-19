import './shell/themes.css';
import './style.css';
import './shell/shell.css';
import { repo } from './data/repo.js';
import { getCurrentUser } from './core/user.js';
import { initTheme, theme } from './shell/theme.js';
import { mountShell } from './shell/shell.js';

// Mascota/asistente: stub hasta que exista content/monito.
const monito = { say() {} };

async function boot() {
  await initTheme();
  const ctx = { repo, user: getCurrentUser(), theme, monito };
  await mountShell(document.querySelector('#app'), ctx);
}

boot();
