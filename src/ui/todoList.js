// Lista reutilizable de To do compartida por Home, Mind, To do y el modal rápido.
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

  const findItem = (id) => {
    for (const g of groups) {
      const found = g.items.find((t) => t.id === id);
      if (found) return found;
    }
    return null;
  };

  function renderCard(item, today) {
    const li = el('li', `card todo-item${item.done ? ' is-done' : ''}`);
    li.dataset.id = item.id;

    const head = el('div', 'todo-head');
    head.append(el('span', 'todo-title', item.title));
    if (item.dueDate === null && showNoteBadge) {
      head.append(el('span', 'todo-badge', 'Nota'));
    }
    li.append(head);

    if (item.dueDate) {
      const isOverdue = !item.done && item.dueDate < today;
      if (isOverdue) {
        li.append(el('span', 'todo-overdue', `Atrasado · ${formatDateShort(item.dueDate)}`));
      } else if (!hideDate) {
        li.append(el('span', 'todo-meta text-muted', formatDateShort(item.dueDate)));
      }
    }

    const r = rewardForTodo(item);
    const awarded = awardedAmountOf(item);
    const xpLabel = item.done ? `✓ ${awarded.xp || r.xp} XP` : `+${r.xp} XP`;
    const xpBtn = actionBtn('btn-xp', 'toggle', xpLabel);
    xpBtn.setAttribute('aria-pressed', String(item.done));
    xpBtn.title = item.done ? 'Desmarcar (revierte XP y monedas)' : 'Completar';

    const actions = el('div', 'todo-actions');
    actions.append(
      xpBtn,
      actionBtn('btn-edit', 'edit', 'Editar'),
      actionBtn('btn-ghost', 'delete', 'Borrar'),
    );
    li.append(actions);
    return li;
  }

  function render(nextGroups, nextEmpty) {
    groups = nextGroups;
    if (nextEmpty !== undefined) emptyText = nextEmpty;
    const today = todayYmd();
    const shown = groups.filter((g) => g.items.length > 0);
    if (!shown.length) {
      root.replaceChildren(el('p', 'todo-empty text-muted', emptyText));
      return;
    }
    root.replaceChildren(
      ...shown.map((g) => {
        const section = el('section', 'todo-section');
        if (g.title) {
          section.append(el('h2', 'todo-section-title', `${g.title} (${g.items.length})`));
        }
        const ul = el('ul', 'todo-list');
        ul.append(...g.items.map((item) => renderCard(item, today)));
        section.append(ul);
        return section;
      }),
    );
  }

  function showFloatReward(id, res) {
    if (!res || (!res.xp && !res.coins)) return;
    const target = root.querySelector(`[data-id="${id}"]`) ?? root;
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
      btn.disabled = true;
      try {
        const res = await toggleTodo(id);
        if (res) {
          showFloatReward(id, res);
          onToggle?.(item, res);
        }
      } finally {
        btn.disabled = false;
      }
    } else if (action === 'edit') {
      onEdit?.(item, btn);
    } else if (action === 'delete') {
      btn.disabled = true;
      try {
        await deleteTodo(id);
      } finally {
        btn.disabled = false;
      }
    }
  }

  root.addEventListener('click', onClick);

  return {
    render,
    destroy() {
      root.removeEventListener('click', onClick);
      root.replaceChildren();
    },
  };
}
