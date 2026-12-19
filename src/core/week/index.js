import './week.css';
import { addReward, rewardFor, BLOCK_REWARD } from '../progression.js';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // getDay: 0=domingo
  return d;
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

let cleanup = [];

export default {
  id: 'week',
  meta: { title: 'Week', icon: 'week' },

  mount(container, ctx) {
    const { repo } = ctx;
    const now = new Date();
    const monday = mondayOf(now);
    const weekKey = ymd(monday); // identifica la semana actual; las rutinas se reinician cada semana
    const dates = DAYS.map((_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
    const todayIdx = (now.getDay() + 6) % 7;

    let blocks = [];
    let tasks = [];
    let day = todayIdx;
    let editingId = null;

    container.innerHTML = `
      <h1>Week</h1>
      <div class="week-days" role="group" aria-label="Días de la semana"></div>
      <h2 class="week-day-title" data-role="title"></h2>
      <form class="card week-form" data-role="form">
        <input name="title" required maxlength="100" placeholder="Nuevo bloque o rutina" aria-label="Título" />
        <div class="week-form-row">
          <input type="time" name="time" aria-label="Hora (opcional)" />
          <button type="submit" class="btn btn-primary" data-role="submit">Agregar</button>
          <button type="button" class="btn btn-ghost" data-role="cancel" hidden>Cancelar</button>
        </div>
      </form>
      <ul class="week-list"></ul>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const form = q('form');
    const list = container.querySelector('.week-list');
    const daysEl = container.querySelector('.week-days');

    dates.forEach((d, i) => {
      const b = el('button', 'btn btn-chip week-day');
      b.type = 'button';
      b.dataset.day = i;
      b.append(el('span', 'week-day-name', DAYS[i]), el('span', 'week-day-num', String(d.getDate())));
      if (i === todayIdx) b.classList.add('is-today');
      daysEl.append(b);
    });
    daysEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]');
      if (!b) return;
      day = Number(b.dataset.day);
      resetForm();
      render();
    });

    function resetForm() {
      editingId = null;
      form.reset();
      q('submit').textContent = 'Agregar';
      q('cancel').hidden = true;
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = form.title.value.trim();
      if (!title) return;
      const prev = blocks.find((b) => b.id === editingId);
      await repo.save('week', {
        ...(prev ?? { createdAt: Date.now(), doneWeek: null, rewardedWeek: null }),
        day: prev ? prev.day : day,
        title,
        time: form.time.value || '',
      });
      resetForm();
    });
    q('cancel').addEventListener('click', resetForm);

    function floatText(anchor, text) {
      const f = el('span', 'float-reward', text);
      f.addEventListener('animationend', () => f.remove());
      anchor.append(f);
    }

    async function reward(card, r) {
      const { leveledUp } = await addReward(r);
      floatText(card, `+${r.xp} XP · +${r.coins} 🪙${leveledUp ? ' · ¡Nivel!' : ''}`);
    }

    list.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const card = btn.closest('[data-id]');
      const kind = card.dataset.kind;
      const id = card.dataset.id;
      const action = btn.dataset.action;

      if (kind === 'task') {
        const t = tasks.find((x) => x.id === id);
        if (!t || action !== 'complete') return;
        const r = rewardFor(t.priority);
        await repo.save('tasks', { ...t, status: 'done', completedAt: Date.now(), rewarded: true });
        if (!t.rewarded) await reward(card, r);
        return;
      }

      const b = blocks.find((x) => x.id === id);
      if (!b) return;
      if (action === 'complete') {
        await repo.save('week', { ...b, doneWeek: weekKey, rewardedWeek: weekKey });
        if (b.rewardedWeek !== weekKey) await reward(card, BLOCK_REWARD); // una vez por semana
      } else if (action === 'reopen') {
        await repo.save('week', { ...b, doneWeek: null });
      } else if (action === 'delete') {
        await repo.remove('week', id);
      } else if (action === 'edit') {
        editingId = id;
        form.title.value = b.title;
        form.time.value = b.time;
        q('submit').textContent = 'Guardar';
        q('cancel').hidden = false;
        form.title.focus();
      }
    });

    const mk = (cls, action, label) => {
      const b = el('button', `btn btn-sm ${cls}`, label);
      b.type = 'button';
      b.dataset.action = action;
      return b;
    };

    function blockCard(b) {
      const done = b.doneWeek === weekKey;
      const li = el('li', `card week-item${done ? ' is-done' : ''}`);
      li.dataset.id = b.id;
      li.dataset.kind = 'block';
      const head = el('div', 'week-head');
      head.append(el('span', 'week-title', b.title));
      if (b.time) head.append(el('span', 'badge', b.time));
      const actions = el('div', 'week-actions');
      if (done) actions.append(mk('btn-ghost', 'reopen', 'Reabrir'));
      else actions.append(mk('btn-xp', 'complete', `Hecho +${BLOCK_REWARD.xp} XP`));
      actions.append(mk('btn-edit', 'edit', 'Editar'), mk('btn-ghost', 'delete', 'Eliminar'));
      li.append(head, actions);
      return li;
    }

    function taskCard(t) {
      const done = t.status === 'done';
      const li = el('li', `card week-item week-task${done ? ' is-done' : ''}`);
      li.dataset.id = t.id;
      li.dataset.kind = 'task';
      const head = el('div', 'week-head');
      head.append(el('span', 'week-title', t.title), el('span', 'badge', 'Tarea'));
      li.append(head);
      if (!done) {
        const actions = el('div', 'week-actions');
        actions.append(mk('btn-xp', 'complete', `Completar +${rewardFor(t.priority).xp} XP`));
        li.append(actions);
      }
      return li;
    }

    function render() {
      for (const b of daysEl.children) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === day));
      q('title').textContent = `${DAY_NAMES[day]} ${dates[day].getDate()}`;

      const dayBlocks = blocks
        .filter((b) => b.day === day)
        .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.createdAt - b.createdAt);
      const iso = ymd(dates[day]);
      const dayTasks = tasks.filter((t) => t.dueDate === iso).sort((a, b) => (a.status === 'done') - (b.status === 'done'));

      if (!dayBlocks.length && !dayTasks.length) {
        list.replaceChildren(el('li', 'week-empty text-muted', 'Nada planeado para este día.'));
        return;
      }
      list.replaceChildren(...dayBlocks.map(blockCard), ...dayTasks.map(taskCard));
    }

    cleanup = [
      repo.subscribe('week', (docs) => {
        blocks = docs;
        render();
      }),
      repo.subscribe('tasks', (docs) => {
        tasks = docs;
        render();
      }),
    ];
    render();
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
