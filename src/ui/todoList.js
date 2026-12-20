// Lista reutilizable de To do con reconciliación ligera por id (evita parpadeos al marcar/crear).
import './todoList.css';
import { formatDateShort, todayYmd } from '../core/dateUtils.js';
import { awardedAmountOf, rewardForTodo } from '../core/progression.js';
import { deleteTodo, toggleTodo } from '../core/todosStore.js';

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

  const findItem = (id) => {
    for (const g of groups) {
      const found = g.items.find((t) => t.id === id);
      if (found) return found;
    }
    return null;
  };

  function createCard(item) {
    const li = el('li', 'card todo-item');
    li.dataset.id = item.id;

    const head = el('div', 'todo-head');
    const titleEl = el('span', 'todo-title');
    const badgeEl = el('span', 'todo-badge', 'Nota');
    head.append(titleEl, badgeEl);

    const metaEl = el('span', 'todo-meta');

    const xpBtn = actionBtn('btn-xp', 'toggle', '');
    const editBtn = actionBtn('btn-edit', 'edit', 'Editar');
    const deleteBtn = actionBtn('btn-ghost', 'delete', 'Borrar');
    const actions = el('div', 'todo-actions');
    actions.append(xpBtn, editBtn, deleteBtn);

    li.append(head, metaEl, actions);
    li._refs = { titleEl, badgeEl, metaEl, xpBtn };
    return li;
  }

  function patchCard(li, item, today) {
    const { titleEl, badgeEl, metaEl, xpBtn } = li._refs;
    li.classList.toggle('is-done', item.done);
    if (titleEl.textContent !== item.title) titleEl.textContent = item.title;
    badgeEl.hidden = !(item.dueDate === null && showNoteBadge);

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

    const r = rewardForTodo(item);
    const awarded = awardedAmountOf(item);
    const xpLabel = item.done ? `✓ ${awarded.xp || r.xp} XP` : `+${r.xp} XP`;
    if (xpBtn.textContent !== xpLabel) xpBtn.textContent = xpLabel;
    xpBtn.setAttribute('aria-pressed', String(item.done));
    xpBtn.title = item.done ? 'Desmarcar (revierte XP y monedas)' : 'Completar';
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
    if (!res || (!res.xp && !res.coins)) return;
    const target = root.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? root;
    const sign = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    const f = el(
      'span',
      `float-reward${res.undone ? ' is-undo' : ''}`,
      `${sign(res.xp)} XP · ${sign(res.coins)} 🪙${res.leveledUp ? ' · ¡Nivel!' : ''}`,
    );
    f.addEventListener('animationend', () => f.remove(), { once: true });
    target.append(f);
  }

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.closest('[data-id]')?.dataset.id;
    const item = id && findItem(id);
    if (!item) return;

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
      await deleteTodo(id);
    }
  }

  root.addEventListener('click', onClick);

  return {
    render,
    destroy() {
      root.removeEventListener('click', onClick);
      knownIds.clear();
      renderedOnce = false;
      root.replaceChildren();
    },
  };
}
