// Lista reutilizable de To do con reconciliación ligera por id (evita parpadeos al marcar/crear).
import './todoList.css';
import { formatDateShort, todayYmd } from '../core/dateUtils.js';
import { deleteTodo, toggleTodo } from '../core/todosStore.js';
import { getMindSpaces, subscribeMindSpaces, addMindEntry, moveMindEntry } from '../core/mindStore.js';
import { updateTodo } from '../core/todosStore.js';
import { openMindSpacePicker, close as closeMindSpacePicker } from './mindSpacePicker.js';

const DELETE_EXIT_MS = 220;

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

const MIND_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 5a3.5 3.5 0 0 0-6.5 1.8A3.5 3.5 0 0 0 4 10.5a3.5 3.5 0 0 0 1.2 5.7A3.8 3.8 0 0 0 12 18.5a3.8 3.8 0 0 0 6.8-2.3A3.5 3.5 0 0 0 20 10.5a3.5 3.5 0 0 0-1.5-3.7A3.5 3.5 0 0 0 12 5z"/>
  </svg>
`;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function actionBtn(cls, action, label) {
  const b = el('button', `btn btn-sm ${cls}`, label);
  b.type = 'button';
  b.dataset.action = action;
  return b;
}

function iconActionBtn(cls, action, label, svgMarkup) {
  const b = el('button', `todo-icon-btn ${cls}`);
  b.type = 'button';
  b.dataset.action = action;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.innerHTML = svgMarkup;
  return b;
}

// groups: [{ title?, items }]. Devuelve { render, destroy }.
export function createTodoList(
  root,
  { onEdit, onToggle, hideDate = false, showNoteBadge = true } = {},
) {
  root.classList.add('todo-list-root');
  let groups = [];
  let emptyText = '';
  let renderedOnce = false;
  const knownIds = new Set();
  const exitingTimers = new Map();
  let mindSpaces = getMindSpaces();
  const unsubMind = subscribeMindSpaces((spaces) => {
    mindSpaces = Array.isArray(spaces) ? spaces : [];
  });

  const findItem = (id) => {
    for (const g of groups) {
      const found = g.items.find((t) => t.id === id);
      if (found) return found;
    }
    return null;
  };

  function setCardButtonsDisabled(li, disabled) {
    if (!li?._refs) return;
    const { xpBtn, editBtn, deleteBtn, mindBtn } = li._refs;
    xpBtn.disabled = disabled;
    editBtn.disabled = disabled;
    deleteBtn.disabled = disabled;
    if (mindBtn) mindBtn.disabled = disabled;
  }

  function createCard(item) {
    const li = el('li', 'card todo-item');
    li.dataset.id = item.id;

    const head = el('div', 'todo-head');
    const titleEl = el('span', 'todo-title');
    const badgeEl = el('span', 'todo-badge', 'Nota');
    head.append(titleEl, badgeEl);

    const metaEl = el('span', 'todo-meta');

    const xpBtn = actionBtn('btn-xp', 'toggle', '');
    const editBtn = iconActionBtn('todo-edit-btn', 'edit', 'Editar', PENCIL_ICON);
    const deleteBtn = iconActionBtn('todo-delete-btn', 'delete', 'Eliminar', TRASH_ICON);
    const mindBtn = iconActionBtn('todo-mind-btn', 'mind', 'Guardar en Mind', MIND_ICON);
    mindBtn.hidden = false;
    const actions = el('div', 'todo-actions');
    actions.append(xpBtn, editBtn, deleteBtn, mindBtn);

    li.append(head, metaEl, actions);
    li._refs = { titleEl, badgeEl, metaEl, xpBtn, editBtn, deleteBtn, mindBtn };
    return li;
  }

  function patchCard(li, item, today) {
    const { titleEl, badgeEl, metaEl, xpBtn, mindBtn } = li._refs;
    const isExiting = exitingTimers.has(item.id);
    li.classList.toggle('is-done', item.done);
    li.classList.toggle('todo-item--exiting', isExiting);
    setCardButtonsDisabled(li, isExiting);
    if (titleEl.textContent !== item.title) titleEl.textContent = item.title;
    badgeEl.hidden = !(item.dueDate === null && showNoteBadge);
    if (mindBtn) {
      mindBtn.hidden = false;
      const saved = Boolean(item.savedToMind || item.savedToMindSpaceId);
      mindBtn.classList.toggle('is-active', saved);
      mindBtn.setAttribute('aria-pressed', String(saved));
      mindBtn.title = saved ? 'Guardada en Mind' : 'Guardar en Mind';
    }

    if (item.dueDate) {
      const isOverdue = !item.done && item.dueDate < today;
      if (isOverdue) {
        metaEl.hidden = false;
        metaEl.className = 'todo-overdue';
        metaEl.textContent = `Atrasado · ${formatDateShort(item.dueDate)}`;
      } else if (!hideDate) {
        metaEl.hidden = false;
        metaEl.className = 'todo-meta text-muted';
        metaEl.textContent = formatDateShort(item.dueDate);
      } else {
        metaEl.hidden = true;
      }
    } else {
      metaEl.hidden = true;
    }

    // El botón solo dice "XP"; el estado hecho se distingue por aria-pressed (outline) y la tarjeta .is-done.
    if (xpBtn.textContent !== 'XP') xpBtn.textContent = 'XP';
    xpBtn.setAttribute('aria-pressed', String(item.done));
    xpBtn.title = item.done ? 'Desmarcar (revierte XP)' : 'Completar';
  }

  function render(nextGroups, nextEmpty) {
    groups = nextGroups;
    if (nextEmpty !== undefined) emptyText = nextEmpty;
    const today = todayYmd();
    const shown = groups.filter((g) => g.items.length > 0);

    // Reutiliza nodos <li data-id> existentes para evitar parpadeos y conservar animaciones activas.
    const existingCards = new Map();
    for (const card of root.querySelectorAll('li.todo-item[data-id]')) {
      if (card._refs) existingCards.set(card.dataset.id, card);
    }

    if (!shown.length) {
      knownIds.clear();
      renderedOnce = true;
      const onlyEmpty = root.childElementCount === 1 && root.firstElementChild?.classList.contains('todo-empty');
      if (onlyEmpty) {
        root.firstElementChild.textContent = emptyText;
      } else {
        root.replaceChildren(el('p', 'todo-empty text-muted', emptyText));
      }
      return;
    }

    const nextIds = new Set();
    const sections = shown.map((g, idx) => {
      const sectionKey = g.title ?? `__s${idx}`;
      let section = root.querySelector(`section.todo-section[data-section="${CSS.escape(sectionKey)}"]`);
      let heading = null;
      let ul = null;

      if (section) {
        heading = section.querySelector(':scope > .todo-section-title');
        ul = section.querySelector(':scope > .todo-list');
      } else {
        section = el('section', 'todo-section');
        section.dataset.section = sectionKey;
        if (g.title) {
          heading = el('h2', 'todo-section-title');
          section.append(heading);
        }
        ul = el('ul', 'todo-list');
        section.append(ul);
      }

      if (g.title && heading) {
        const headingText = `${g.title} (${g.items.length})`;
        if (heading.textContent !== headingText) heading.textContent = headingText;
      }

      const orderedCards = g.items.map((item) => {
        nextIds.add(item.id);
        let card = existingCards.get(item.id);
        const isNew = renderedOnce && !knownIds.has(item.id);
        if (!card) {
          card = createCard(item);
          if (isNew) {
            card.classList.add('is-entering');
            card.addEventListener('animationend', () => card.classList.remove('is-entering'), { once: true });
          }
        }
        patchCard(card, item, today);
        return card;
      });

      // Elimina tarjetas que ya no pertenecen a esta lista y mantiene orden exacto sin recrear nodos vivos.
      for (let i = ul.children.length - 1; i >= 0; i--) {
        const child = ul.children[i];
        if (!orderedCards.includes(child)) child.remove();
      }
      orderedCards.forEach((card, i) => {
        if (ul.children[i] !== card) {
          ul.insertBefore(card, ul.children[i] ?? null);
        }
      });

      return section;
    });

    // Sincroniza las secciones dentro de root sin desmontar las que permanecen.
    for (let i = root.children.length - 1; i >= 0; i--) {
      const child = root.children[i];
      if (!sections.includes(child)) child.remove();
    }
    sections.forEach((section, i) => {
      if (root.children[i] !== section) {
        root.insertBefore(section, root.children[i] ?? null);
      }
    });

    knownIds.clear();
    nextIds.forEach((id) => knownIds.add(id));
    renderedOnce = true;
  }

  function showFloatReward(id, res) {
    if (res?._feedback) {
      const target = root.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? root;
      const f = el('span', 'float-reward', res._feedback);
      f.addEventListener('animationend', () => f.remove(), { once: true });
      target.append(f);
      return;
    }
    if (!res || !res.xp) return;
    const target = root.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? root;
    const sign = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    const f = el(
      'span',
      `float-reward${res.undone ? ' is-undo' : ''}`,
      `${sign(res.xp)} XP${res.leveledUp ? ' · ¡Nivel!' : ''}`,
    );
    f.addEventListener('animationend', () => f.remove(), { once: true });
    target.append(f);
  }

  async function animateAndDelete(li, id) {
    if (exitingTimers.has(id)) return;
    setCardButtonsDisabled(li, true);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || !li) {
      await deleteTodo(id);
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const entry = exitingTimers.get(id);
      if (entry) {
        clearTimeout(entry.timer);
        exitingTimers.delete(id);
      }
      li.removeEventListener('transitionend', onEnd);
      deleteTodo(id);
    };

    const onEnd = (ev) => {
      if (ev.target === li && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
        finish();
      }
    };

    const timer = setTimeout(finish, DELETE_EXIT_MS + 30);
    exitingTimers.set(id, { timer, finish });
    li.addEventListener('transitionend', onEnd);
    li.classList.remove('is-entering');
    li.classList.add('todo-item--exiting');
  }

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const li = btn.closest('li.todo-item[data-id]');
    const id = li?.dataset.id;
    const item = id && findItem(id);
    if (!item || exitingTimers.has(id)) return;

    const action = btn.dataset.action;
    if (action === 'toggle') {
      const res = await toggleTodo(id);
      if (res) {
        showFloatReward(id, res);
        onToggle?.(item, res);
      }
    } else if (action === 'edit') {
      onEdit?.(item, btn);
    } else if (action === 'delete') {
      await animateAndDelete(li, id);
    } else if (action === 'mind') {
      openMindSpacePicker({
        title: item.title,
        opener: btn,
        currentSpaceId: item.savedToMindSpaceId,
        onSelect: async (space) => {
          if (
            item.savedToMindSpaceId &&
            item.savedToMindEntryId &&
            item.savedToMindSpaceId === space.id
          ) {
            return;
          }
          if (
            item.savedToMindSpaceId &&
            item.savedToMindEntryId
          ) {
            await moveMindEntry(
              item.savedToMindSpaceId,
              item.savedToMindEntryId,
              space.id,
              item,
            );
            await updateTodo(id, {
              savedToMind: true,
              savedToMindSpaceId: space.id,
              savedToMindEntryId: item.savedToMindEntryId,
            });
          } else {
            const entry = await addMindEntry(space.id, item.title, {
              todoId: item.id,
              dueDate: item.dueDate,
            });
            await updateTodo(id, {
              savedToMind: true,
              savedToMindSpaceId: space.id,
              savedToMindEntryId: entry?.id ?? null,
            });
          }
          showFloatReward(id, {
            xp: 0,
            leveledUp: false,
            _feedback: `Guardada en ${space.title} ✓`,
          });
        },
        onUnlink: async () => {
          await updateTodo(id, {
            savedToMind: false,
            savedToMindSpaceId: null,
            savedToMindEntryId: null,
          });
          showFloatReward(id, {
            xp: 0,
            leveledUp: false,
            _feedback: 'Vínculo quitado',
          });
        },
      });
    }
  }

  root.addEventListener('click', onClick);

  return {
    render,
    destroy() {
      closeMindSpacePicker();
      unsubMind();
      root.removeEventListener('click', onClick);
      for (const entry of exitingTimers.values()) {
        entry.finish();
      }
      exitingTimers.clear();
      knownIds.clear();
      renderedOnce = false;
      root.replaceChildren();
    },
  };
}
