import './home.css';
import { getRollingWeekDays, todayYmd } from '../dateUtils.js';
import { getTodos, subscribeTodos } from '../todosStore.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

let cleanup = [];

export default {
  id: 'home',
  meta: { title: 'Home', icon: 'home' },

  mount(container) {
    let todos = getTodos();

    container.innerHTML = `
      <section class="home-calendar" aria-label="Próximos 7 días">
        <div class="home-section-head">
          <h2>Próximos 7 días</h2>
          <span class="text-muted" data-role="week-hint">Toca un día</span>
        </div>
        <div class="home-calendar-strip" data-role="calendar"></div>
      </section>
      <section class="home-due">
        <div class="home-section-head">
          <h2>Hoy</h2>
        </div>
        <div data-role="list"></div>
      </section>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const calendarEl = q('calendar');

    // Notifica al header del shell cuando se completa una tarea para comentario discreto en vivo.
    const handleToggle = (_item, res) => {
      if (!res?.undone) {
        window.dispatchEvent(new CustomEvent('lighter:todo-completed', { detail: res }));
      }
    };

    // Tira móvil de 7 días (Hoy .. Hoy + 6, sin días pasados)
    const onCalendarClick = (e) => {
      const btn = e.target.closest('[data-ymd]');
      if (!btn) return;
      quickTodoModal.openDay(btn.dataset.ymd, { opener: btn, onToggle: handleToggle });
    };
    calendarEl.addEventListener('click', onCalendarClick);

    function renderCalendar() {
      const days = getRollingWeekDays();
      const pendingByDay = new Map();
      const doneByDay = new Map();
      for (const t of todos) {
        if (!t.dueDate) continue;
        if (t.done) doneByDay.set(t.dueDate, (doneByDay.get(t.dueDate) ?? 0) + 1);
        else pendingByDay.set(t.dueDate, (pendingByDay.get(t.dueDate) ?? 0) + 1);
      }

      calendarEl.replaceChildren(
        ...days.map((d) => {
          const pendingCount = pendingByDay.get(d.ymd) ?? 0;
          const doneCount = doneByDay.get(d.ymd) ?? 0;
          const cls = [
            'home-day-btn',
            d.isToday ? 'is-today' : '',
            pendingCount > 0 ? 'has-pending' : doneCount > 0 ? 'has-only-done' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const btn = el('button', cls);
          btn.type = 'button';
          btn.dataset.ymd = d.ymd;
          btn.setAttribute(
            'aria-label',
            `${d.longLabel} ${d.dayNum}${pendingCount ? `, ${pendingCount} pendiente${pendingCount > 1 ? 's' : ''}` : ''}`,
          );
          if (d.isToday) btn.setAttribute('aria-current', 'date');
          btn.append(
            el('span', 'home-day-name', d.shortLabel),
            el('span', 'home-day-num', String(d.dayNum)),
            el('span', 'home-day-dot'),
          );
          return btn;
        }),
      );
    }

    // Hoy: solo !done && dueDate !== null && dueDate <= hoy (incluye atrasados, nunca notas)
    const list = createTodoList(q('list'), {
      hideDate: true,
      showNoteBadge: false,
      onToggle: handleToggle,
      onEdit: (item, opener) => quickTodoModal.openEdit(item, { opener }),
    });

    function renderDueNow() {
      const today = todayYmd();
      const dueItems = todos
        .filter((t) => !t.done && t.dueDate !== null && t.dueDate <= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
      list.render([{ items: dueItems }], 'Nada pendiente por hoy 🎉');
    }

    cleanup = [
      subscribeTodos((docs) => {
        todos = docs;
        renderCalendar();
        renderDueNow();
      }),
      () => list.destroy(),
      () => calendarEl.removeEventListener('click', onCalendarClick),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
