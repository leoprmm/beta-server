import { createRouter } from './router.js';
import { iconSvg } from './icons.js';
import { loadEnabled } from '../registry.js';

export async function mountShell(root, ctx) {
  const modules = await loadEnabled(ctx.user);
  const ids = modules.map((m) => m.id);

  root.innerHTML = `
    <div class="shell">
      <nav class="nav" aria-label="Módulos"></nav>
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

  const nav = root.querySelector('.nav');
  const view = root.querySelector('#view');
  const select = root.querySelector('[data-role="theme"]');

  for (const m of modules) {
    const a = document.createElement('a');
    a.className = 'nav-item';
    a.href = `#/${m.id}`;
    a.dataset.id = m.id;
    a.innerHTML = `${iconSvg(m.meta.icon ?? m.id)}<span class="nav-label">${m.meta.title}</span>`;
    nav.append(a);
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
    ids,
    onChange(id) {
      for (const a of nav.children) {
        const on = a.dataset.id === id;
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
        if (on) a.scrollIntoView({ block: 'nearest', inline: 'center' });
      }
    },
  });

  await router.start();
  return router;
}
