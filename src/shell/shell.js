import { createRouter } from './router.js';
import { createModulesPanel } from './modulesPanel.js';
import { iconSvg, PLUS_ICON } from './icons.js';
import {
  getModuleConfig,
  getUnlockableModules,
  isModuleLocked,
  loadModule,
} from '../registry.js';
import { sanitize, sanitizeUnlocked, saveModulesPrefs } from '../core/modulesPrefs.js';
import { canAccessModule } from '../core/access.js';
import { getCachedStats, subscribeStats, XP_PER_LEVEL } from '../core/progression.js';
import { getTodos, isTodosLoaded, subscribeTodos } from '../core/todosStore.js';
import { getPetHeaderParts } from '../core/petDialogue.js';
import { renderPetFigure } from '../core/petCatalog.js';
import {
  changePassword,
  isAuthEnabled,
  logout,
  updateUsername,
} from '../core/auth.js';
import { getCurrentUser } from '../core/user.js';
import { quickTodoModal } from '../ui/quickTodoModal.js';
import { petMenu } from '../ui/petMenu.js';
import { formatUnlockMessage, petUnlockToast } from '../ui/petUnlockToast.js';
import { xpToast } from '../ui/xpToast.js';

export const FIRE_ICON = `
<svg class="streak-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M8.7 1.5c.7 3-2.1 3.8-.8 6.1.7-1.2 2.1-1.9 2-3.7 2.1 1.7 3.1 3.8 2.8 6.2A4.7 4.7 0 0 1 3.4 10c-.2-2.6 1.5-4.8 5.3-8.5z"/>
</svg>`;

