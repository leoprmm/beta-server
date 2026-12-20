// Módulo exclusivo de administrador: buzón de mensajes "Tell Leo".
// Consume datos exclusivamente vía ctx.repo (sin Firebase/localStorage directos).
import './tell.css';
import { createTodo } from '../../core/todosStore.js';

const DELETE_EXIT_MS = 220;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const TRASH_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
`;

const EMPTY = {
  unread: 'No hay mensajes nuevos.',
  read: 'No hay mensajes leídos.',
  all: 'Aún no hay mensajes en Tell Leo.',
};

function formatLocalDateTime(ts) {
  const d = new Date(typeof ts === 'number' ? ts : Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const day = d.getDate();
  const mon = MONTHS[d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} · ${hh}:${mm}`;
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

let cleanup = [];

export default {
  id: 'tell',
  meta: { title: 'Tell', icon: 'tell' },

  mount(container, ctx) {
    if (!ctx.user?.isAdmin) {
      container.innerHTML = `
        <h1>Tell</h1>
        <p class="card text-muted">Acceso restringido a administración.</p>`;
      cleanup = [];
      return;
    }

    let messages = [];
    let filter = 'unread'; // 'unread' | 'read' | 'all'
    let loadError = '';
    const savedToMindIds = new Set();
    const exitingTimers = new Map(); // id -> { timer, finish }

    container.innerHTML = `
      <div class="tell-head-bar">
        <div class="tell-title-wrap">
          <h1>Tell</h1>
          <span class="tell-admin-pill">Admin</span>
        </div>
      </div>
      <div class="tell-filters" role="group" aria-label="Filtrar mensajes">
        <button type="button" class="btn btn-chip" data-filter="unread" aria-pressed="true">Nuevos (0)</button>
        <button type="button" class="btn btn-chip" data-filter="read" aria-pressed="false">Leídos</button>
        <button type="button" class="btn btn-chip" data-filter="all" aria-pressed="false">Todos</button>
      </div>
      <p class="tell-error" data-role="error" hidden></p>
      <ul class="tell-list" data-role="list"></ul>`;

    const filtersEl = container.querySelector('.tell-filters');
    const unreadBtn = filtersEl.querySelector('[data-filter="unread"]');
    const errorEl = container.querySelector('[data-role="error"]');
    const listEl = container.querySelector('[data-role="list"]');

    function matchesFilter(msg) {
      if (filter === 'unread') return !msg.read;
      if (filter === 'read') return Boolean(msg.read);
      return true;
    }

    function setCardDisabled(li, disabled) {
      for (const b of li.querySelectorAll('button')) {
        b.disabled = disabled;
      }
    }

    function createCard(msg) {
      const li = el('li', 'card tell-card');
      li.dataset.id = msg.id;

      const top = el('div', 'tell-card-top');
      const badges = el('div', 'tell-card-badges');
      const tagEl = el('span', 'tell-tag');
      const unreadDot = el('span', 'tell-unread-dot');
      unreadDot.setAttribute('aria-label', 'Nuevo');
      badges.append(unreadDot, tagEl);
      const dateEl = el('span', 'tell-date text-muted');
      top.append(badges, dateEl);

      const senderRow = el('div', 'tell-sender text-muted');
      const userEl = el('strong', 'tell-username');
      const emailEl = el('span', 'tell-email');
      const originEl = el('span', 'tell-origin');
      senderRow.append(userEl, emailEl, originEl);

      const bodyEl = el('p', 'tell-message');

      const actions = el('div', 'tell-card-actions');
      const toggleBtn = el('button', 'btn btn-sm btn-ghost tell-read-btn');
      toggleBtn.type = 'button';
      toggleBtn.dataset.action = 'toggle-read';

      const mindBtn = el('button', 'btn btn-sm tell-mind-btn');
      mindBtn.type = 'button';
      mindBtn.dataset.action = 'to-mind';

      const deleteBtn = el('button', 'todo-icon-btn todo-delete-btn tell-delete-btn');
      deleteBtn.type = 'button';
      deleteBtn.dataset.action = 'delete';
      deleteBtn.setAttribute('aria-label', 'Eliminar');
      deleteBtn.title = 'Eliminar';
      deleteBtn.innerHTML = TRASH_ICON;

      actions.append(toggleBtn, mindBtn, deleteBtn);
      li.append(top, senderRow, bodyEl, actions);
      li._refs = { tagEl, unreadDot, dateEl, userEl, emailEl, originEl, bodyEl, toggleBtn, mindBtn, deleteBtn };
      return li;
    }

    function patchCard(li, msg) {
      const { tagEl, unreadDot, dateEl, userEl, emailEl, originEl, bodyEl, toggleBtn, mindBtn } = li._refs;
      const isExiting = exitingTimers.has(msg.id);
      const tag = msg.tag || 'Comentario';

      li.classList.toggle('is-unread', !msg.read);
      li.classList.toggle('tell-card--exiting', isExiting);
      setCardDisabled(li, isExiting);

      tagEl.textContent = tag;
      tagEl.dataset.tag = tag.toLowerCase();
      unreadDot.hidden = Boolean(msg.read);
      dateEl.textContent = formatLocalDateTime(msg.createdAt);

      const uname = msg.username ? `@${msg.username}` : 'Usuario';
      userEl.textContent = uname;
      emailEl.textContent = msg.email ? `· ${msg.email}` : '';
      emailEl.hidden = !msg.email;
      originEl.textContent = msg.activeModule ? `desde ${msg.activeModule}` : '';
      originEl.hidden = !msg.activeModule;

      bodyEl.textContent = msg.message || '';

      toggleBtn.textContent = msg.read ? 'Marcar nuevo' : 'Marcar leído';
      const savedMind = savedToMindIds.has(msg.id);
      mindBtn.textContent = savedMind ? 'Guardado en Mind ✓' : '+ Mind';
      mindBtn.classList.toggle('is-saved', savedMind);
      if (savedMind) mindBtn.disabled = true;
    }

    function render() {
      const unreadCount = messages.filter((m) => !m.read).length;
      unreadBtn.textContent = `Nuevos (${unreadCount})`;

      for (const b of filtersEl.children) {
        b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
      }

      errorEl.textContent = loadError;
      errorEl.hidden = !loadError;

      const shown = messages.filter(matchesFilter);
      const existingCards = new Map();
      for (const card of listEl.querySelectorAll('li.tell-card[data-id]')) {
        if (card._refs) existingCards.set(card.dataset.id, card);
      }

      if (!shown.length) {
        const onlyEmpty =
          listEl.childElementCount === 1 && listEl.firstElementChild?.classList.contains('tell-empty');
        if (onlyEmpty) {
          listEl.firstElementChild.textContent = EMPTY[filter];
        } else {
          listEl.replaceChildren(el('li', 'tell-empty text-muted', EMPTY[filter]));
        }
        return;
      }

      const ordered = shown.map((msg) => {
        const card = existingCards.get(msg.id) ?? createCard(msg);
        patchCard(card, msg);
        return card;
      });

      for (let i = listEl.children.length - 1; i >= 0; i--) {
        const child = listEl.children[i];
        if (!ordered.includes(child)) child.remove();
      }
      ordered.forEach((card, i) => {
        if (listEl.children[i] !== card) {
          listEl.insertBefore(card, listEl.children[i] ?? null);
        }
      });
    }

    async function toggleRead(msg) {
      const prevRead = Boolean(msg.read);
      const nextRead = !prevRead;
      messages = messages.map((m) => (m.id === msg.id ? { ...m, read: nextRead } : m));
      render();
      try {
        await ctx.repo.updateTellMessage(msg.id, { read: nextRead });
      } catch (err) {
        console.error('[tell] error al actualizar leído, revirtiendo:', err);
        messages = messages.map((m) => (m.id === msg.id ? { ...m, read: prevRead } : m));
        render();
      }
    }

    async function sendToMind(msg, btn) {
      if (savedToMindIds.has(msg.id)) return;
      btn.disabled = true;
      try {
        const created = await createTodo({ title: msg.message, dueDate: null });
        if (created) {
          savedToMindIds.add(msg.id);
          render();
        } else {
          btn.disabled = false;
        }
      } catch (err) {
        console.error('[tell] error al guardar en Mind:', err);
        btn.disabled = false;
      }
    }

    async function commitDelete(id) {
      const target = messages.find((m) => m.id === id);
      if (!target) return;
      messages = messages.filter((m) => m.id !== id);
      render();
      try {
        await ctx.repo.removeTellMessage(id);
      } catch (err) {
        console.error('[tell] error al eliminar mensaje, revirtiendo:', err);
        if (!messages.some((m) => m.id === target.id)) {
          messages = [...messages, target].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
          render();
        }
      }
    }

    function animateAndDelete(li, id) {
      if (exitingTimers.has(id)) return;
      setCardDisabled(li, true);

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (prefersReduced || !li) {
        commitDelete(id);
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const entry = exitingTimers.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          exitingTimers.delete(id);
        }
        li.removeEventListener('transitionend', onEnd);
        commitDelete(id);
      };

      const onEnd = (ev) => {
        if (ev.target === li && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
          finish();
        }
      };

      const timer = setTimeout(finish, DELETE_EXIT_MS + 30);
      exitingTimers.set(id, { timer, finish });
      li.addEventListener('transitionend', onEnd);
      li.classList.add('tell-card--exiting');
    }

    const onFilterClick = (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      filter = btn.dataset.filter;
      render();
    };
    filtersEl.addEventListener('click', onFilterClick);

    const onListClick = async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const li = btn.closest('li.tell-card[data-id]');
      const id = li?.dataset.id;
      if (!id || exitingTimers.has(id)) return;
      const msg = messages.find((m) => m.id === id);
      if (!msg) return;

      const action = btn.dataset.action;
      if (action === 'toggle-read') {
        await toggleRead(msg);
      } else if (action === 'to-mind') {
        await sendToMind(msg, btn);
      } else if (action === 'delete') {
        animateAndDelete(li, id);
      }
    };
    listEl.addEventListener('click', onListClick);

    const unsub = ctx.repo.subscribeTellMessages(
      (docs) => {
        loadError = '';
        messages = [...docs].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        render();
      },
      () => {
        loadError = 'No se pudieron cargar los mensajes de Tell Leo.';
        render();
      },
    );

    render();

    cleanup = [
      unsub,
      () => {
        for (const entry of exitingTimers.values()) {
          entry.finish();
        }
        exitingTimers.clear();
      },
      () => filtersEl.removeEventListener('click', onFilterClick),
      () => listEl.removeEventListener('click', onListClick),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
