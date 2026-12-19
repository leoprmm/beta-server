import './home.css';
import {
  subscribeStats,
  completeTask,
  completeBlock,
  computeStreak,
  currentWeekKey,
  rewardFor,
  BLOCK_REWARD,
  XP_PER_LEVEL,
} from '../progression.js';

const RANK = { alta: 0, media: 1, baja: 2 };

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
    let blocks = [];
    let stats = { xp: 0, level: 1, coins: 0 };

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
        <ul class="home-list" data-role="list"></ul>
      </section>
      <section class="card home-themes">
        <span class="text-muted">Tema</span>
        <div class="home-theme-chips" data-role="themes"></div>
      </section>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const bubble = q('bubble');
    const monitoBtn = q('monito');
    const list = q('list');
    const themesEl = q('themes');

    // --- Monito ---
    function speak(text) {
      bubble.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth; // reinicia la animación (transform + opacity)
      bubble.classList.add('pop');
    }

    function contextPhrase() {
      const pending = tasks.filter((t) => t.status !== 'done').length;
      const streak = computeStreak(tasks);
      const pool = ['idle'];
      if (!pending) pool.push('noPending', 'noPending');
      if (streak >= 2) pool.push('streak', 'streak');
      const key = pool[Math.floor(Math.random() * pool.length)];
      return monito.say(key, { n: streak });
    }

    monitoBtn.addEventListener('click', () => {
      monitoBtn.classList.remove('bounce');
      void monitoBtn.offsetWidth;
      monitoBtn.classList.add('bounce');
      speak(contextPhrase());
    });
    monitoBtn.addEventListener('animationend', () => monitoBtn.classList.remove('bounce'));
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
    themesEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-theme]');
      if (b) theme.set(b.dataset.theme);
    });
    document.addEventListener('themechange', syncThemes);
    syncThemes();

    // --- Hoy ---
    function floatText(anchor, r) {
      const f = el('span', 'float-reward', `+${r.xp} XP · +${r.coins} 🪙${r.leveledUp ? ' · ¡Nivel!' : ''}`);
      f.addEventListener('animationend', () => f.remove());
      anchor.append(f);
    }

    list.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action="complete"]');
      if (!btn) return;
      const card = btn.closest('[data-id]');
      const id = card.dataset.id;
      let r;
      if (card.dataset.kind === 'task') {
        const t = tasks.find((x) => x.id === id);
        if (t) r = await completeTask(t);
      } else {
        const b = blocks.find((x) => x.id === id);
        if (b) r = await completeBlock(b);
      }
      if (r) floatText(card, r);
      speak(monito.say('taskComplete'));
    });

    function item(kind, doc, title, badge, label) {
      const li = el('li', 'card home-item');
      li.dataset.kind = kind;
      li.dataset.id = doc.id;
      const row = el('div', 'home-item-row');
      row.append(el('span', 'home-item-title', title), el('span', 'badge', badge));
      const b = el('button', 'btn btn-sm btn-xp', label);
      b.type = 'button';
      b.dataset.action = 'complete';
      li.append(row, b);
      return li;
    }

    function renderToday() {
      const weekKey = currentWeekKey();
      const dayIdx = (new Date().getDay() + 6) % 7;

      const topTasks = tasks
        .filter((t) => t.status !== 'done')
        .sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
        .slice(0, 3);
      const todayBlocks = blocks
        .filter((b) => b.day === dayIdx && b.doneWeek !== weekKey)
        .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));

      const nodes = [
        ...topTasks.map((t) => item('task', t, t.title, t.priority, `Completar +${rewardFor(t.priority).xp} XP`)),
        ...todayBlocks.map((b) => item('block', b, b.title, b.time || 'Bloque', `Hecho +${BLOCK_REWARD.xp} XP`)),
      ];
      list.replaceChildren(...(nodes.length ? nodes : [el('li', 'home-empty text-muted', 'Nada pendiente por hoy 🎉')]));
    }

    cleanup = [
      repo.subscribe('tasks', (docs) => {
        tasks = docs;
        renderToday();
      }),
      repo.subscribe('week', (docs) => {
        blocks = docs;
        renderToday();
      }),
      subscribeStats((s) => {
        stats = s;
        q('level').textContent = s.level;
        q('xp').textContent = s.xp % XP_PER_LEVEL;
        q('coins').textContent = s.coins;
        q('fill').style.transform = `scaleX(${(s.xp % XP_PER_LEVEL) / XP_PER_LEVEL})`;
      }),
      () => document.removeEventListener('themechange', syncThemes),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
