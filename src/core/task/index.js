import './task.css';
import { createTaskList, normalize } from '../taskUi.js';

const FILTERS = [
  ['all', 'Todos'],
  ['pending', 'Pendientes'],
  ['reminder', 'Reminders'],
];

const EMPTY = {
  all: 'Aún no hay nada. Agrega pendientes o reminders desde Today.',
  pending: 'Sin pendientes. Agrégalos desde Today.',
  reminder: 'Sin reminders. Agrégalos desde Today.',
};

let cleanup = [];

export default {
  id: 'task',
  meta: { title: 'Task', icon: 'task' },

  mount(container, ctx) {
    const { repo } = ctx;
    let items = [];
    let filter = 'all';

    container.innerHTML = `
      <h1>Task</h1>
      <div class="task-filters" role="group" aria-label="Filtros"></div>
      <div data-role="list"></div>`;

    const filtersEl = container.querySelector('.task-filters');
    const list = createTaskList(container.querySelector('[data-role="list"]'), { repo });

    for (const [key, label] of FILTERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-chip';
      b.textContent = label;
      b.dataset.filter = key;
      filtersEl.append(b);
    }
    filtersEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      filter = b.dataset.filter;
      render();
    });

    function render() {
      for (const b of filtersEl.children) b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
      const shown = items
        .filter((t) => filter === 'all' || t.kind === filter)
        .sort(
          (a, b) =>
            a.completed - b.completed ||
            (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
            (a.createdAt ?? 0) - (b.createdAt ?? 0),
        );
      list.render([{ items: shown }], EMPTY[filter]);
    }

    cleanup = [
      repo.subscribe('tasks', (docs) => {
        items = docs.map(normalize);
        render();
      }),
      () => list.destroy(),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
