import './task.css';
import { addReward, rewardFor, subscribeStats, XP_PER_LEVEL } from '../progression.js';

const PRIORITIES = ['baja', 'media', 'alta'];
const RANK = { alta: 0, media: 1, baja: 2 };
const FILTERS = [
  ['pending', 'Pendientes'],
  ['done', 'Completadas'],
  ['all', 'Todas'],
];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

let cleanup = [];

export default {
  id: 'task',
  meta: { title: 'Task', icon: 'task' },

  mount(container, ctx) {
    const { repo } = ctx;
    let tasks = [];
    let filter = 'pending';
    let editingId = null;

    container.innerHTML = `
      <h1>Task</h1>
      <section class="card task-stats" aria-label="Progreso">
        <div class="task-stats-row">
          <strong>Nivel <span data-role="level">1</span></strong>
          <span class="text-muted"><span data-role="xp">0</span> XP · <span data-role="coins">0</span> monedas</span>
        </div>
        <div class="xp-bar"><div class="xp-fill" data-role="fill"></div></div>
      </section>
      <form class="card task-form" data-role="form">
        <input name="title" required maxlength="120" placeholder="Nueva tarea" aria-label="Título" />
        <div class="task-form-row">
          <select name="priority" aria-label="Prioridad">
            ${PRIORITIES.map((p) => `<option value="${p}"${p === 'media' ? ' selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}
          </select>
          <input type="date" name="dueDate" aria-label="Fecha (opcional)" />
        </div>
        <div class="task-form-row">
          <button type="submit" class="btn btn-primary" data-role="submit">Agregar</button>
          <button type="button" class="btn btn-ghost" data-role="cancel" hidden>Cancelar</button>
        </div>
      </form>
      <div class="task-filters" role="group" aria-label="Filtros"></div>
      <ul class="task-list"></ul>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const form = q('form');
    const list = container.querySelector('.task-list');
    const filtersEl = container.querySelector('.task-filters');

    // Feedback ligero: solo transform + opacity (animación CSS).
    function floatText(anchor, text) {
      const f = el('span', 'float-reward', text);
      f.addEventListener('animationend', () => f.remove());
      anchor.append(f);
    }

    function resetForm() {
      editingId = null;
      form.reset();
      q('submit').textContent = 'Agregar';
      q('cancel').hidden = true;
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = form.title.value.trim();
      if (!title) return;
      const prev = tasks.find((t) => t.id === editingId);
      await repo.save('tasks', {
        ...(prev ?? { status: 'pending', createdAt: Date.now(), rewarded: false }),
        title,
        priority: form.priority.value,
        dueDate: form.dueDate.value || null,
      });
      resetForm();
    });
    q('cancel').addEventListener('click', resetForm);

    for (const [key, label] of FILTERS) {
      const b = el('button', 'btn btn-chip', label);
      b.type = 'button';
      b.dataset.filter = key;
      filtersEl.append(b);
    }
    filtersEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      filter = b.dataset.filter;
      render();
    });

    async function complete(task, card) {
      const reward = rewardFor(task.priority);
      await repo.save('tasks', { ...task, status: 'done', completedAt: Date.now(), rewarded: true });
      if (task.rewarded) return; // sin XP doble al reabrir y completar de nuevo
      const { leveledUp } = await addReward(reward);
      floatText(card, `+${reward.xp} XP · +${reward.coins} 🪙${leveledUp ? ' · ¡Nivel!' : ''}`);
    }

    list.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const card = btn.closest('[data-id]');
      const task = tasks.find((t) => t.id === card.dataset.id);
      if (!task) return;
      const action = btn.dataset.action;

      if (action === 'complete') await complete(task, card);
      else if (action === 'reopen') await repo.save('tasks', { ...task, status: 'pending', completedAt: null });
      else if (action === 'delete') await repo.remove('tasks', task.id);
      else if (action === 'edit') {
        editingId = task.id;
        form.title.value = task.title;
        form.priority.value = task.priority;
        form.dueDate.value = task.dueDate ?? '';
        q('submit').textContent = 'Guardar cambios';
        q('cancel').hidden = false;
        form.title.focus();
      }
    });

    function taskCard(t) {
      const done = t.status === 'done';
      const reward = rewardFor(t.priority);
      const li = el('li', `card task-item${done ? ' is-done' : ''}`);
      li.dataset.id = t.id;

      const head = el('div', 'task-head');
      head.append(el('span', 'task-title', t.title), el('span', `badge badge-${t.priority}`, t.priority));
      li.append(head);

      if (t.dueDate) {
        const late = !done && t.dueDate < today();
        li.append(el('span', `text-muted task-date${late ? ' is-late' : ''}`, `${late ? 'Vencida · ' : ''}${t.dueDate}`));
      }

      const actions = el('div', 'task-actions');
      const mk = (cls, action, label) => {
        const b = el('button', `btn btn-sm ${cls}`, label);
        b.type = 'button';
        b.dataset.action = action;
        return b;
      };
      if (done) actions.append(mk('btn-ghost', 'reopen', 'Reabrir'));
      else actions.append(mk('btn-xp', 'complete', `Completar +${reward.xp} XP`));
      actions.append(mk('btn-edit', 'edit', 'Editar'), mk('btn-ghost', 'delete', 'Eliminar'));
      li.append(actions);
      return li;
    }

    function render() {
      for (const b of filtersEl.children) b.setAttribute('aria-pressed', String(b.dataset.filter === filter));

      const shown = tasks
        .filter((t) => filter === 'all' || t.status === filter)
        .sort(
          (a, b) =>
            (a.status === 'done') - (b.status === 'done') ||
            RANK[a.priority] - RANK[b.priority] ||
            (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
            a.createdAt - b.createdAt,
        );

      if (!shown.length) {
        const msg = { pending: 'Sin tareas pendientes. ¡Agrega una!', done: 'Aún no completas tareas.', all: 'Aún no hay tareas.' }[filter];
        list.replaceChildren(el('li', 'task-empty text-muted', msg));
        return;
      }
      list.replaceChildren(...shown.map(taskCard));
    }

    cleanup = [
      repo.subscribe('tasks', (docs) => {
        tasks = docs;
        render();
      }),
      subscribeStats((s) => {
        q('level').textContent = s.level;
        q('xp').textContent = s.xp;
        q('coins').textContent = s.coins;
        q('fill').style.transform = `scaleX(${(s.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
      }),
    ];
    render();
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
