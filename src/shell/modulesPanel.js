import { listModules, MODULE_CATEGORIES } from '../registry.js';
import { PROTECTED_ID } from '../core/modulesPrefs.js';
import { iconSvg } from './icons.js';

const CATEGORY_LABELS = Object.fromEntries(MODULE_CATEGORIES.map((c) => [c.id, c.label]));

function formatPackLabel(pack) {
  return pack.charAt(0).toUpperCase() + pack.slice(1);
}

// Panel (sheet) para filtrar, activar o desactivar módulos y cerrar sesión.
// Solo anima transform y opacity; muestra bloqueos por nivel y chips de pack dinámicos.
export function createModulesPanel({
  getEnabled,
  getLevel = () => 1,
  onToggle,
  userEmail = '',
  onLogout = null,
}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';

  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'Agregar módulos');
  sheet.inert = true;
  sheet.innerHTML = `
    <div class="sheet-head">
      <h2>Módulos</h2>
      <button type="button" class="btn btn-sm btn-ghost" data-role="close">Cerrar</button>
    </div>
    <div class="sheet-filters" role="group" aria-label="Filtrar módulos" data-role="filters"></div>
    <ul class="sheet-list" data-role="list"></ul>
    ${
      onLogout
        ? `<div class="sheet-account">
            <span class="sheet-email text-muted" data-role="email"></span>
            <button type="button" class="btn btn-sm btn-ghost" data-role="logout">Cerrar sesión</button>
          </div>`
        : ''
    }`;

  const filtersEl = sheet.querySelector('[data-role="filters"]');
  const list = sheet.querySelector('[data-role="list"]');
  const closeBtn = sheet.querySelector('[data-role="close"]');
  const emailEl = sheet.querySelector('[data-role="email"]');
  const logoutBtn = sheet.querySelector('[data-role="logout"]');
  if (emailEl) emailEl.textContent = userEmail || 'Sesión activa';

  let entries = null;
  let isOpen = false;
  let opener = null;
  let activeFilter = { type: 'all', value: 'all' };

  function buildFilters() {
    const chips = [
      { type: 'all', value: 'all', label: 'Todos' },
      ...MODULE_CATEGORIES.map((c) => ({ type: 'category', value: c.id, label: c.label })),
    ];

    // Genera chips por pack dinámicamente solo si existen módulos con ese campo.
    const packs = new Set();
    for (const entry of entries ?? []) {
      if (entry.pack) packs.add(entry.pack);
    }
    for (const pack of packs) {
      chips.push({ type: 'pack', value: pack, label: formatPackLabel(pack) });
    }

    filtersEl.replaceChildren(
      ...chips.map((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-chip';
        b.textContent = c.label;
        b.dataset.filterType = c.type;
        b.dataset.filterValue = c.value;
        b.setAttribute(
          'aria-pressed',
          String(activeFilter.type === c.type && activeFilter.value === c.value),
        );
        return b;
      }),
    );
  }

  function syncFilterButtons() {
    for (const b of filtersEl.children) {
      const on =
        b.dataset.filterType === activeFilter.type &&
        b.dataset.filterValue === activeFilter.value;
      b.setAttribute('aria-pressed', String(on));
    }
  }

  function matchesFilter(entry) {
    if (activeFilter.type === 'category') return entry.category === activeFilter.value;
    if (activeFilter.type === 'pack') return entry.pack === activeFilter.value;
    return true;
  }

  function renderRows() {
    if (!entries) return;
    const enabled = new Set(getEnabled());
    const level = getLevel();
    const filtered = entries.filter(matchesFilter);

    if (!filtered.length) {
      const empty = document.createElement('li');
      empty.className = 'sheet-empty text-muted';
      empty.textContent = 'Sin módulos en esta categoría.';
      list.replaceChildren(empty);
      return;
    }

    list.replaceChildren(
      ...filtered.map(({ id, category, pack, unlockLevel, module }) => {
        const li = document.createElement('li');
        const levelLocked = typeof unlockLevel === 'number' && level < unlockLevel;
        const isHome = id === PROTECTED_ID;
        const on = !levelLocked && enabled.has(id);

        li.className = `sheet-row${levelLocked ? ' is-locked' : ''}`;

        const catLabel = CATEGORY_LABELS[category] ?? 'Personal';
        const subtitle = isHome
          ? 'Inicio · siempre activo'
          : levelLocked
            ? `Desbloquea en Nivel ${unlockLevel}`
            : pack
              ? `${catLabel} · ${formatPackLabel(pack)}`
              : catLabel;

        li.innerHTML = `
          ${iconSvg(module.meta.icon ?? id)}
          <div class="sheet-text">
            <strong></strong>
            <span class="text-muted"></span>
          </div>
          ${
            levelLocked
              ? `<span class="sheet-lock" aria-label="Bloqueado hasta Nivel ${unlockLevel}">🔒 Nivel ${unlockLevel}</span>`
              : `<button type="button" class="switch" role="switch" data-id="${id}"></button>`
          }`;

        li.querySelector('strong').textContent = module.meta.title;
        li.querySelector('.text-muted').textContent = subtitle;

        const sw = li.querySelector('.switch');
        if (sw) {
          sw.setAttribute('aria-checked', String(on));
          sw.setAttribute('aria-label', `${on ? 'Quitar' : 'Agregar'} ${module.meta.title}`);
          sw.disabled = isHome;
          sw.innerHTML = '<span class="switch-knob"></span>';
        }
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
    entries = await listModules();
    buildFilters();
    renderRows();
    setOpen(true);
    closeBtn.focus();
  }

  function close() {
    if (!isOpen) return;
    setOpen(false);
    opener?.focus();
  }

  function refresh() {
    if (!isOpen || !entries) return;
    renderRows();
  }

  filtersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter-type]');
    if (!btn) return;
    activeFilter = {
      type: btn.dataset.filterType,
      value: btn.dataset.filterValue,
    };
    syncFilterButtons();
    renderRows();
  });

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
    refresh,
    destroy() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      sheet.remove();
    },
  };
}
