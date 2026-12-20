import { createRouter } from './router.js';
import { createModulesPanel } from './modulesPanel.js';
import { iconSvg, PLUS_ICON } from './icons.js';
import { loadModule } from '../registry.js';
import { saveEnabledModules } from '../core/modulesPrefs.js';
import { isAuthEnabled, logout } from '../core/auth.js';
import { quickTodoModal } from '../ui/quickTodoModal.js';
import { petMenu } from '../ui/petMenu.js';

export async function mountShell(root, ctx) {
  let enabled = [...ctx.user.enabledModules];
  let activeId = null;

  root.innerHTML = `
    <div class="shell">
      <nav class="nav" aria-label="Módulos">
        <div class="nav-scroll" data-role="navlist"></div>
        <button type="button" class="nav-add" data-role="add" aria-label="Gestionar módulos" aria-haspopup="dialog">
          ${PLUS_ICON}<span class="nav-add-label">Módulos</span>
        </button>
      </nav>
      <div class="shell-main">
        <header class="topbar">
          <strong class="brand">Lighter</strong>
          <label class="theme-picker">
            <span class="text-muted">Tema</span>
            <select data-role="theme"></select>
          </label>
        </header>
        <main class="view" id="view"></main>
      </div>
    </div>`;

  const navList = root.querySelector('[data-role="navlist"]');
  const addBtn = root.querySelector('[data-role="add"]');
  const view = root.querySelector('#view');
  const select = root.querySelector('[data-role="theme"]');

  async function renderNav() {
    const modules = await Promise.all(enabled.map(loadModule));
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

  for (const t of ctx.theme.list()) {
    const o = document.createElement('option');
    o.value = o.textContent = t;
    select.append(o);
  }
  select.value = ctx.theme.get();
  const onSelectTheme = () => ctx.theme.set(select.value);
  const onThemeChange = () => {
    select.value = ctx.theme.get();
  };
  select.addEventListener('change', onSelectTheme);
  document.addEventListener('themechange', onThemeChange);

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

  // Activa/desactiva un módulo: persiste vía repo.js y refresca barra y ruta.
  const panel = createModulesPanel({
    getEnabled: () => enabled,
    userEmail: ctx.user.email ?? '',
    onLogout: isAuthEnabled ? logout : null,
    async onToggle(id, on) {
      enabled = await saveEnabledModules(ctx.repo, on ? [...enabled, id] : enabled.filter((x) => x !== id));
      ctx.user.enabledModules = enabled;
      await renderNav();
      await router.refresh();
    },
  });
  root.append(...panel.nodes);
  const onAddClick = () => panel.open(addBtn);
  addBtn.addEventListener('click', onAddClick);

  await renderNav();
  await router.start();

  return {
    router,
    unmount() {
      router.stop();
      panel.destroy();
      quickTodoModal.destroy();
      petMenu.destroy();
      select.removeEventListener('change', onSelectTheme);
      document.removeEventListener('themechange', onThemeChange);
      addBtn.removeEventListener('click', onAddClick);
      root.replaceChildren();
    },
  };
}
