import './shell/themes.css';
import './style.css';
import './shell/shell.css';
import {
  DEFAULT_ENABLED_MODULES,
  ensureUserDefaults,
  repo,
  setRepoSession,
} from './data/repo.js';
import { DEMO_USER, setCurrentUser } from './core/user.js';
import { loadEnabledModules } from './core/modulesPrefs.js';
import { isAuthEnabled, subscribeAuth } from './core/auth.js';
import { initTheme, theme } from './shell/theme.js';
import { mountShell } from './shell/shell.js';
import { mountLoginView } from './shell/loginView.js';
import { monito } from './core/monito.js';
import { startTodosStore, stopTodosStore } from './core/todosStore.js';
import { startStatsStore, stopStatsStore } from './core/progression.js';
import { quickTodoModal } from './ui/quickTodoModal.js';
import { petMenu } from './ui/petMenu.js';

const root = document.querySelector('#app');
let teardown = null;
let bootSeq = 0;

function showLoader() {
  root.innerHTML = '<main class="boot-loader" role="status" aria-live="polite"><span class="boot-brand">Lighter</span></main>';
}

function clearCurrentView() {
  teardown?.();
  teardown = null;
  quickTodoModal.destroy();
  petMenu.destroy();
  stopTodosStore();
  stopStatsStore();
}

async function mountAppForUser(baseUser, useFirebase) {
  const seq = ++bootSeq;
  stopTodosStore();
  stopStatsStore();
  setRepoSession({ uid: baseUser.uid, useFirebase });
  await ensureUserDefaults();
  if (seq !== bootSeq) return;

  await initTheme();
  if (seq !== bootSeq) return;

  const enabledModules = await loadEnabledModules(repo, baseUser.enabledModules ?? DEFAULT_ENABLED_MODULES);
  if (seq !== bootSeq) return;

  const user = { ...baseUser, enabledModules };
  setCurrentUser(user);

  startTodosStore();
  startStatsStore();

  const ctx = { repo, user, theme, monito };
  const shell = await mountShell(root, ctx);
  if (seq !== bootSeq) {
    shell.unmount();
    return;
  }
  teardown = () => shell.unmount();
}

async function boot() {
  // Aplica tema inicial antes de pintar el estado de carga para evitar parpadeos.
  await initTheme();

  if (!isAuthEnabled) {
    await mountAppForUser(DEMO_USER, false);
    return;
  }

  showLoader();

  subscribeAuth(async (fbUser) => {
    const seq = ++bootSeq;
    clearCurrentView();

    if (!fbUser) {
      setRepoSession({ uid: null, useFirebase: false });
      setCurrentUser(DEMO_USER);
      if (seq !== bootSeq) return;
      teardown = mountLoginView(root);
      return;
    }

    showLoader();
    const user = {
      uid: fbUser.uid,
      displayName: fbUser.displayName || fbUser.email || 'Usuario',
      email: fbUser.email || '',
      photoURL: fbUser.photoURL || null,
      enabledModules: [...DEFAULT_ENABLED_MODULES],
      customModules: [],
    };
    await mountAppForUser(user, true);
  });
}

boot();