export async function mountShell(root, ctx, { unlockedModules = [] } = {}) {
  let currentLevel = getCachedStats().level;
  let enabled = sanitize(ctx.user.enabledModules, { level: currentLevel, user: getCurrentUser() });
  let unlocked = sanitizeUnlocked(unlockedModules);
  let activeId = null;
  let unmounted = false;
  let todos = getTodos();
  let commentOverride = '';
  let commentTimer = null;

  ctx.user.enabledModules = enabled;

  petMenu.configure({
    getUser: getCurrentUser,
    getActiveModule: () => activeId || 'home',
    onUpdateUsername: updateUsername,
    onChangePassword: changePassword,
    onLogout: isAuthEnabled ? logout : null,
  });

  const initialPetMarkup = renderPetFigure(getCurrentUser()?.equippedPet, {
    className: 'pet-perch-svg',
    height: 60,
  });

  root.innerHTML = `
    <div class="shell">
      <header class="shell-header">
        <div class="shell-header-copy">
          <div class="shell-brand-wrap">
            <h1 class="shell-brand">Lighter</h1>
            <span class="shell-brand-line" aria-hidden="true"></span>
          </div>
          <div class="shell-greeting-wrap">
            <p class="shell-greeting" data-role="greeting"></p>
            <p class="shell-comment text-muted" data-role="comment"></p>
          </div>
        </div>
        <button
          type="button"
          class="pet-perch-btn"
          data-role="pet"
          aria-label="Abrir menú del monito"
          aria-haspopup="dialog"
          aria-expanded="false"
          aria-controls="${petMenu.id}"
        >${initialPetMarkup}</button>
      </header>

      <section class="shell-progress" aria-label="Progreso">
        <strong class="shell-level">Nv <span data-role="level">1</span></strong>
        <div class="xp-bar"><div class="xp-fill" data-role="fill"></div></div>
        <span class="shell-progress-meta text-muted">
          <span class="shell-xp-text"><span data-role="xp">0</span>/${XP_PER_LEVEL}</span>
          <span class="shell-streak" aria-label="Racha">${FIRE_ICON}<span data-role="streak">0</span></span>
        </span>
      </section>

      <nav class="nav" aria-label="Módulos">
        <div class="nav-scroll" data-role="navlist"></div>
        <button type="button" class="nav-add" data-role="add" aria-label="Agregar módulos" aria-haspopup="dialog">
          ${PLUS_ICON}
        </button>
      </nav>

      <main class="view" id="view"></main>
    </div>`;

  const petBtn = root.querySelector('[data-role="pet"]');
  const greetingEl = root.querySelector('[data-role="greeting"]');
  const commentEl = root.querySelector('[data-role="comment"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const xpEl = root.querySelector('[data-role="xp"]');
  const streakEl = root.querySelector('[data-role="streak"]');
  const fillEl = root.querySelector('[data-role="fill"]');
  const navList = root.querySelector('[data-role="navlist"]');
  const addBtn = root.querySelector('[data-role="add"]');
  const view = root.querySelector('#view');

  function clearCommentTimer() {
    if (commentTimer !== null) {
      clearTimeout(commentTimer);
      commentTimer = null;
    }
  }

  function renderHeaderGreeting() {
    const user = getCurrentUser();
    const { greeting, comment } = getPetHeaderParts({
      username: user?.username || user?.displayName || '',
      todos,
    });
    greetingEl.textContent = greeting;
    commentEl.textContent = commentOverride || comment;
  }

  function flashHeaderComment(text, durationMs = 3600) {
    clearCommentTimer();
    commentOverride = text;
    commentEl.textContent = text;
    commentEl.classList.remove('is-pop');
    void commentEl.offsetWidth;
    commentEl.classList.add('is-pop');
    commentTimer = setTimeout(() => {
      commentOverride = '';
      commentTimer = null;
      if (!unmounted) renderHeaderGreeting();
    }, durationMs);
  }

  function bouncePet() {
    petBtn.classList.remove('bounce');
    void petBtn.offsetWidth;
    petBtn.classList.add('bounce');
  }

  const onPetClick = () => {
    bouncePet();
    petMenu.toggle({
      trigger: petBtn,
      getTodos,
      isLoaded: isTodosLoaded,
      repo: ctx.repo,
      theme: ctx.theme,
    });
  };
  const onPetEnd = () => petBtn.classList.remove('bounce');
  petBtn.addEventListener('click', onPetClick);
  petBtn.addEventListener('animationend', onPetEnd);

  async function renderNav() {
    const modules = await Promise.all(enabled.map(loadModule));
    if (unmounted) return;
    navList.replaceChildren(
      ...modules.map((m) => {
        const cfg = getModuleConfig(m.id);
        const a = document.createElement('a');
        a.className = 'nav-item';
        a.href = `#/${m.id}`;
        a.dataset.id = m.id;
        a.dataset.category = cfg?.category ?? 'core';
        // Solo ícono: el nombre del módulo queda en aria-label/title (lectores de pantalla y hover);
        // el título visible lo pone cada módulo en su propio encabezado (<h1>) al abrirse.
        a.innerHTML = iconSvg(m.meta.icon ?? m.id);
        a.setAttribute('aria-label', m.meta.title);
        a.title = m.meta.title;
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

  // Activa/desactiva un módulo accesible y desbloqueado: persiste vía repo.js y refresca barra y ruta.
  const panel = createModulesPanel({
    getEnabled: () => enabled,
    getLevel: () => currentLevel,
    getUser: getCurrentUser,
    async onToggle(id, on) {
      const user = getCurrentUser();
      if (on && (!unlocked.includes(id) && isModuleLocked(id, currentLevel)) || !canAccessModule(user, getModuleConfig(id))) {
        return;
      }
      const candidate = on ? [...enabled, id] : enabled.filter((x) => x !== id);
      const saved = await saveModulesPrefs(
        ctx.repo,
        { enabled: candidate, unlocked },
        { level: currentLevel, user },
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

  // Desbloquea y activa automáticamente módulos cuyo unlockLevel se haya alcanzado (y sean accesibles).
  let unlockCheckChain = Promise.resolve();
  function checkLevelUnlocks(level) {
    const user = getCurrentUser();
    const newlyUnlocked = getUnlockableModules().filter(
      (cfg) =>
        cfg.unlockLevel <= level &&
        !unlocked.includes(cfg.id) &&
        canAccessModule(user, cfg),
    );
    if (!newlyUnlocked.length) return;

    const addedIds = newlyUnlocked.map((c) => c.id);
    unlocked = sanitizeUnlocked([...unlocked, ...addedIds]);
    enabled = sanitize([...enabled, ...addedIds], { level, user });
    ctx.user.enabledModules = enabled;

    unlockCheckChain = unlockCheckChain
      .catch(() => {})
      .then(async () => {
        if (unmounted) return;
        const saved = await saveModulesPrefs(
          ctx.repo,
          { enabled, unlocked },
          { level: currentLevel, user: getCurrentUser() },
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

  // Listeners reactivos del header (nombre/mascota actualizados, tarea completada, módulo desbloqueado)
  const onUserUpdated = () => {
    clearCommentTimer();
    commentOverride = '';
    petBtn.innerHTML = renderPetFigure(getCurrentUser()?.equippedPet, {
      className: 'pet-perch-svg',
      height: 60,
    });
    renderHeaderGreeting();
  };
  const onTodoCompleted = () => {
    flashHeaderComment(ctx.monito.say('todoComplete'), 2800);
  };
  // TODO(petGuide.js): Punto exacto para encadenar el tour interactivo guiado desde el monito.
  const onModuleUnlocked = (e) => {
    const { moduleId, level } = e?.detail ?? {};
    if (!moduleId) return;
    bouncePet();
    flashHeaderComment(formatUnlockMessage(moduleId, level ?? 2), 4500);
  };

  window.addEventListener('lighter:user-updated', onUserUpdated);
  window.addEventListener('lighter:todo-completed', onTodoCompleted);
  window.addEventListener('lighter:module-unlocked', onModuleUnlocked);

  petUnlockToast.mount();
  const onXpGained = (event) => xpToast.show(event?.detail?.xp);
  window.addEventListener('lighter:xp-gained', onXpGained);
  renderHeaderGreeting();
  await renderNav();
  await router.start();

  const unsubTodos = subscribeTodos((docs) => {
    todos = docs;
    renderHeaderGreeting();
  });

  const unsubStats = subscribeStats((stats) => {
    const prevLevel = currentLevel;
    currentLevel = stats.level;
    levelEl.textContent = stats.level;
    xpEl.textContent = stats.xp % XP_PER_LEVEL;
    streakEl.textContent = stats.streakCurrent ?? 0;
    streakEl.parentElement?.classList.toggle('is-active', (stats.streakCurrent ?? 0) > 0);
    fillEl.style.transform = `scaleX(${(stats.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
    if (currentLevel !== prevLevel) panel.refresh();
    checkLevelUnlocks(currentLevel);
  });

  async function syncModules({ enabled: nextEnabled, unlocked: nextUnlocked, level }) {
    if (typeof level === 'number') currentLevel = level;
    unlocked = sanitizeUnlocked(nextUnlocked);
    enabled = sanitize(nextEnabled, { level: currentLevel, user: getCurrentUser() });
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
      clearCommentTimer();
      unsubTodos();
      unsubStats();
      window.removeEventListener('lighter:user-updated', onUserUpdated);
      window.removeEventListener('lighter:todo-completed', onTodoCompleted);
      window.removeEventListener('lighter:module-unlocked', onModuleUnlocked);
      window.removeEventListener('lighter:xp-gained', onXpGained);
      petBtn.removeEventListener('click', onPetClick);
      petBtn.removeEventListener('animationend', onPetEnd);
      addBtn.removeEventListener('click', onAddClick);
      router.stop();
      panel.destroy();
      quickTodoModal.destroy();
      petMenu.destroy();
      petUnlockToast.destroy();
      xpToast.destroy();
      root.replaceChildren();
    },
  };
}
