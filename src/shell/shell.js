import { createRouter } from './router.js';
import { createModulesPanel } from './modulesPanel.js';
import { iconSvg, PLUS_ICON } from './icons.js';
import { getUnlockableModules, isModuleLocked, loadModule } from '../registry.js';
import { sanitize, sanitizeUnlocked, saveModulesPrefs } from '../core/modulesPrefs.js';
import { getCachedStats, subscribeStats } from '../core/progression.js';
import {
  changeUserPassword,
  isAuthEnabled,
  logout,
  updateUserDisplayName,
} from '../core/auth.js';
import { getCurrentUser } from '../core/user.js';
import { quickTodoModal } from '../ui/quickTodoModal.js';
import { petMenu } from '../ui/petMenu.js';
import { petUnlockToast } from '../ui/petUnlockToast.js';

export async function mountShell(root, ctx, { unlockedModules = [] } = {}) {
  let currentLevel = getCachedStats().level;
  let enabled = sanitize(ctx.user.enabledModules, { level: currentLevel });
  let unlocked = sanitizeUnlocked(unlockedModules);
  let activeId = null;
  let unmounted = false;

  ctx.user.enabledModules = enabled;

  petMenu.configure({
    getUser: getCurrentUser,
    onUpdateName: updateUserDisplayName,
    onChangePassword: changeUserPassword,
    onLogout: isAuthEnabled ? logout : null,
  });

  root.innerHTML = `
    <div class="shell">
      <nav class="nav" aria-label="Módulos">
        <div class="nav-scroll" data-role="navlist"></div>
        <button type="button" class="nav-add" data-role="add" aria-label="Gestionar módulos" aria-haspopup="dialog">
          ${PLUS_ICON}<span class="nav-add-label">Módulos</span>
        </button>
      </nav>
      <div class="shell-main">
        <main class="view" id="view"></main>
      </div>
    </div>`;

  const navList = root.querySelector('[data-role="navlist"]');
  const addBtn = root.querySelector('[data-role="add"]');
  const view = root.querySelector('#view');

  async function renderNav() {
    const modules = await Promise.all(enabled.map(loadModule));
    if (unmounted) return;
    navList.replaceChildren(
      ...modules.map((m) => {
        const a = document.createElement('a');
        a.className = 'nav-item';
        a.href = `#/${m.id}`;
        a.dataset.id = m.id;
        a.innerHTML = `${iconSvg(m.meta.icon ?? m.id)}<span class="nav-label"></span>`;
        a.querySelector('.nav-label').textContent = m.meta.title;
        return a;
      }),
    );
    markActive();
  }

  function markActive() {
    for (const a of navList.children) {
      const on = a.dataset.id === activeId;
      a.classList.toggle('active', on);
      if (on) {
        a.setAttribute('aria-current', 'page');
        a.scrollIntoView({ block: 'nearest', inline: 'center' });
      } else a.removeAttribute('aria-current');
    }
  }

  const router = createRouter({
    container: view,
    ctx,
    getIds: () => enabled,
    onChange(id) {
      activeId = id;
      quickTodoModal.close();
      petMenu.close();
      markActive();
    },
  });

  // Activa/desactiva un módulo desbloqueado: persiste vía repo.js y refresca barra y ruta.
  const panel = createModulesPanel({
    getEnabled: () => enabled,
    getLevel: () => currentLevel,
    async onToggle(id, on) {
      if (on && isModuleLocked(id, currentLevel)) return;
      const candidate = on ? [...enabled, id] : enabled.filter((x) => x !== id);
      const saved = await saveModulesPrefs(
        ctx.repo,
        { enabled: candidate, unlocked },
        { level: currentLevel },
      );
      enabled = saved.enabled;
      unlocked = saved.unlocked;
      ctx.user.enabledModules = enabled;
      await renderNav();
      await router.refresh();
    },
  });
  root.append(...panel.nodes);
  const onAddClick = () => panel.open(addBtn);
  addBtn.addEventListener('click', onAddClick);

  // Desbloquea y activa automáticamente módulos cuyo unlockLevel se haya alcanzado.
  let unlockCheckChain = Promise.resolve();
  function checkLevelUnlocks(level) {
    const newlyUnlocked = getUnlockableModules().filter(
      (cfg) => cfg.unlockLevel <= level && !unlocked.includes(cfg.id),
    );
    if (!newlyUnlocked.length) return;

    const addedIds = newlyUnlocked.map((c) => c.id);
    unlocked = sanitizeUnlocked([...unlocked, ...addedIds]);
    enabled = sanitize([...enabled, ...addedIds], { level });
    ctx.user.enabledModules = enabled;

    unlockCheckChain = unlockCheckChain
      .catch(() => {})
      .then(async () => {
        if (unmounted) return;
        const saved = await saveModulesPrefs(
          ctx.repo,
          { enabled, unlocked },
          { level: currentLevel },
        );
        if (unmounted) return;
        enabled = saved.enabled;
        unlocked = saved.unlocked;
        ctx.user.enabledModules = enabled;
        await renderNav();
        panel.refresh();
        for (const cfg of newlyUnlocked) {
          window.dispatchEvent(
            new CustomEvent('lighter:module-unlocked', {
              detail: { moduleId: cfg.id, level: cfg.unlockLevel },
            }),
          );
        }
      });
  }

  petUnlockToast.mount();
  await renderNav();
  await router.start();

  // Suscripción reactiva al nivel del usuario (evalúa desbloqueos tanto al cargar como al subir de nivel).
  const unsubStats = subscribeStats((stats) => {
    const prevLevel = currentLevel;
    currentLevel = stats.level;
    if (currentLevel !== prevLevel) panel.refresh();
    checkLevelUnlocks(currentLevel);
  });

  async function syncModules({ enabled: nextEnabled, unlocked: nextUnlocked, level }) {
    if (typeof level === 'number') currentLevel = level;
    unlocked = sanitizeUnlocked(nextUnlocked);
    enabled = sanitize(nextEnabled, { level: currentLevel });
    ctx.user.enabledModules = enabled;
    await renderNav();
    await router.refresh();
    panel.refresh();
  }

  return {
    router,
    getModulesState: () => ({ enabled: [...enabled], unlocked: [...unlocked], level: currentLevel }),
    syncModules,
    unmount() {
      unmounted = true;
      unsubStats();
      router.stop();
      panel.destroy();
      quickTodoModal.destroy();
      petMenu.destroy();
      petUnlockToast.destroy();
      addBtn.removeEventListener('click', onAddClick);
      root.replaceChildren();
    },
  };
}
