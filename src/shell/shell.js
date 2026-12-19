import { createRouter } from './router.js';
import { createModulesPanel } from './modulesPanel.js';
import { iconSvg, PLUS_ICON } from './icons.js';
import { loadModule } from '../registry.js';
import { saveEnabledModules } from '../core/modulesPrefs.js';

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
          <strong class="brand">beta</strong>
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
  select.addEventListener('change', () => ctx.theme.set(select.value));
  // El shell vive toda la sesión; mantiene el selector sincronizado si otro módulo cambia el tema.
  document.addEventListener('themechange', () => {
    select.value = ctx.theme.get();
  });

  const router = createRouter({
    container: view,
    ctx,
    getIds: () => enabled,
    onChange(id) {
      activeId = id;
      markActive();
    },
  });

  // Activa/desactiva un módulo: persiste vía repo.js y refresca barra y ruta.
  const panel = createModulesPanel({
    getEnabled: () => enabled,
    async onToggle(id, on) {
      enabled = await saveEnabledModules(ctx.repo, on ? [...enabled, id] : enabled.filter((x) => x !== id));
      ctx.user.enabledModules = enabled;
      await renderNav();
      await router.refresh();
    },
  });
  root.append(...panel.nodes);
  addBtn.addEventListener('click', () => panel.open(addBtn));

  await renderNav();
  await router.start();
  return router;
}
