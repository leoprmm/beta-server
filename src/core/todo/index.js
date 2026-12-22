import './todo.css';
import { clearCompletedTodos, subscribeTodos } from '../todosStore.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';
import { todayYmd } from '../dateUtils.js';

const FILTERS = [
  ['dated', 'Pendientes'],
  ['notes', 'Notas'],
  ['done', '✓'],
];

const EMPTY = {
  dated: 'Sin pendientes con fecha.',
  notes: 'Sin notas rápidas pendientes.',
  done: 'Aún no has completado ningún To do.',
};

let cleanup = [];

export default {
  id: 'todo',
  meta: { title: 'To do', icon: 'todo' },

  mount(container) {
    let items = [];
    let filter = 'dated';
    let clearConfirming = false;
    let clearTimer = null;

    container.innerHTML = `
      <div class="todo-head-bar">
        <h1>To do</h1>
      </div>
      <div class="todo-toolbar">
        <div class="todo-filters" role="group" aria-label="Filtros"></div>
        <button type="button" class="btn btn-sm todo-clear-btn" data-role="clear-done" hidden>Limpiar todo</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm todo-create-btn" data-role="add">Nuevo pendiente</button>
      <div data-role="list"></div>`;

    const addBtn = container.querySelector('[data-role="add"]');
    const filtersEl = container.querySelector('.todo-filters');
    const clearBtn = container.querySelector('[data-role="clear-done"]');
    const list = createTodoList(container.querySelector('[data-role="list"]'), {
      onEdit: (item, opener) => quickTodoModal.openEdit(item, { opener }),
    });

    for (const [key, label] of FILTERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-chip';
      if (key === 'done') {
        b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>';
        b.setAttribute('aria-label', 'Hechos');
        b.title = 'Hechos';
      } else {
        b.textContent = label;
      }
      b.dataset.filter = key;
      filtersEl.append(b);
    }

    function resetClearConfirm() {
      clearConfirming = false;
      if (clearTimer !== null) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      clearBtn.disabled = false;
      clearBtn.classList.remove('is-confirming');
      clearBtn.textContent = 'Limpiar todo';
    }

    const onFilterClick = (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      if (filter !== b.dataset.filter) {
        filter = b.dataset.filter;
        resetClearConfirm();
        render();
      }
    };
    filtersEl.addEventListener('click', onFilterClick);

    const onClearClick = async () => {
      if (clearBtn.disabled) return;
      if (!clearConfirming) {
        clearConfirming = true;
        clearBtn.classList.add('is-confirming');
        clearBtn.textContent = '¿Borrar todos los hechos?';
        clearTimer = setTimeout(resetClearConfirm, 4000);
        return;
      }
      clearBtn.disabled = true;
      clearBtn.textContent = 'Limpiando…';
      if (clearTimer !== null) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      try {
        await clearCompletedTodos();
      } catch {
        // todosStore ya revierte el estado y loguea el error.
      } finally {
        resetClearConfirm();
        render();
      }
    };
    clearBtn.addEventListener('click', onClearClick);

    const onAdd = () => {
      if (filter === 'dated') {
        quickTodoModal.openCreate({
          kind: 'pending',
          defaultDate: todayYmd(),
          heading: 'Nuevo pendiente',
          placeholder: '¿Qué tienes pendiente?',
          opener: addBtn,
        });
      } else if (filter === 'notes') {
        quickTodoModal.openCreate({
          kind: 'note',
          defaultDate: null,
          heading: 'Nueva nota',
          placeholder: 'Escribe una nota...',
          opener: addBtn,
        });
      }
    };
    addBtn.addEventListener('click', onAdd);

    function matchesFilter(t) {
      if (filter === 'done') return t.done;
      if (t.done) return false;
      if (filter === 'dated') return t.dueDate !== null;
      if (filter === 'notes') return t.dueDate === null;
      return true;
    }

    function sortItems(a, b) {
      if (filter === 'done') {
        return (b.completedAt ?? 0) - (a.completedAt ?? 0);
      }
      return (
        (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99') ||
        (b.createdAt ?? 0) - (a.createdAt ?? 0)
      );
    }

    function render() {
      for (const b of filtersEl.children) {
        b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
      }
      const shown = items.filter(matchesFilter).sort(sortItems);
      const showClear = filter === 'done' && shown.length > 0;
      clearBtn.hidden = !showClear;
      addBtn.hidden = filter === 'done';
      addBtn.textContent = filter === 'dated' ? 'Nuevo pendiente' : 'Nueva nota';
      if (!showClear && clearConfirming) resetClearConfirm();
      list.render([{ items: shown }], EMPTY[filter]);
    }

    cleanup = [
      subscribeTodos((docs) => {
        items = docs;
        render();
      }),
      () => resetClearConfirm(),
      () => list.destroy(),
      () => filtersEl.removeEventListener('click', onFilterClick),
      () => clearBtn.removeEventListener('click', onClearClick),
      () => addBtn.removeEventListener('click', onAdd),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
