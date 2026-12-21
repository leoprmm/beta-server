import './home.css';
import { getCurrentWeekDays, todayYmd } from '../dateUtils.js';
import { computeStreak, subscribeStats, XP_PER_LEVEL } from '../progression.js';
import { subscribeTodos, getTodos, isTodosLoaded, toggleTodo } from '../todosStore.js';
import { createTodoList } from '../../ui/todoList.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';
import { petMenu } from '../../ui/petMenu.js';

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
    let todos = [];

    container.innerHTML = `
      <h1>Home</h1>
      <section class="card monito-card">
        <button type="button" class="monito-btn" data-role="monito" aria-label="Abrir acciones del monito" aria-haspopup="dialog" aria-expanded="false" aria-controls="${petMenu.id}">${AVATAR}</button>
        <p class="monito-bubble" data-role="bubble"></p>
      </section>
      <section class="home-postit-wrap" data-role="postit-wrap" aria-live="polite"></section>
      <section class="card home-stats" aria-label="Progreso">
        <div class="home-stats-row">
          <strong>Nivel <span data-role="level">1</span></strong>
          <span class="text-muted"><span data-role="xp">0</span>/${XP_PER_LEVEL} XP · <span data-role="coins">0</span> 🪙</span>
        </div>
        <div class="xp-bar"><div class="xp-fill" data-role="fill"></div></div>
      </section>
      <section class="home-calendar" aria-label="Semana actual">
        <div class="home-section-head">
          <h2>Semana</h2>
          <span class="text-muted" data-role="week-hint">Toca un día</span>
        </div>
        <div class="home-calendar-strip" data-role="calendar"></div>
      </section>
      <section class="home-due">
        <div class="home-section-head">
          <h2>Hoy</h2>
        </div>
        <div data-role="list"></div>
      </section>
      <section class="card home-themes">
        <span class="text-muted">Tema</span>
        <div class="home-theme-chips" data-role="themes"></div>
      </section>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const bubble = q('bubble');
    const monitoBtn = q('monito');
    const calendarEl = q('calendar');
    const themesEl = q('themes');
    const postitWrap = q('postit-wrap');

    // --- Monito ---
    function speak(text) {
      bubble.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth; // reinicia la animación (transform + opacity)
      bubble.classList.add('pop');
    }

    function contextPhrase() {
      const pending = todos.filter((t) => !t.done).length;
      const streak = computeStreak(todos);
      const pool = ['idle'];
      if (!pending) pool.push('noPending', 'noPending');
      if (streak >= 2) pool.push('streak', 'streak');
      const key = pool[Math.floor(Math.random() * pool.length)];
      return monito.say(key, { n: streak });
    }

    const onMonitoClick = () => {
      monitoBtn.classList.remove('bounce');
      void monitoBtn.offsetWidth;
      monitoBtn.classList.add('bounce');
      speak(contextPhrase());
      petMenu.toggle({
        trigger: monitoBtn,
        getTodos,
        isLoaded: isTodosLoaded,
        repo,
      });
    };
    const onMonitoEnd = () => monitoBtn.classList.remove('bounce');
    monitoBtn.addEventListener('click', onMonitoClick);
    monitoBtn.addEventListener('animationend', onMonitoEnd);
    speak(monito.greeting());

    // --- Post-it aleatoria: una sola nota, con una selección estable durante su cooldown ---
    const POSTIT_COOLDOWN_MS = 30 * 60 * 1000;
    let postitItem = null;
    let postitClickTimer = null;

    function randomPostit(items) {
      if (!items.length) return null;
      return items[Math.floor(Math.random() * items.length)];
    }

    async function selectPostit(items) {
      const notes = items.filter((t) => t.dueDate === null && !t.done);
      if (!notes.length) {
        postitItem = null;
        postitWrap.replaceChildren();
        return;
      }

      const state = await repo.get('settings', 'postitSelection');
      const now = Date.now();
      const sameCooldown =
        state?.until > now &&
        state?.itemId &&
        notes.some((note) => note.id === state.itemId);
      const chosen = sameCooldown
        ? notes.find((note) => note.id === state.itemId)
        : randomPostit(notes);

      if (!chosen) return;
      postitItem = chosen;

      if (!sameCooldown) {
        await repo.save('settings', {
          id: 'postitSelection',
          itemId: chosen.id,
          until: now + POSTIT_COOLDOWN_MS,
        });
      }
      renderPostit();
    }

    function renderPostit() {
      if (!postitItem) {
        postitWrap.replaceChildren();
        return;
      }

      const note = el('button', 'home-postit');
      note.type = 'button';
      note.setAttribute('aria-label', `Nota: ${postitItem.title}. Un clic para tachar, doble clic para añadir.`);
      const tape = el('span', 'home-postit-tape');
      tape.setAttribute('aria-hidden', 'true');
      const text = el('span', 'home-postit-text', postitItem.title);
      note.append(tape, text);

      note.addEventListener('click', () => {
        if (postitClickTimer) return;
        postitClickTimer = setTimeout(async () => {
          postitClickTimer = null;
          if (!postitItem) return;
          await toggleTodo(postitItem.id);
        }, 220);
      });
      note.addEventListener('dblclick', (event) => {
        event.preventDefault();
        if (postitClickTimer) {
          clearTimeout(postitClickTimer);
          postitClickTimer = null;
        }
        quickTodoModal.openCreate({
          defaultDate: null,
          heading: 'Nueva nota',
          placeholder: 'Escribe una nota rápida...',
          opener: note,
        });
      });

      postitWrap.replaceChildren(note);
    }

    // --- Temas ---
    const themeButtons = theme.list().map((name) => {
      const b = el('button', 'btn btn-chip', name);
      b.type = 'button';
      b.dataset.theme = name;
      themesEl.append(b);
      return b;
    });
    const syncThemes = () =>
      themeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === theme.get())));
    const onThemeClick = (e) => {
      const b = e.target.closest('[data-theme]');
      if (b) theme.set(b.dataset.theme);
    };
    themesEl.addEventListener('click', onThemeClick);
    document.addEventListener('themechange', syncThemes);
    syncThemes();

    // --- Reacción del monito al completar ---
    const handleToggle = (_item, res) => {
      if (!res.undone) speak(monito.say('todoComplete'));
    };

    // --- Tira semanal (7 días de la semana actual) ---
    const onCalendarClick = (e) => {
      const btn = e.target.closest('[data-ymd]');
      if (!btn) return;
      quickTodoModal.openDay(btn.dataset.ymd, { opener: btn, onToggle: handleToggle });
    };
    calendarEl.addEventListener('click', onCalendarClick);

    function renderCalendar() {
      const days = getCurrentWeekDays();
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

    // --- Hoy: solo !done && dueDate !== null && dueDate <= hoy (notas jamás aparecen aquí) ---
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
        selectPostit(docs);
      }),
      subscribeStats((s) => {
        q('level').textContent = s.level;
        q('xp').textContent = s.xp % XP_PER_LEVEL;
        q('coins').textContent = s.coins;
        q('fill').style.transform = `scaleX(${(s.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
      }),
      () => list.destroy(),
      () => petMenu.close(),
      () => document.removeEventListener('themechange', syncThemes),
      () => monitoBtn.removeEventListener('click', onMonitoClick),
      () => monitoBtn.removeEventListener('animationend', onMonitoEnd),
      () => themesEl.removeEventListener('click', onThemeClick),
      () => calendarEl.removeEventListener('click', onCalendarClick),
      () => {
        if (postitClickTimer) clearTimeout(postitClickTimer);
        postitClickTimer = null;
        postitItem = null;
        postitWrap.replaceChildren();
      },
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
