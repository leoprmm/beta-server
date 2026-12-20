import './shell/themes.css';
import './style.css';
import './shell/shell.css';
import {
  DEFAULT_ENABLED_MODULES,
  ensureUserDefaults,
  repo,
  setRepoSession,
} from './data/repo.js';
import { getUnlockableModules } from './registry.js';
import { DEMO_USER, getCurrentUser, setCurrentUser } from './core/user.js';
import { loadModulesPrefs, saveModulesPrefs } from './core/modulesPrefs.js';
import {
  ensureUserProfile,
  hasPasswordProvider,
  isAuthEnabled,
  subscribeAuth,
} from './core/auth.js';
import { initTheme, theme } from './shell/theme.js';
import { mountShell } from './shell/shell.js';
import { mountLoginView } from './shell/loginView.js';
import { monito } from './core/monito.js';
import { startTodosStore, stopTodosStore } from './core/todosStore.js';
import { initStatsStore, resetStatsToLevel1, stopStatsStore } from './core/progression.js';
import { quickTodoModal } from './ui/quickTodoModal.js';
import { petMenu } from './ui/petMenu.js';
import { petUnlockToast } from './ui/petUnlockToast.js';

const root = document.querySelector('#app');
let teardown = null;
let activeShell = null;
let bootSeq = 0;

function showLoader() {
  root.innerHTML = '<main class="boot-loader" role="status" aria-live="polite"><span class="boot-brand">Lighter</span></main>';
}

function clearCurrentView() {
  teardown?.();
  teardown = null;
  activeShell = null;
  quickTodoModal.destroy();
  petMenu.destroy();
  petUnlockToast.destroy();
  stopTodosStore();
  stopStatsStore();
}

// Helper global seguro para pruebas: reinicia únicamente al usuario activo a Nivel 1 (xp: 0)
// y resetea el estado de desbloqueo/activación de módulos con unlockLevel (como 'store').
// No se ejecuta automáticamente al iniciar la app.
window.lighterResetToLevel1 = async function lighterResetToLevel1() {
  if (!activeShell) {
    console.warn('[Lighter] No hay una sesión activa para reiniciar.');
    return null;
  }

  const gatedIds = new Set(getUnlockableModules().map((cfg) => cfg.id));
  const stats = await resetStatsToLevel1();
  const current = activeShell.getModulesState();
  const nextEnabled = current.enabled.filter((id) => !gatedIds.has(id));
  const nextUnlocked = current.unlocked.filter((id) => !gatedIds.has(id));

  const saved = await saveModulesPrefs(
    repo,
    { enabled: nextEnabled, unlocked: nextUnlocked },
    { level: 1, user: getCurrentUser() },
  );
  await activeShell.syncModules({
    enabled: saved.enabled,
    unlocked: saved.unlocked,
    level: 1,
  });

  return { stats, enabled: saved.enabled, unlocked: saved.unlocked };
};

async function mountAppForUser(baseUser, useFirebase) {
  const seq = ++bootSeq;
  stopTodosStore();
  stopStatsStore();
  setRepoSession({ uid: baseUser.uid, useFirebase });
  await ensureUserDefaults();
  if (seq !== bootSeq) return;

  await initTheme();
  if (seq !== bootSeq) return;

  const [initialStats, profile] = await Promise.all([
    initStatsStore(),
    ensureUserProfile({ email: baseUser.email, displayName: baseUser.displayName }),
  ]);
  if (seq !== bootSeq) return;

  const userProfile = {
    ...baseUser,
    username: profile.username,
    usernameLower: profile.usernameLower,
    displayName: profile.displayName,
    role: profile.role,
    isAdmin: profile.isAdmin,
    allowedPacks: profile.allowedPacks,
    equippedPet: profile.equippedPet,
  };

  const { enabled: enabledModules, unlocked: unlockedModules } = await loadModulesPrefs(
    repo,
    baseUser.enabledModules ?? DEFAULT_ENABLED_MODULES,
    { level: initialStats.level, user: userProfile },
  );
  if (seq !== bootSeq) return;

  const user = {
    ...userProfile,
    enabledModules,
  };
  setCurrentUser(user);

  startTodosStore();

  const ctx = { repo, user, theme, monito };
  const shell = await mountShell(root, ctx, { unlockedModules });
  if (seq !== bootSeq) {
    shell.unmount();
    return;
  }
  activeShell = shell;
  teardown = () => {
    shell.unmount();
    if (activeShell === shell) activeShell = null;
  };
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
      username: '',
      usernameLower: '',
      displayName: fbUser.displayName || '',
      email: fbUser.email || '',
      photoURL: fbUser.photoURL || null,
      role: 'user',
      isAdmin: false,
      canChangePassword: hasPasswordProvider(fbUser),
      enabledModules: [...DEFAULT_ENABLED_MODULES],
      customModules: [],
    };
    await mountAppForUser(user, true);
  });
}

boot();
