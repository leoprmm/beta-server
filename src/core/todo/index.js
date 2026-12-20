import './todo.css';
import { subscribeTodos } from '../todosStore.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';

const FILTERS = [
  ['all', 'Todos'],
  ['dated', 'Con fecha'],
  ['notes', 'Notas'],
  ['done', 'Hechos'],
];

const EMPTY = {
  all: 'Aún no hay ningún To do. Agrega uno con "+ Nuevo".',
  dated: 'Sin To do con fecha.',
  notes: 'Sin notas rápidas.',
  done: 'Aún no has completado ningún To do.',
};

let cleanup = [];

export default {
  id: 'todo',
  meta: { title: 'To do', icon: 'todo' },

  mount(container) {
    let items = [];
    let filter = 'all';

    container.innerHTML = `
      <div class="todo-head-bar">
        <h1>To do</h1>
        <button type="button" class="btn btn-primary btn-sm" data-role="add">+ Nuevo</button>
      </div>
      <div class="todo-filters" role="group" aria-label="Filtros"></div>
      <div data-role="list"></div>`;

    const addBtn = container.querySelector('[data-role="add"]');
    const filtersEl = container.querySelector('.todo-filters');
    const list = createTodoList(container.querySelector('[data-role="list"]'), {
      onEdit: (item, opener) => quickTodoModal.openEdit(item, { opener }),
    });

    for (const [key, label] of FILTERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-chip';
      b.textContent = label;
      b.dataset.filter = key;
      filtersEl.append(b);
    }

    const onFilterClick = (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      filter = b.dataset.filter;
      render();
    };
    filtersEl.addEventListener('click', onFilterClick);

    const onAdd = () => {
      quickTodoModal.openCreate({
        defaultDate: null,
        heading: 'Nuevo To do',
        placeholder: 'Título del To do o nota...',
        opener: addBtn,
      });
    };
    addBtn.addEventListener('click', onAdd);

    function matchesFilter(t) {
      if (filter === 'dated') return t.dueDate !== null;
      if (filter === 'notes') return t.dueDate === null;
      if (filter === 'done') return t.done;
      return true;
    }

    function sortItems(a, b) {
      if (filter === 'done') {
        return (b.completedAt ?? 0) - (a.completedAt ?? 0);
      }
      return (
        Number(a.done) - Number(b.done) ||
        (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99') ||
        (b.createdAt ?? 0) - (a.createdAt ?? 0)
      );
    }

    function render() {
      for (const b of filtersEl.children) {
        b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
      }
      const shown = items.filter(matchesFilter).sort(sortItems);
      list.render([{ items: shown }], EMPTY[filter]);
    }

    cleanup = [
      subscribeTodos((docs) => {
        items = docs;
        render();
      }),
      () => list.destroy(),
      () => filtersEl.removeEventListener('click', onFilterClick),
      () => addBtn.removeEventListener('click', onAdd),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
