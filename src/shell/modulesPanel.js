import { listModules } from '../registry.js';
import { PROTECTED_ID } from '../core/modulesPrefs.js';
import { iconSvg } from './icons.js';

// Panel (sheet) para activar o desactivar módulos y cerrar sesión. Solo anima transform y opacity.
export function createModulesPanel({ getEnabled, onToggle, userEmail = '', onLogout = null }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';

  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'Módulos');
  sheet.inert = true;
  sheet.innerHTML = `
    <div class="sheet-head">
      <h2>Módulos</h2>
      <button type="button" class="btn btn-sm btn-ghost" data-role="close">Cerrar</button>
    </div>
    <ul class="sheet-list" data-role="list"></ul>
    ${
      onLogout
        ? `<div class="sheet-account">
            <span class="sheet-email text-muted" data-role="email"></span>
            <button type="button" class="btn btn-sm btn-ghost" data-role="logout">Cerrar sesión</button>
          </div>`
        : ''
    }`;

  const list = sheet.querySelector('[data-role="list"]');
  const closeBtn = sheet.querySelector('[data-role="close"]');
  const emailEl = sheet.querySelector('[data-role="email"]');
  const logoutBtn = sheet.querySelector('[data-role="logout"]');
  if (emailEl) emailEl.textContent = userEmail || 'Sesión activa';

  let entries = null;
  let isOpen = false;
  let opener = null;

  function renderRows() {
    const enabled = new Set(getEnabled());
    list.replaceChildren(
      ...entries.map(({ id, core, module }) => {
        const li = document.createElement('li');
        li.className = 'sheet-row';
        const locked = id === PROTECTED_ID;
        const on = enabled.has(id);
        li.innerHTML = `
          ${iconSvg(module.meta.icon ?? id)}
          <div class="sheet-text">
            <strong></strong>
            <span class="text-muted"></span>
          </div>
          <button type="button" class="switch" role="switch" data-id="${id}"></button>`;
        li.querySelector('strong').textContent = module.meta.title;
        li.querySelector('.text-muted').textContent = locked ? 'Inicio · siempre activo' : core ? 'Core' : 'Opcional';
        const sw = li.querySelector('.switch');
        sw.setAttribute('aria-checked', String(on));
        sw.setAttribute('aria-label', `${on ? 'Quitar' : 'Agregar'} ${module.meta.title}`);
        sw.disabled = locked;
        sw.innerHTML = '<span class="switch-knob"></span>';
        return li;
      }),
    );
  }

  function setOpen(v) {
    isOpen = v;
    backdrop.classList.toggle('open', v);
    sheet.classList.toggle('open', v);
    sheet.inert = !v;
    if (v) document.addEventListener('keydown', onKey);
    else document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  async function open(openerEl) {
    opener = openerEl ?? null;
    entries ??= await listModules();
    renderRows();
    setOpen(true);
    closeBtn.focus();
  }

  function close() {
    if (!isOpen) return;
    setOpen(false);
    opener?.focus();
  }

  list.addEventListener('click', async (e) => {
    const sw = e.target.closest('.switch');
    if (!sw || sw.disabled) return;
    sw.disabled = true;
    try {
      await onToggle(sw.dataset.id, sw.getAttribute('aria-checked') !== 'true');
    } finally {
      renderRows();
    }
  });
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  if (logoutBtn && onLogout) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      close();
      await onLogout();
    });
  }

  return {
    nodes: [backdrop, sheet],
    open,
    close,
    destroy() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      sheet.remove();
    },
  };
}
