import './mind.css';
import { rollingWindowEndYmd } from '../dateUtils.js';
import { subscribeTodos } from '../todosStore.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';

let cleanup = [];

export default {
  id: 'mind',
  meta: { title: 'Mind', icon: 'mind' },

  mount(container) {
    container.innerHTML = `
      <div class="mind-head">
        <h1>Mind</h1>
        <button type="button" class="btn btn-primary btn-sm" data-role="add">+ Capturar</button>
      </div>
      <p class="mind-sub text-muted">Notas rápidas sin fecha y pendientes después de los próximos 7 días.</p>
      <div data-role="list"></div>`;

    const addBtn = container.querySelector('[data-role="add"]');
    const list = createTodoList(container.querySelector('[data-role="list"]'), {
      showNoteBadge: false,
      onEdit: (item, opener) => quickTodoModal.openEdit(item, { opener }),
    });

    const onAdd = () => {
      quickTodoModal.openCreate({
        defaultDate: null,
        heading: 'Capturar en Mind',
        placeholder: 'Nota rápida o pendiente futuro...',
        showLaterShortcut: true,
        opener: addBtn,
      });
    };
    addBtn.addEventListener('click', onAdd);

    function render(todos) {
      const windowEnd = rollingWindowEndYmd();
      const mindItems = todos.filter((t) => !t.done && (t.dueDate === null || t.dueDate > windowEnd));
      const notes = mindItems
        .filter((t) => t.dueDate === null)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      const later = mindItems
        .filter((t) => t.dueDate !== null)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.createdAt ?? 0) - (b.createdAt ?? 0));

      list.render(
        [
          { title: 'Notas', items: notes },
          { title: 'Más adelante', items: later },
        ],
        'Mente despejada. Captura una nota rápida o algo para después.',
      );
    }

    cleanup = [
      subscribeTodos(render),
      () => list.destroy(),
      () => addBtn.removeEventListener('click', onAdd),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
