// Tarjetas de ítems de "tasks" compartidas por Task, Today y Home:
// botones XP (toggle morado), Editar (azul, lápiz) y Borrar, con edición inline.
import './taskUi.css';
import { rewardFor, toggleComplete, ymd } from './progression.js';

export const KIND_LABEL = { reminder: 'Reminder', pending: 'Pendiente' };
export const todayStr = () => ymd(new Date());

// Normaliza documentos (incluye los creados con el esquema anterior).
export function normalize(d) {
  const kind = d.kind ?? (d.dueDate ? 'pending' : 'reminder');
  return {
    ...d,
    kind,
    dueDate: kind === 'pending' ? (d.dueDate ?? null) : null,
    completed: d.completed ?? d.status === 'done',
    xpAwarded: d.xpAwarded ?? 0,
    coinsAwarded: d.coinsAwarded ?? 0,
  };
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function button(cls, action, label, extra = {}) {
  const b = el('button', `btn btn-sm ${cls}`, label);
  b.type = 'button';
  b.dataset.action = action;
  Object.assign(b, extra);
  return b;
}

function syncKind(form) {
  const pending = form.kind.value === 'pending';
  form.dueDate.hidden = !pending;
  form.dueDate.required = pending;
  if (pending && !form.dueDate.value) form.dueDate.value = todayStr();
}

// groups: [{ title?, items }]. Devuelve { render, destroy }.
export function createTaskList(root, { repo, onToggle } = {}) {
  let editingId = null;
  let groups = [];
  let emptyText = '';
  const busy = new Set();

  const findItem = (id) => groups.flatMap((g) => g.items).find((t) => t.id === id);

  function editForm(item) {
    const li = el('li', 'card task-item');
    li.dataset.id = item.id;
    const form = el('form', 'task-edit-form');
    form.innerHTML = `
      <input name="title" required maxlength="120" aria-label="Título" />
      <select name="kind" aria-label="Tipo">
        <option value="reminder">Reminder</option>
        <option value="pending">Pendiente</option>
      </select>
      <input type="date" name="dueDate" aria-label="Fecha de caducidad" />
      <div class="task-actions">
        <button type="submit" class="btn btn-sm btn-primary">Guardar</button>
        <button type="button" class="btn btn-sm btn-ghost" data-action="cancel">Cancelar</button>
      </div>`;
    form.elements.title.value = item.title; // form.title sería la propiedad HTML, no el input
    form.kind.value = item.kind;
    form.dueDate.value = item.dueDate ?? '';
    syncKind(form);
    li.append(form);
    return li;
  }

  function card(item) {
    if (item.id === editingId) return editForm(item);
    const li = el('li', `card task-item${item.completed ? ' is-done' : ''}`);
    li.dataset.id = item.id;

    const head = el('div', 'task-head');
    head.append(el('span', 'task-title', item.title), el('span', `badge badge-${item.kind}`, KIND_LABEL[item.kind]));
    li.append(head);

    if (item.dueDate) {
      const late = !item.completed && item.dueDate < todayStr();
      li.append(el('span', `text-muted task-date${late ? ' is-late' : ''}`, `${late ? 'Vencida · ' : ''}${item.dueDate}`));
    }

    const r = rewardFor(item.kind);
    const label = item.completed ? `✓ ${item.xpAwarded} XP` : `+${r.xp} XP`;
    const xp = button('btn-xp', 'toggle', label);
    xp.setAttribute('aria-pressed', String(item.completed));
    xp.title = item.completed ? 'Quitar completado (resta el XP)' : 'Completar';

    const actions = el('div', 'task-actions');
    actions.append(xp, button('btn-edit', 'edit', 'Editar'), button('btn-ghost', 'delete', 'Borrar'));
    li.append(actions);
    return li;
  }

  function render(nextGroups, nextEmpty) {
    groups = nextGroups;
    emptyText = nextEmpty ?? emptyText;
    const shown = groups.filter((g) => g.items.length);
    if (!shown.length) {
      root.replaceChildren(el('p', 'task-empty text-muted', emptyText));
      return;
    }
    root.replaceChildren(
      ...shown.map((g) => {
        const s = el('section', 'task-section');
        if (g.title) s.append(el('h2', 'task-section-title', `${g.title} (${g.items.length})`));
        const ul = el('ul', 'task-list');
        ul.append(...g.items.map(card));
        s.append(ul);
        return s;
      }),
    );
  }

  function floatText(id, r) {
    const target = root.querySelector(`[data-id="${id}"]`);
    if (!target) return;
    const sign = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    const f = el('span', `float-reward${r.undone ? ' is-undo' : ''}`, `${sign(r.xp)} XP · ${sign(r.coins)} 🪙${r.leveledUp ? ' · ¡Nivel!' : ''}`);
    f.addEventListener('animationend', () => f.remove());
    target.append(f);
  }

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'cancel') {
      editingId = null;
      render(groups);
      return;
    }
    const id = btn.closest('[data-id]')?.dataset.id;
    const item = id && findItem(id);
    if (!item) return;

    if (btn.dataset.action === 'toggle') {
      if (busy.has(id)) return;
      busy.add(id);
      btn.disabled = true;
      try {
        const res = await toggleComplete(item);
        floatText(id, res);
        onToggle?.(item, res);
      } finally {
        busy.delete(id);
      }
    } else if (btn.dataset.action === 'edit') {
      editingId = id;
      render(groups);
      root.querySelector('.task-edit-form input[name="title"]')?.focus();
    } else if (btn.dataset.action === 'delete') {
      if (busy.has(id)) return;
      // Borrar un ítem completado también revierte su XP/monedas para no dejar recompensas huérfanas.
      busy.add(id);
      try {
        if (item.completed) await toggleComplete(item);
        await repo.remove('tasks', id);
      } finally {
        busy.delete(id);
      }
    }
  }

  async function onSubmit(e) {
    const form = e.target.closest('.task-edit-form');
    if (!form) return;
    e.preventDefault();
    const id = form.closest('[data-id]').dataset.id;
    const item = findItem(id);
    const title = form.elements.title.value.trim();
    if (!item || !title) return;
    const pending = form.kind.value === 'pending';
    editingId = null;
    await repo.save('tasks', { ...item, title, kind: form.kind.value, dueDate: pending ? form.dueDate.value : null });
  }

  function onChange(e) {
    if (e.target.name === 'kind') syncKind(e.target.closest('form'));
  }

  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('change', onChange);

  return {
    render,
    destroy() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('submit', onSubmit);
      root.removeEventListener('change', onChange);
    },
  };
}
