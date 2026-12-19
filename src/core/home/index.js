import './home.css';
import { subscribeStats, computeStreak, XP_PER_LEVEL } from '../progression.js';
import { createTaskList, normalize, todayStr } from '../taskUi.js';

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
    let tasks = [];

    container.innerHTML = `
      <h1>Home</h1>
      <section class="card monito-card">
        <button type="button" class="monito-btn" data-role="monito" aria-label="Tocar al monito">${AVATAR}</button>
        <p class="monito-bubble" data-role="bubble"></p>
      </section>
      <section class="card home-stats" aria-label="Progreso">
        <div class="home-stats-row">
          <strong>Nivel <span data-role="level">1</span></strong>
          <span class="text-muted"><span data-role="xp">0</span>/${XP_PER_LEVEL} XP · <span data-role="coins">0</span> 🪙</span>
        </div>
        <div class="xp-bar"><div class="xp-fill" data-role="fill"></div></div>
      </section>
      <section class="home-today">
        <h2>Hoy</h2>
        <div data-role="list"></div>
      </section>
      <section class="card home-themes">
        <span class="text-muted">Tema</span>
        <div class="home-theme-chips" data-role="themes"></div>
      </section>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const bubble = q('bubble');
    const monitoBtn = q('monito');
    const themesEl = q('themes');

    // --- Monito ---
    function speak(text) {
      bubble.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth; // reinicia la animación (transform + opacity)
      bubble.classList.add('pop');
    }

    function contextPhrase() {
      const pending = tasks.filter((t) => !t.completed).length;
      const streak = computeStreak(tasks);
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
    };
    const onMonitoEnd = () => monitoBtn.classList.remove('bounce');
    monitoBtn.addEventListener('click', onMonitoClick);
    monitoBtn.addEventListener('animationend', onMonitoEnd);
    speak(monito.greeting());

    // --- Temas ---
    const themeButtons = theme.list().map((name) => {
      const b = el('button', 'btn btn-chip', name);
      b.type = 'button';
      b.dataset.theme = name;
      themesEl.append(b);
      return b;
    });
    const syncThemes = () => themeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === theme.get())));
    const onThemeClick = (e) => {
      const b = e.target.closest('[data-theme]');
      if (b) theme.set(b.dataset.theme);
    };
    themesEl.addEventListener('click', onThemeClick);
    document.addEventListener('themechange', syncThemes);
    syncThemes();

    // --- Hoy: lee pendientes y reminders de "tasks" ---
    const list = createTaskList(q('list'), {
      repo,
      onToggle: (_item, res) => {
        if (!res.undone) speak(monito.say('taskComplete'));
      },
    });

    function renderToday() {
      const today = todayStr();
      const active = tasks.filter((t) => !t.completed);
      // Vencidos y de hoy primero, luego los próximos; máximo 3.
      const pending = active
        .filter((t) => t.kind === 'pending')
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
        .filter((t, _i, all) => (all.some((x) => x.dueDate && x.dueDate <= today) ? t.dueDate && t.dueDate <= today : true))
        .slice(0, 3);
      const reminders = active
        .filter((t) => t.kind === 'reminder')
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
        .slice(0, 2);
      list.render([{ items: [...pending, ...reminders] }], 'Nada pendiente por hoy 🎉');
    }

    cleanup = [
      repo.subscribe('tasks', (docs) => {
        tasks = docs.map(normalize);
        renderToday();
      }),
      subscribeStats((s) => {
        q('level').textContent = s.level;
        q('xp').textContent = s.xp % XP_PER_LEVEL;
        q('coins').textContent = s.coins;
        q('fill').style.transform = `scaleX(${(s.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
      }),
      () => list.destroy(),
      () => document.removeEventListener('themechange', syncThemes),
      () => monitoBtn.removeEventListener('click', onMonitoClick),
      () => monitoBtn.removeEventListener('animationend', onMonitoEnd),
      () => themesEl.removeEventListener('click', onThemeClick),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
