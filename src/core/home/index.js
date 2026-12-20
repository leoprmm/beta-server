import './home.css';
import { getRollingWeekDays, todayYmd } from '../dateUtils.js';
import { computeStreak, subscribeStats, XP_PER_LEVEL } from '../progression.js';
import { subscribeTodos, getTodos, isTodosLoaded } from '../todosStore.js';
import { getCurrentUser } from '../user.js';
import { getPetGreeting, getPetTapMessage } from '../petDialogue.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';
import { petMenu } from '../../ui/petMenu.js';
import { formatUnlockMessage } from '../../ui/petUnlockToast.js';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

const AVATAR = `
<svg class="monito-svg" viewBox="0 0 100 100" width="72" height="72" aria-hidden="true">
  <circle cx="14" cy="52" r="12" fill="#8b5a2b"/><circle cx="14" cy="52" r="6" fill="#f1d3a5"/>
  <circle cx="86" cy="52" r="12" fill="#8b5a2b"/><circle cx="86" cy="52" r="6" fill="#f1d3a5"/>
  <circle cx="50" cy="48" r="38" fill="#8b5a2b"/>
  <ellipse cx="50" cy="58" rx="27" ry="23" fill="#f1d3a5"/>
  <circle cx="38" cy="45" r="5" fill="#1a1033"/><circle cx="62" cy="45" r="5" fill="#1a1033"/>
  <circle cx="40" cy="43" r="1.6" fill="#fff"/><circle cx="64" cy="43" r="1.6" fill="#fff"/>
  <ellipse cx="50" cy="56" rx="4" ry="3" fill="#8b5a2b"/>
  <path d="M38 66q12 10 24 0" fill="none" stroke="#8b5a2b" stroke-width="3" stroke-linecap="round"/>
</svg>`;

let cleanup = [];

export default {
  id: 'home',
  meta: { title: 'Home', icon: 'home' },

  mount(container, ctx) {
    const { repo, monito, theme } = ctx;
    let todos = getTodos();
    let hydratedGreeting = isTodosLoaded();

    container.innerHTML = `
      <h1>Home</h1>
      <section class="card monito-card">
        <button type="button" class="monito-btn" data-role="monito" aria-label="Abrir acciones del monito" aria-haspopup="dialog" aria-expanded="false" aria-controls="${petMenu.id}">${AVATAR}</button>
        <p class="monito-bubble" data-role="bubble"></p>
      </section>
      <section class="card home-stats" aria-label="Progreso">
        <div class="home-stats-row">
          <strong>Nivel <span data-role="level">1</span></strong>
          <span class="text-muted"><span data-role="xp">0</span>/${XP_PER_LEVEL} XP · <span data-role="coins">0</span> 🪙</span>
        </div>
        <div class="xp-bar"><div class="xp-fill" data-role="fill"></div></div>
      </section>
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
    const bubble = q('bubble');
    const monitoBtn = q('monito');
    const calendarEl = q('calendar');

    // --- Monito ---
    function speak(text) {
      bubble.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth; // reinicia la animación (transform + opacity)
      bubble.classList.add('pop');
    }

    const currentUsername = () => {
      const u = getCurrentUser();
      return u?.username || u?.displayName || '';
    };

    const onMonitoClick = () => {
      monitoBtn.classList.remove('bounce');
      void monitoBtn.offsetWidth;
      monitoBtn.classList.add('bounce');
      speak(
        getPetTapMessage({
          username: currentUsername(),
          todos,
          streak: computeStreak(todos),
          monito,
        }),
      );
      petMenu.toggle({
        trigger: monitoBtn,
        getTodos,
        isLoaded: isTodosLoaded,
        repo,
        theme,
      });
    };
    const onMonitoEnd = () => monitoBtn.classList.remove('bounce');
    monitoBtn.addEventListener('click', onMonitoClick);
    monitoBtn.addEventListener('animationend', onMonitoEnd);
    speak(getPetGreeting({ username: currentUsername(), todos }));

    // --- Reacción del monito al completar ---
    const handleToggle = (_item, res) => {
      if (!res.undone) speak(monito.say('todoComplete'));
    };

    // --- Tira móvil de 7 días (Hoy .. Hoy + 6, sin días pasados) ---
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

    // --- Hoy: solo !done && dueDate !== null && dueDate <= hoy (incluye atrasados, nunca notas) ---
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

    // Reacción del monito en Home al desbloquear un módulo nuevo por nivel.
    // TODO(petGuide.js): Punto exacto para encadenar el tour interactivo guiado desde el monito.
    const onModuleUnlocked = (e) => {
      const { moduleId, level } = e?.detail ?? {};
      if (!moduleId) return;
      monitoBtn.classList.remove('bounce');
      void monitoBtn.offsetWidth;
      monitoBtn.classList.add('bounce');
      speak(formatUnlockMessage(moduleId, level ?? 2));
    };
    window.addEventListener('lighter:module-unlocked', onModuleUnlocked);

    const onUserUpdated = () => {
      speak(getPetGreeting({ username: currentUsername(), todos }));
    };
    window.addEventListener('lighter:user-updated', onUserUpdated);

    cleanup = [
      subscribeTodos((docs) => {
        todos = docs;
        if (!hydratedGreeting && isTodosLoaded()) {
          hydratedGreeting = true;
          speak(getPetGreeting({ username: currentUsername(), todos }));
        }
        renderCalendar();
        renderDueNow();
      }),
      subscribeStats((s) => {
        q('level').textContent = s.level;
        q('xp').textContent = s.xp % XP_PER_LEVEL;
        q('coins').textContent = s.coins;
        q('fill').style.transform = `scaleX(${(s.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
      }),
      () => list.destroy(),
      () => petMenu.close(),
      () => window.removeEventListener('lighter:module-unlocked', onModuleUnlocked),
      () => window.removeEventListener('lighter:user-updated', onUserUpdated),
      () => monitoBtn.removeEventListener('click', onMonitoClick),
      () => monitoBtn.removeEventListener('animationend', onMonitoEnd),
      () => calendarEl.removeEventListener('click', onCalendarClick),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
