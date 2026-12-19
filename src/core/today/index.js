import './today.css';
import { createTaskList, normalize, todayStr } from '../taskUi.js';

let cleanup = [];

export default {
  id: 'today',
  meta: { title: 'Today', icon: 'today' },

  mount(container, ctx) {
    const { repo } = ctx;
    let items = [];
    let kind = 'pending';

    container.innerHTML = `
      <h1>Today</h1>
      <form class="card today-form" data-role="form">
        <div class="today-kinds" role="group" aria-label="Tipo">
          <button type="button" class="btn btn-chip" data-kind="pending">Pendiente</button>
          <button type="button" class="btn btn-chip" data-kind="reminder">Reminder</button>
        </div>
        <input name="title" required maxlength="120" aria-label="Título" />
        <input type="date" name="dueDate" aria-label="Fecha de caducidad" />
        <button type="submit" class="btn btn-primary">Agregar</button>
      </form>
      <div data-role="list"></div>`;

    const form = container.querySelector('[data-role="form"]');
    const kindsEl = container.querySelector('.today-kinds');
    const list = createTaskList(container.querySelector('[data-role="list"]'), { repo });

    // form.title sería la propiedad HTML del elemento, por eso se usa form.elements.
    const titleInput = form.elements.title;
    const dateInput = form.elements.dueDate;

    function syncForm() {
      const pending = kind === 'pending';
      for (const b of kindsEl.children) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
      dateInput.hidden = !pending;
      dateInput.required = pending;
      if (pending && !dateInput.value) dateInput.value = todayStr();
      titleInput.placeholder = pending ? 'Nuevo pendiente' : 'Nuevo reminder (sin fecha)';
    }

    kindsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      kind = b.dataset.kind;
      syncForm();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      if (!title) return;
      await repo.save('tasks', {
        title,
        kind,
        dueDate: kind === 'pending' ? dateInput.value : null,
        completed: false,
        xpAwarded: 0,
        coinsAwarded: 0,
        createdAt: Date.now(),
      });
      titleInput.value = '';
      titleInput.focus();
    });

    function render() {
      const today = todayStr();
      const due = items
        .filter((t) => t.kind === 'pending' && !t.completed && t.dueDate && t.dueDate <= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
      const reminders = items
        .filter((t) => t.kind === 'reminder' && !t.completed)
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      list.render(
        [
          { title: 'Pendientes de hoy y vencidos', items: due },
          { title: 'Reminders', items: reminders },
        ],
        'Nada pendiente por hoy 🎉',
      );
    }

    syncForm();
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
