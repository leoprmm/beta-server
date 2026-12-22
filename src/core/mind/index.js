// Módulo Mind: espacios/temas + entradas fechadas + exportación estructurada para IA.
// Usa exclusivamente mindStore.js (users/{uid}/mindSpaces/{spaceId}) y progression.js vía store.
import './mind.css';
import { formatDmy, formatLongDateUpper, formatTimeHm, todayYmd, toLocalYmd } from '../dateUtils.js';
import {
  addMindEntry,
  clearMindSpaceEntries,
  copyTextToClipboard,
  createMindSpace,
  deleteMindEntry,
  deleteMindSpace,
  formatDayForAI,
  formatSpaceForAI,
  renameMindSpace,
  subscribeMindSpaces,
  toggleMindEntryXp,
  updateMindEntry,
} from '../mindStore.js';
import { clampImportance, importanceColorToken } from '../termometro/logic.js';

const DELETE_EXIT_MS = 220;

const SPARKLE_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3v18" />
    <path d="M5.6 6.6l12.8 10.8" />
    <path d="M18.4 6.6L5.6 17.4" />
  </svg>
`;

const PENCIL_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
`;

const TRASH_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
`;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function entriesCountLabel(n) {
  return `${n} ${n === 1 ? 'entrada' : 'entradas'}`;
}

let cleanup = [];

export default {
  id: 'mind',
  meta: { title: 'Mind', icon: 'mind' },

  mount(container, ctx) {
    let spaces = [];
    let termEvents = [];
    let activeSpaceId = null;
    let searchQuery = '';
    let editingTitle = false;
    let editingEntryId = null;

    let clearConfirming = false;
    let clearTimer = null;
    let deleteSpaceConfirming = false;
    let deleteSpaceTimer = null;
    let copySpaceTimer = null;
    const dayCopyTimers = new Map(); // ymd -> timeout del aviso "Copiado" del día
    const exitingEntryTimers = new Map(); // entryId -> { timer, finish }

    container.innerHTML = `
      <section class="mind-spaces-view" data-role="spaces-view">
        <header class="mind-head">
          <h1>Mind</h1>
          <p class="mind-sub text-muted">Un espacio para cada tema o idea</p>
        </header>
        <form class="mind-create-bar" data-role="create-space-form" novalidate>
          <input
            type="text"
            name="title"
            maxlength="80"
            placeholder="Título del nuevo espacio..."
            aria-label="Título del nuevo espacio"
            autocomplete="off"
          />
          <button type="submit" class="btn btn-primary btn-sm mind-add-btn">ADD</button>
        </form>
        <div class="mind-spaces-grid" data-role="spaces-grid"></div>
      </section>

      <section class="mind-detail-view" data-role="detail-view" hidden>
        <div class="mind-detail-nav">
          <button type="button" class="btn btn-sm btn-ghost mind-back-btn" data-role="back">← Mind</button>
        </div>

        <div class="mind-detail-head">
          <h1 class="mind-detail-title" data-role="detail-title"></h1>
          <form class="mind-rename-form" data-role="rename-form" hidden novalidate>
            <input type="text" name="title" maxlength="80" aria-label="Nuevo título del espacio" />
            <button type="submit" class="btn btn-sm btn-primary">Guardar</button>
            <button type="button" class="btn btn-sm btn-ghost" data-role="rename-cancel">Cancelar</button>
          </form>
          <p class="mind-detail-meta text-muted" data-role="detail-meta"></p>
        </div>

        <div class="mind-space-actions" data-role="space-actions">
          <button
            type="button"
            class="mind-ai-btn"
            data-role="copy-space-ai"
            aria-label="Copiar espacio para IA"
            title="Copiar espacio para IA"
          >${SPARKLE_ICON}</button>
          <button type="button" class="btn btn-sm btn-ghost mind-clear-btn" data-role="clear-space" hidden>Vaciar</button>
          <button
            type="button"
            class="btn btn-sm btn-ghost mind-edit-space-btn"
            data-role="edit-space"
            aria-label="Editar título"
            title="Editar título"
          >Editar</button>
          <button
            type="button"
            class="todo-icon-btn todo-delete-btn mind-delete-space-btn"
            data-role="delete-space"
            aria-label="Eliminar espacio"
            title="Eliminar espacio"
          >${TRASH_ICON}</button>
          <span class="mind-inline-toast" data-role="space-toast" role="status" aria-live="polite" hidden></span>
        </div>

        <form class="mind-entry-form" data-role="entry-form" novalidate>
          <textarea
            name="text"
            rows="3"
            placeholder="Escribe una entrada..."
            aria-label="Nueva entrada"
          ></textarea>
          <div class="mind-entry-form-foot">
            <span class="mind-shortcut-hint text-muted">Ctrl+Enter para agregar</span>
            <button type="submit" class="btn btn-primary btn-sm mind-add-btn">ADD</button>
          </div>
        </form>

        <div class="mind-search-wrap">
          <input
            type="search"
            class="mind-search-input"
            data-role="search"
            placeholder="Buscar en este espacio..."
            aria-label="Buscar en este espacio"
          />
        </div>

        <div class="mind-entries-groups" data-role="entries-groups"></div>
      </section>`;

    const spacesView = container.querySelector('[data-role="spaces-view"]');
    const createSpaceForm = container.querySelector('[data-role="create-space-form"]');
    const createSpaceInput = createSpaceForm.elements.title;
    const spacesGrid = container.querySelector('[data-role="spaces-grid"]');

    const detailView = container.querySelector('[data-role="detail-view"]');
    const backBtn = container.querySelector('[data-role="back"]');
    const detailTitleEl = container.querySelector('[data-role="detail-title"]');
    const renameForm = container.querySelector('[data-role="rename-form"]');
    const renameInput = renameForm.elements.title;
    const renameCancelBtn = container.querySelector('[data-role="rename-cancel"]');
    const detailMetaEl = container.querySelector('[data-role="detail-meta"]');

    const copySpaceBtn = container.querySelector('[data-role="copy-space-ai"]');
    const clearSpaceBtn = container.querySelector('[data-role="clear-space"]');
    const editSpaceBtn = container.querySelector('[data-role="edit-space"]');
    const deleteSpaceBtn = container.querySelector('[data-role="delete-space"]');
    const spaceToastEl = container.querySelector('[data-role="space-toast"]');

    const entryForm = container.querySelector('[data-role="entry-form"]');
    const entryTextarea = entryForm.elements.text;
    const searchInput = container.querySelector('[data-role="search"]');
    const entriesGroupsEl = container.querySelector('[data-role="entries-groups"]');

    const getActiveSpace = () =>
      activeSpaceId ? spaces.find((s) => s.id === activeSpaceId) ?? null : null;

    function resetSpaceConfirms() {
      clearConfirming = false;
      if (clearTimer !== null) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      clearSpaceBtn.classList.remove('is-confirming');
      clearSpaceBtn.textContent = 'Vaciar';

      deleteSpaceConfirming = false;
      if (deleteSpaceTimer !== null) {
        clearTimeout(deleteSpaceTimer);
        deleteSpaceTimer = null;
      }
      deleteSpaceBtn.classList.remove('is-confirming');
      deleteSpaceBtn.setAttribute('aria-label', 'Eliminar espacio');
      deleteSpaceBtn.innerHTML = TRASH_ICON;
    }

    function flashSpaceToast(text) {
      if (copySpaceTimer !== null) clearTimeout(copySpaceTimer);
      spaceToastEl.textContent = text;
      spaceToastEl.hidden = !text;
      if (text) {
        copySpaceTimer = setTimeout(() => {
          spaceToastEl.hidden = true;
          spaceToastEl.textContent = '';
          copySpaceTimer = null;
        }, 2400);
      }
    }

    function flushExitingEntries() {
      for (const entry of exitingEntryTimers.values()) {
        entry.finish();
      }
      exitingEntryTimers.clear();
    }

    function openSpace(id) {
      flushExitingEntries();
      activeSpaceId = id;
      searchQuery = '';
      searchInput.value = '';
      entryTextarea.value = '';
      editingTitle = false;
      editingEntryId = null;
      resetSpaceConfirms();
      flashSpaceToast('');
      render();
    }

    function closeSpace() {
      flushExitingEntries();
      activeSpaceId = null;
      searchQuery = '';
      searchInput.value = '';
      editingTitle = false;
      editingEntryId = null;
      resetSpaceConfirms();
      flashSpaceToast('');
      render();
    }

    function getLinkedTermEvent(space) {
      return termEvents.find((event) =>
        event?.mindSpaceId === space.id ||
        (space.linkedEventId && event?.id === space.linkedEventId),
      ) ?? null;
    }

    function renderSpacesList() {
      if (!spaces.length) {
        spacesGrid.replaceChildren(
          el('p', 'mind-empty text-muted', 'Crea tu primer espacio para guardar ideas, notas o temas.'),
        );
        return;
      }

      spacesGrid.replaceChildren(
        ...spaces.map((space) => {
          const btn = el('button', 'mind-space-item');
          btn.type = 'button';
          btn.dataset.spaceId = space.id;
          const linkedEvent = getLinkedTermEvent(space);
          const importance = clampImportance(
            linkedEvent?.importance ?? space.linkedImportance ?? 0,
          );
          if (linkedEvent || space.linkedEventId) {
            btn.classList.add('is-linked-termometro');
            btn.style.setProperty('--linked-color', importanceColorToken(importance));
          }
          const title = el('strong', 'mind-space-title', space.title);
          const meta = el(
            'span',
            'mind-space-meta text-muted',
            `${entriesCountLabel(space.entries.length)} · ${formatDmy(space.createdAt)}`,
          );
          btn.append(title, meta);
          return btn;
        }),
      );
    }

    function renderEntryRow(space, entry) {
      const li = el('li', 'mind-entry');
      li.dataset.entryId = entry.id;
      const isExiting = exitingEntryTimers.has(entry.id);
      if (isExiting) li.classList.add('mind-entry--exiting');

      const isEditing = editingEntryId === entry.id;

      if (isEditing) {
        const editForm = el('form', 'mind-entry-edit-form');
        editForm.dataset.entryEditId = entry.id;
        const ta = document.createElement('textarea');
        ta.name = 'text';
        ta.rows = 3;
        ta.value = entry.text;
        ta.setAttribute('aria-label', 'Editar texto de la entrada');
        const foot = el('div', 'mind-entry-edit-foot');
        const saveBtn = el('button', 'btn btn-sm btn-primary', 'Guardar');
        saveBtn.type = 'submit';
        const cancelBtn = el('button', 'btn btn-sm btn-ghost', 'Cancelar');
        cancelBtn.type = 'button';
        cancelBtn.dataset.entryAction = 'cancel-edit';
        foot.append(saveBtn, cancelBtn);
        editForm.append(ta, foot);
        li.append(editForm);
        return li;
      }

      const main = el('div', 'mind-entry-main');
      const timeEl = el('span', 'mind-entry-time text-muted', formatTimeHm(entry.createdAt));
      const textEl = el('p', 'mind-entry-text', entry.text);
      main.append(timeEl, textEl);
      if (entry.dueDate) {
        const dueEl = el(
          'span',
          'mind-entry-due text-muted',
          entry.dueDate === todayYmd()
            ? 'Para hoy'
            : `Para el ${formatDmy(entry.dueDate)}`,
        );
        main.append(dueEl);
      }

      const actions = el('div', 'mind-entry-actions');

      const xpBtn = el(
        'button',
        `btn btn-sm btn-xp mind-entry-xp-btn${entry.xpAwarded ? ' is-awarded' : ''}`,
        entry.xpAwarded ? '✓ XP' : 'XP',
      );
      xpBtn.type = 'button';
      xpBtn.dataset.entryAction = 'toggle-xp';
      xpBtn.setAttribute('aria-pressed', String(entry.xpAwarded));
      xpBtn.title = entry.xpAwarded ? 'Revertir XP' : 'Otorgar XP';

      const editBtn = el('button', 'todo-icon-btn todo-edit-btn');
      editBtn.type = 'button';
      editBtn.dataset.entryAction = 'edit';
      editBtn.setAttribute('aria-label', 'Editar');
      editBtn.title = 'Editar';
      editBtn.innerHTML = PENCIL_ICON;

      const deleteBtn = el('button', 'todo-icon-btn todo-delete-btn');
      deleteBtn.type = 'button';
      deleteBtn.dataset.entryAction = 'delete';
      deleteBtn.setAttribute('aria-label', 'Eliminar');
      deleteBtn.title = 'Eliminar';
      deleteBtn.innerHTML = TRASH_ICON;

      if (isExiting) {
        xpBtn.disabled = true;
        editBtn.disabled = true;
        deleteBtn.disabled = true;
      }

      actions.append(xpBtn, editBtn, deleteBtn);

      li.append(main, actions);
      return li;
    }

    function renderEntries(space) {
      const q = searchQuery.trim().toLowerCase();
      const filtered = space.entries
        .filter((e) => !q || e.text.toLowerCase().includes(q))
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

      if (!filtered.length) {
        const msg = q
          ? 'No se encontraron entradas con esa búsqueda.'
          : 'Aún no hay entradas en este espacio. Escribe la primera arriba.';
        entriesGroupsEl.replaceChildren(el('p', 'mind-empty text-muted', msg));
        return;
      }

      // Agrupa por fecha local ("YYYY-MM-DD") manteniendo orden más reciente primero.
      const groupsMap = new Map();
      for (const entry of filtered) {
        const ymd = toLocalYmd(new Date(entry.createdAt));
        if (!groupsMap.has(ymd)) groupsMap.set(ymd, []);
        groupsMap.get(ymd).push(entry);
      }

      const nodes = [];
      for (const [ymd, list] of groupsMap.entries()) {
        const groupEl = el('div', 'mind-date-group');

        const dateHead = el('div', 'mind-date-head');
        const dateToast = el('span', 'mind-inline-toast', '');
        dateToast.dataset.role = 'day-toast';
        dateToast.setAttribute('role', 'status');
        dateToast.setAttribute('aria-live', 'polite');
        dateToast.hidden = true;
        const dayCopyBtn = el('button', 'mind-ai-btn');
        dayCopyBtn.type = 'button';
        dayCopyBtn.dataset.dayAction = 'copy-day';
        dayCopyBtn.dataset.ymd = ymd;
        dayCopyBtn.setAttribute('aria-label', 'Copiar el día');
        dayCopyBtn.title = 'Copiar el día';
        dayCopyBtn.innerHTML = SPARKLE_ICON;
        dateHead.append(
          el('h2', 'mind-date-heading', formatLongDateUpper(ymd)),
          dateToast,
          dayCopyBtn,
        );
        groupEl.append(dateHead);

        const ul = el('ul', 'mind-entries-list');
        ul.append(...list.map((entry) => renderEntryRow(space, entry)));
        groupEl.append(ul);
        nodes.push(groupEl);
      }

      entriesGroupsEl.replaceChildren(...nodes);

      if (editingEntryId) {
        const ta = entriesGroupsEl.querySelector('form.mind-entry-edit-form textarea');
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      }
    }

    function renderDetail(space) {
      detailTitleEl.textContent = space.title;
      detailTitleEl.hidden = editingTitle;
      renameForm.hidden = !editingTitle;
      detailMetaEl.textContent = `${entriesCountLabel(space.entries.length)} · creado el ${formatDmy(space.createdAt)}`;
      detailView.classList.remove('is-linked-termometro');
      detailView.style.removeProperty('--linked-color');
      const linkedEvent = getLinkedTermEvent(space);
      if (linkedEvent || space.linkedEventId) {
        const importance = clampImportance(
          linkedEvent?.importance ?? space.linkedImportance ?? 0,
        );
        detailView.classList.add('is-linked-termometro');
        detailView.style.setProperty('--linked-color', importanceColorToken(importance));
      }
      clearSpaceBtn.hidden = space.entries.length === 0;
      if (space.entries.length === 0 && clearConfirming) resetSpaceConfirms();
      renderEntries(space);
    }

    function render() {
      const space = getActiveSpace();
      if (activeSpaceId && !space) {
        activeSpaceId = null;
      }
      const inDetail = Boolean(space);
      spacesView.hidden = inDetail;
      detailView.hidden = !inDetail;

      if (inDetail) {
        renderDetail(space);
      } else {
        renderSpacesList();
      }
    }

    // --- Event handlers ---
    const onCreateSpaceSubmit = async (e) => {
      e.preventDefault();
      const title = createSpaceInput.value.trim();
      if (!title) return;
      createSpaceInput.value = '';
      await createMindSpace({ title });
    };

    const onSpacesGridClick = (e) => {
      const btn = e.target.closest('[data-space-id]');
      if (!btn) return;
      openSpace(btn.dataset.spaceId);
    };

    const onCopySpaceAi = async () => {
      const space = getActiveSpace();
      if (!space) return;
      const md = formatSpaceForAI(space);
      const ok = await copyTextToClipboard(md);
      flashSpaceToast(ok ? 'Copiado' : 'No se pudo copiar');
    };

    const onClearSpace = async () => {
      const space = getActiveSpace();
      if (!space || !space.entries.length) return;
      if (!clearConfirming) {
        clearConfirming = true;
        clearSpaceBtn.classList.add('is-confirming');
        clearSpaceBtn.textContent = '¿Vaciar entradas?';
        clearTimer = setTimeout(resetSpaceConfirms, 4000);
        return;
      }
      resetSpaceConfirms();
      await clearMindSpaceEntries(space.id);
    };

    const onEditSpaceClick = () => {
      const space = getActiveSpace();
      if (!space) return;
      editingTitle = !editingTitle;
      if (editingTitle) {
        renameInput.value = space.title;
      }
      render();
      if (editingTitle) {
        renameInput.focus();
        renameInput.select();
      }
    };

    const onRenameSubmit = async (e) => {
      e.preventDefault();
      const space = getActiveSpace();
      const next = renameInput.value.trim();
      if (!space || !next) return;
      editingTitle = false;
      await renameMindSpace(space.id, next);
      render();
    };

    const onRenameCancel = () => {
      editingTitle = false;
      render();
    };

    const onDeleteSpace = async () => {
      const space = getActiveSpace();
      if (!space) return;
      if (!deleteSpaceConfirming) {
        deleteSpaceConfirming = true;
        deleteSpaceBtn.classList.add('is-confirming');
        deleteSpaceBtn.setAttribute('aria-label', 'Confirmar eliminar espacio');
        deleteSpaceBtn.textContent = '¿Borrar espacio?';
        deleteSpaceTimer = setTimeout(resetSpaceConfirms, 4000);
        return;
      }
      const idToDelete = space.id;
      resetSpaceConfirms();
      closeSpace();
      await deleteMindSpace(idToDelete);
    };

    const submitNewEntry = async () => {
      const space = getActiveSpace();
      const text = entryTextarea.value.trim();
      if (!space || !text) return;
      entryTextarea.value = '';
      await addMindEntry(space.id, text);
    };

    const onEntryFormSubmit = (e) => {
      e.preventDefault();
      submitNewEntry();
    };

    const onEntryKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submitNewEntry();
      }
    };

    const onSearchInput = () => {
      searchQuery = searchInput.value;
      const space = getActiveSpace();
      if (space) renderEntries(space);
    };

    function animateAndDeleteEntry(li, spaceId, entryId) {
      if (exitingEntryTimers.has(entryId)) return;
      for (const b of li.querySelectorAll('button')) b.disabled = true;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (prefersReduced || !li) {
        deleteMindEntry(spaceId, entryId);
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const entry = exitingEntryTimers.get(entryId);
        if (entry) {
          clearTimeout(entry.timer);
          exitingEntryTimers.delete(entryId);
        }
        li.removeEventListener('transitionend', onEnd);
        deleteMindEntry(spaceId, entryId);
      };

      const onEnd = (ev) => {
        if (ev.target === li && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
          finish();
        }
      };

      const timer = setTimeout(finish, DELETE_EXIT_MS + 30);
      exitingEntryTimers.set(entryId, { timer, finish });
      li.addEventListener('transitionend', onEnd);
      li.classList.add('mind-entry--exiting');
    }

    const onEntriesClick = async (e) => {
      const btn = e.target.closest('[data-entry-action]');
      if (!btn || btn.disabled) return;
      const space = getActiveSpace();
      const li = btn.closest('li.mind-entry[data-entry-id]');
      const entryId = li?.dataset.entryId;
      if (!space || !entryId || exitingEntryTimers.has(entryId)) return;

      const action = btn.dataset.entryAction;
      if (action === 'cancel-edit') {
        editingEntryId = null;
        renderEntries(space);
        return;
      }

      const entry = space.entries.find((item) => item.id === entryId);
      if (!entry) return;

      if (action === 'toggle-xp') {
        await toggleMindEntryXp(space.id, entryId);
      } else if (action === 'edit') {
        editingEntryId = entryId;
        renderEntries(space);
      } else if (action === 'delete') {
        animateAndDeleteEntry(li, space.id, entryId);
      }
    };

    // Copia todo lo registrado en un día (aunque haya búsqueda activa) y avisa en la cabecera del día.
    const onDayCopyClick = async (e) => {
      const btn = e.target.closest('[data-day-action="copy-day"]');
      if (!btn) return;
      const space = getActiveSpace();
      const ymd = btn.dataset.ymd;
      if (!space || !ymd) return;

      const ok = await copyTextToClipboard(formatDayForAI(space, ymd));
      const toast = btn.parentElement?.querySelector('[data-role="day-toast"]');
      if (!toast) return;
      toast.textContent = ok ? 'Copiado' : 'No se pudo copiar';
      toast.hidden = false;
      if (dayCopyTimers.has(ymd)) clearTimeout(dayCopyTimers.get(ymd));
      dayCopyTimers.set(
        ymd,
        setTimeout(() => {
          if (toast.isConnected) {
            toast.hidden = true;
            toast.textContent = '';
          }
          dayCopyTimers.delete(ymd);
        }, 2000),
      );
    };

    const onEntriesSubmit = async (e) => {
      const form = e.target.closest('form.mind-entry-edit-form');
      if (!form) return;
      e.preventDefault();
      const space = getActiveSpace();
      const entryId = form.dataset.entryEditId;
      const nextText = form.elements.text.value.trim();
      if (!space || !entryId || !nextText) return;
      editingEntryId = null;
      await updateMindEntry(space.id, entryId, nextText);
    };

    const onEntriesKeyDown = (e) => {
      const form = e.target.closest('form.mind-entry-edit-form');
      if (!form) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        form.requestSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        editingEntryId = null;
        const space = getActiveSpace();
        if (space) renderEntries(space);
      }
    };

    createSpaceForm.addEventListener('submit', onCreateSpaceSubmit);
    spacesGrid.addEventListener('click', onSpacesGridClick);
    backBtn.addEventListener('click', closeSpace);
    copySpaceBtn.addEventListener('click', onCopySpaceAi);
    clearSpaceBtn.addEventListener('click', onClearSpace);
    editSpaceBtn.addEventListener('click', onEditSpaceClick);
    renameForm.addEventListener('submit', onRenameSubmit);
    renameCancelBtn.addEventListener('click', onRenameCancel);
    deleteSpaceBtn.addEventListener('click', onDeleteSpace);
    entryForm.addEventListener('submit', onEntryFormSubmit);
    entryTextarea.addEventListener('keydown', onEntryKeyDown);
    searchInput.addEventListener('input', onSearchInput);
    entriesGroupsEl.addEventListener('click', onEntriesClick);
    entriesGroupsEl.addEventListener('click', onDayCopyClick);
    entriesGroupsEl.addEventListener('submit', onEntriesSubmit);
    entriesGroupsEl.addEventListener('keydown', onEntriesKeyDown);

    const unsub = subscribeMindSpaces((nextSpaces) => {
      spaces = nextSpaces;
      const linkedId = linkedSpaceIdFromHash();
      if (linkedId && spaces.some((space) => space.id === linkedId)) {
        activeSpaceId = linkedId;
      }
      render();
    });
    const unsubTermEvents = ctx.repo.subscribe('termometroEvents', (docs) => {
      termEvents = Array.isArray(docs) ? docs : [];
      render();
    });

    function linkedSpaceIdFromHash() {
      const match = /^#\/mind\/([^/?]+)/.exec(location.hash);
      return match ? decodeURIComponent(match[1]) : null;
    }

    const onMindHashChange = () => {
      const linkedId = linkedSpaceIdFromHash();
      if (linkedId && spaces.some((space) => space.id === linkedId)) {
        openSpace(linkedId);
      } else if (!linkedId && activeSpaceId) {
        closeSpace();
      }
    };
    window.addEventListener('hashchange', onMindHashChange);

    cleanup = [
      unsub,
      unsubTermEvents,
      () => window.removeEventListener('hashchange', onMindHashChange),
      flushExitingEntries,
      resetSpaceConfirms,
      () => {
        if (copySpaceTimer !== null) clearTimeout(copySpaceTimer);
        for (const t of dayCopyTimers.values()) clearTimeout(t);
        dayCopyTimers.clear();
      },
      () => createSpaceForm.removeEventListener('submit', onCreateSpaceSubmit),
      () => spacesGrid.removeEventListener('click', onSpacesGridClick),
      () => backBtn.removeEventListener('click', closeSpace),
      () => copySpaceBtn.removeEventListener('click', onCopySpaceAi),
      () => clearSpaceBtn.removeEventListener('click', onClearSpace),
      () => editSpaceBtn.removeEventListener('click', onEditSpaceClick),
      () => renameForm.removeEventListener('submit', onRenameSubmit),
      () => renameCancelBtn.removeEventListener('click', onRenameCancel),
      () => deleteSpaceBtn.removeEventListener('click', onDeleteSpace),
      () => entryForm.removeEventListener('submit', onEntryFormSubmit),
      () => entryTextarea.removeEventListener('keydown', onEntryKeyDown),
      () => searchInput.removeEventListener('input', onSearchInput),
      () => entriesGroupsEl.removeEventListener('click', onEntriesClick),
      () => entriesGroupsEl.removeEventListener('click', onDayCopyClick),
      () => entriesGroupsEl.removeEventListener('submit', onEntriesSubmit),
      () => entriesGroupsEl.removeEventListener('keydown', onEntriesKeyDown),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
