import './home.css';
import { formatTimeHm, getRollingWeekDays, todayYmd } from '../dateUtils.js';
import { getTodoById, getTodos, isTodosLoaded, subscribeTodos, toggleTodo } from '../todosStore.js';
import { quickTodoModal } from '../../ui/quickTodoModal.js';
import { getRiskEvents, riskEventYmd, subscribeRisk } from '../riskStore.js';
import {
  markPostitsDismissed,
  POSTIT_META_KEY,
  resolvePostitSession,
} from './postits.js';

const TAP_DELAY_MS = 240;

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

  mount(container, ctx) {
    let todos = getTodos();
    let riskEvents = getRiskEvents();
    let mounted = true;
    let metaLoaded = false;
    let postitState = null;
    let visiblePostitIds = [];
    const struckIds = new Set();
    let pendingTap = null; // { id, timer }

    container.innerHTML = `
      <section class="home-calendar" aria-label="Próximos 7 días">
        <div class="home-section-head">
          <h2>Próximos 7 días</h2>
          <span class="text-muted" data-role="week-hint">Toca un día</span>
        </div>
        <div class="home-calendar-strip" data-role="calendar"></div>
      </section>
      <div class="home-bottom">
      <section class="home-due">
        <div class="home-section-head">
          <h2>Hoy</h2>
          <span class="text-muted">Risk</span>
        </div>
        <ul class="home-risk-list" data-role="list"></ul>
      </section>
      <section class="home-postits" data-role="postits-section" aria-label="Notas rápidas">
        <div class="home-postits-grid" data-role="postits-grid"></div>
      </section>
      </div>`;

    const q = (r) => container.querySelector(`[data-role="${r}"]`);
    const calendarEl = q('calendar');
    const postitsSection = q('postits-section');
    const postitsGrid = q('postits-grid');

    // Tira móvil de 7 días (Hoy .. Hoy + 6, sin días pasados)
    const onCalendarClick = (e) => {
      const btn = e.target.closest('[data-ymd]');
      if (!btn) return;
      quickTodoModal.openDay(btn.dataset.ymd, { opener: btn });
    };
    calendarEl.addEventListener('click', onCalendarClick);

    function renderCalendar() {
      const days = getRollingWeekDays();
      const countByDay = new Map();
      for (const ev of riskEvents) {
        const ymd = riskEventYmd(ev);
        countByDay.set(ymd, (countByDay.get(ymd) ?? 0) + 1);
      }

      calendarEl.replaceChildren(
        ...days.map((d) => {
          const count = countByDay.get(d.ymd) ?? 0;
          const cls = ['home-day-btn', d.isToday ? 'is-today' : '', count > 0 ? 'has-pending' : '']
            .filter(Boolean)
            .join(' ');
          const btn = el('button', cls);
          btn.type = 'button';
          btn.dataset.ymd = d.ymd;
          btn.setAttribute(
            'aria-label',
            `${d.longLabel} ${d.dayNum}${count ? `, ${count} evento${count > 1 ? 's' : ''} en Risk` : ''}`,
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

    // --- Post-its de notas aleatorias (con cooldown y sin rotar al cambiar de pestaña) ---
    function renderPostits() {
      const byId = new Map(todos.map((t) => [t.id, t]));
      const activeNotes = visiblePostitIds
        .map((id) => byId.get(id))
        .filter((t) => t && !t.done && !t.dueDate && !t.savedToMind && !t.savedToMindSpaceId);

      if (!activeNotes.length) {
        postitsSection.hidden = false;
        postitsGrid.classList.add('is-single');
        const empty = el('div', 'home-postit is-empty');
        empty.dataset.postitId = '__new__';
        empty.tabIndex = 0;
        empty.setAttribute('aria-label', 'Hoja de notas vacía');
        postitsGrid.replaceChildren(empty);
        return;
      }

      postitsSection.hidden = false;
      postitsGrid.classList.toggle('is-single', activeNotes.length === 1);
      postitsGrid.replaceChildren(
        ...activeNotes.map((note, idx) => {
          const isStruck = struckIds.has(note.id);
          const tiltCls = idx % 2 === 0 ? 'is-tilt-left' : 'is-tilt-right';
          const btn = el('button', `home-postit ${tiltCls}${isStruck ? ' is-struck' : ''}`);
          btn.type = 'button';
          btn.dataset.postitId = note.id;
          btn.setAttribute('aria-pressed', String(isStruck));
          btn.setAttribute(
            'aria-label',
            `${note.title}. ${isStruck ? 'Tachada, se completará al salir de Home.' : 'Un toque para tachar, dos toques para crear nueva nota.'}`,
          );

          const textEl = el('span', 'home-postit-text', note.title);
          const footEl = el(
            'span',
            'home-postit-foot',
            isStruck ? '✓ Se completará al salir' : 'Nota',
          );
          btn.append(textEl, footEl);
          return btn;
        }),
      );
    }

    function evaluatePostits() {
      if (!mounted || !metaLoaded) return;
      if (!isTodosLoaded() && todos.length === 0) return;

      const { visibleIds, state, shouldPersist } = resolvePostitSession({
        todos,
        savedState: postitState,
      });
      visiblePostitIds = visibleIds;
      postitState = state;
      if (shouldPersist && state) {
        ctx.repo.setLocalMeta(POSTIT_META_KEY, state).catch(() => {});
      }
      renderPostits();
    }

    function toggleStrike(id) {
      if (!mounted) return;
      if (struckIds.has(id)) struckIds.delete(id);
      else struckIds.add(id);
      renderPostits();
    }

    function clearPendingTap() {
      if (pendingTap) {
        clearTimeout(pendingTap.timer);
        pendingTap = null;
      }
    }

    function openQuickNoteModal(opener) {
      quickTodoModal.openCreate({
        heading: 'Nueva nota rápida',
        placeholder: 'Escribe una nota rápida...',
        opener,
        onCreate: () => {
          postitState = null;
          evaluatePostits();
        },
      });
    }

    // Detector limpio de 1 toque vs 2 toques: evita que el doble tap dispare el tachado simple.
    const onPostitsClick = (e) => {
      const btn = e.target.closest('[data-postit-id]');
      if (!btn) return;
      const id = btn.dataset.postitId;
      if (!id) return;

      if (id === '__new__') {
        if (pendingTap && pendingTap.id === '__new__') {
          clearPendingTap();
          openQuickNoteModal(btn);
          return;
        }
        pendingTap = {
          id: '__new__',
          timer: setTimeout(() => {
            pendingTap = null;
          }, TAP_DELAY_MS),
        };
        return;
      }

      if (pendingTap && pendingTap.id === id) {
        clearPendingTap();
        openQuickNoteModal(btn);
        return;
      }

      if (pendingTap && pendingTap.id !== id) {
        const prevId = pendingTap.id;
        clearPendingTap();
        toggleStrike(prevId);
      }

      pendingTap = {
        id,
        timer: setTimeout(() => {
          pendingTap = null;
          toggleStrike(id);
          setTimeout(() => {
            const item = getTodoById(id);
            if (item && !item.done) toggleTodo(id);
            evaluatePostits();
          }, 300);
        }, TAP_DELAY_MS),
      };
    };
    postitsGrid.addEventListener('click', onPostitsClick);
    const onPostitsDblClick = (e) => {
      const btn = e.target.closest('[data-postit-id]');
      if (!btn) return;
      e.preventDefault();
      clearPendingTap();
      openQuickNoteModal(btn);
    };
    postitsGrid.addEventListener('dblclick', onPostitsDblClick);

    // Al salir de Home (cambio de ruta/unmount o cierre de pestaña), confirma las notas tachadas
    // marcándolas como hechas en todosStore (sin borrarlas de Firestore para no perder datos).
    function commitStruckNotes() {
      clearPendingTap();
      if (!struckIds.size) return;
      const toCommit = [...struckIds];
      struckIds.clear();

      if (postitState) {
        postitState = markPostitsDismissed(postitState, toCommit);
        ctx.repo.setLocalMeta(POSTIT_META_KEY, postitState).catch(() => {});
      }

      for (const id of toCommit) {
        const item = getTodoById(id);
        if (item && !item.done) {
          toggleTodo(id);
        }
      }
    }

    window.addEventListener('pagehide', commitStruckNotes);

    ctx.repo
      .getLocalMeta(POSTIT_META_KEY)
      .then((saved) => {
        if (!mounted) return;
        postitState = saved;
        metaLoaded = true;
        evaluatePostits();
      })
      .catch(() => {
        if (!mounted) return;
        metaLoaded = true;
        evaluatePostits();
      });

    // Hoy: eventos de Risk cuya fecha local es hoy (orden por hora).
    const listEl = q('list');

    function renderDueNow() {
      const today = todayYmd();
      const items = riskEvents
        .filter((ev) => riskEventYmd(ev) === today)
        .sort((a, b) => a.targetAt - b.targetAt);
      if (!items.length) {
        const empty = el('li', 'home-risk-empty text-muted', 'Nada en Risk para hoy 🎉');
        listEl.replaceChildren(empty);
        return;
      }
      listEl.replaceChildren(
        ...items.map((ev) => {
          const li = el('li', 'home-risk-item');
          li.append(
            el('span', 'home-risk-title', ev.title),
            el('span', 'home-risk-meta text-muted', `${formatTimeHm(ev.targetAt)} · Imp. ${ev.importance}`),
          );
          return li;
        }),
      );
    }

    cleanup = [
      subscribeTodos((docs) => {
        todos = docs;
        evaluatePostits();
      }),
      subscribeRisk((events) => {
        riskEvents = events;
        renderCalendar();
        renderDueNow();
      }),
      () => {
        mounted = false;
        commitStruckNotes();
      },
      () => window.removeEventListener('pagehide', commitStruckNotes),
      () => calendarEl.removeEventListener('click', onCalendarClick),
      () => postitsGrid.removeEventListener('click', onPostitsClick),
      () => postitsGrid.removeEventListener('dblclick', onPostitsDblClick),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
