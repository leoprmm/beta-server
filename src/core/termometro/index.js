// Módulo core Risk (antes Termómetro; id y colección se conservan): eventos con cuenta regresiva, importancia (1-5) y progreso (placeholder V1).
// Persiste en users/{uid}/termometroEvents vía ctx.repo (sin Firebase/localStorage directos).
// Un solo setInterval mientras el módulo está montado; se destruye en unmount().
import './termometro.css';
import { iconSvg } from '../../shell/icons.js';
import {
  createMindSpace,
  deleteMindSpace,
  findSpaceByLinkedEvent,
  subscribeMindSpaces,
} from '../mindStore.js';
import {
  clampImportance,
  DEFAULT_IMPORTANCE,
  defaultTargetAt,
  formatRemaining,
  formatTarget,
  getDangerState,
  IMPORTANCE_MAX,
  IMPORTANCE_MIN,
  importanceColorToken,
  normalizeEvent,
  parseLocalInputValue,
  sortEvents,
  toLocalInputValue,
} from './logic.js';

const COLLECTION = 'termometroEvents';
const TICK_MS = 30 * 1000;
const CONFIRM_MS = 4000;
const LEVELS = Array.from({ length: IMPORTANCE_MAX - IMPORTANCE_MIN + 1 }, (_, i) => i + IMPORTANCE_MIN);

const PENCIL_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
`;

const TRASH_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
`;

const MIND_ICON = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 5a3.5 3.5 0 0 0-6.5 1.8A3.5 3.5 0 0 0 4 10.5a3.5 3.5 0 0 0 1.2 5.7A3.8 3.8 0 0 0 12 18.5a3.8 3.8 0 0 0 6.8-2.3A3.5 3.5 0 0 0 20 10.5a3.5 3.5 0 0 0-1.5-3.7A3.5 3.5 0 0 0 12 5z"/>
    <path d="M12 5.5v13"/>
  </svg>
`;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

const levelColor = (importance) => importanceColorToken(importance);

let cleanup = [];

export default {
  id: 'termometro',
  meta: { title: 'Risk', icon: 'termometro' },

  mount(container, ctx) {
    let events = [];
    let loaded = false;
    let active = true;
    let mindSpaces = [];

    let confirmId = null;
    let confirmTimer = null;
    let timeRefs = []; // { ev, card, hoursEl, labelEl } de las tarjetas visibles

    // Estado del modal
    let modalOpen = false;
    let editingId = null;
    let importance = DEFAULT_IMPORTANCE;
    let openerEditId = null; // id del evento cuyo botón "editar" abrió el modal (null = botón "ADD")

    container.innerHTML = `
      <header class="termo-head">
        <div class="termo-title-wrap">
          <span class="termo-logo" aria-hidden="true">${iconSvg('termometro', 38)}</span>
          <h1>Risk</h1>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-role="add" aria-label="Agregar evento">ADD</button>
      </header>
      <p class="termo-sub text-muted">Cuenta regresiva de tus eventos importantes</p>
      <p class="termo-error" data-role="error" role="alert" hidden></p>
      <ul class="termo-list" data-role="list"></ul>`;

    const addBtn = container.querySelector('[data-role="add"]');
    const errorEl = container.querySelector('[data-role="error"]');
    const listEl = container.querySelector('[data-role="list"]');

    // El modal cuelga de <body>: .view anima con transform y eso rompería position: fixed.
    const backdrop = el('div', 'termo-backdrop');
    const modal = el('div', 'termo-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'termo-modal-title');
    modal.inert = true;
    modal.innerHTML = `
      <div class="termo-modal-head">
        <h2 id="termo-modal-title" data-role="m-title"></h2>
        <button type="button" class="btn btn-sm btn-ghost" data-role="m-close">Cerrar</button>
      </div>
      <form class="termo-form" data-role="form" novalidate>
        <label class="termo-field">
          <span class="termo-label">Nombre</span>
          <input type="text" name="title" maxlength="80" autocomplete="off" placeholder="Ej. Entrega del proyecto" />
        </label>
        <label class="termo-field">
          <span class="termo-label">Fecha y hora</span>
          <input type="datetime-local" name="targetAt" />
        </label>
        <div class="termo-field">
          <span class="termo-label" id="termo-imp-label">Importancia</span>
          <div class="termo-imp-picker" role="radiogroup" aria-labelledby="termo-imp-label" data-role="imp"></div>
          <span class="termo-hint text-muted">1 baja · 5 crítica</span>
        </div>
        <p class="termo-form-error" data-role="m-error" role="alert" hidden></p>
        <div class="termo-footer">
          <button type="button" class="btn btn-sm btn-ghost" data-role="m-cancel">Cancelar</button>
          <button type="submit" class="btn btn-sm btn-primary" data-role="m-submit">Agregar</button>
        </div>
      </form>`;
    document.body.append(backdrop, modal);

    const mTitle = modal.querySelector('[data-role="m-title"]');
    const mClose = modal.querySelector('[data-role="m-close"]');
    const mCancel = modal.querySelector('[data-role="m-cancel"]');
    const mSubmit = modal.querySelector('[data-role="m-submit"]');
    const mError = modal.querySelector('[data-role="m-error"]');
    const form = modal.querySelector('[data-role="form"]');
    const titleInput = form.elements.title;
    const dateInput = form.elements.targetAt;
    const impPicker = modal.querySelector('[data-role="imp"]');

    for (const level of LEVELS) {
      const b = el('button', 'termo-imp-btn', String(level));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `Importancia ${level} de ${IMPORTANCE_MAX}`);
      b.dataset.level = String(level);
      b.style.setProperty('--lvl', levelColor(level));
      impPicker.append(b);
    }

    function setImportance(next, { focus = false } = {}) {
      importance = clampImportance(next);
      for (const b of impPicker.children) {
        const on = Number(b.dataset.level) === importance;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      }
    }

    function showFormError(msg) {
      mError.textContent = msg;
      mError.hidden = !msg;
    }

    function showPageError(msg) {
      errorEl.textContent = msg;
      errorEl.hidden = !msg;
    }

    // --- Modal ---
    function onDocKeyDown(e) {
      if (e.key === 'Escape') closeModal();
    }

    function setModalOpen(next) {
      modalOpen = next;
      backdrop.classList.toggle('open', next);
      modal.classList.toggle('open', next);
      modal.inert = !next;
      if (next) document.addEventListener('keydown', onDocKeyDown);
      else document.removeEventListener('keydown', onDocKeyDown);
    }

    function openCreate() {
      openerEditId = null;
      editingId = null;
      mTitle.textContent = 'Nuevo evento';
      mSubmit.textContent = 'Agregar';
      titleInput.value = '';
      dateInput.value = toLocalInputValue(defaultTargetAt());
      setImportance(DEFAULT_IMPORTANCE);
      showFormError('');
      setModalOpen(true);
      titleInput.focus();
    }

    function openEdit(ev) {
      openerEditId = ev.id;
      editingId = ev.id;
      mTitle.textContent = 'Editar evento';
      mSubmit.textContent = 'Guardar';
      titleInput.value = ev.title;
      dateInput.value = toLocalInputValue(ev.targetAt);
      setImportance(ev.importance);
      showFormError('');
      setModalOpen(true);
      titleInput.focus();
      titleInput.select();
    }

    function closeModal() {
      if (!modalOpen) return;
      setModalOpen(false);
      editingId = null;
      // Devuelve el foco al botón que abrió el modal; la lista se re-renderiza, así que se busca por id.
      const back = openerEditId ? cardButton(openerEditId, 'edit') : addBtn;
      openerEditId = null;
      back?.focus();
    }

    // Cierra al instante y persiste en segundo plano: con Firestore offline un `await` no resolvería
    // hasta tener red, y la suscripción ya refleja la escritura local pendiente.
    function onSubmit(e) {
      e.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        showFormError('Escribe un nombre para el evento.');
        titleInput.focus();
        return;
      }
      const targetAt = parseLocalInputValue(dateInput.value);
      if (targetAt === null) {
        showFormError('Elige una fecha y hora válidas.');
        dateInput.focus();
        return;
      }

      const current = editingId ? events.find((x) => x.id === editingId) : null;
      const eventId = current?.id ?? (
        globalThis.crypto?.randomUUID?.() ??
        `termo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      );
      const payloadBase = current
        ? {
            id: current.id,
            title,
            targetAt,
            importance,
            progress: current.progress,
            mindSpaceId: current.mindSpaceId ?? null,
            ...(current.createdAt ? { createdAt: current.createdAt } : {}),
          }
        : {
            id: eventId,
            title,
            targetAt,
            importance,
            progress: 0,
            createdAt: Date.now(),
          };

      showPageError('');
      closeModal();
      // Sin espacio Mind automático: el vínculo se crea solo al pulsar el botón de Mind de la tarjeta.
      Promise.resolve(ctx.repo.save(COLLECTION, payloadBase)).catch((err) => {
        console.error('[risk] error al guardar evento:', err);
        if (active) showPageError('No se pudo guardar el evento. Revisa tu conexión e inténtalo de nuevo.');
      });
    }

    // --- Lista ---
    function resetConfirm() {
      confirmId = null;
      if (confirmTimer !== null) {
        clearTimeout(confirmTimer);
        confirmTimer = null;
      }
    }

    function updateTimes() {
      const now = Date.now();
      for (const ref of timeRefs) {
        const r = formatRemaining(ref.ev.targetAt, now);
        if (ref.hoursEl.textContent !== r.text) ref.hoursEl.textContent = r.text;
        const label = r.expired ? 'Vencido' : 'restantes';
        if (ref.labelEl.textContent !== label) ref.labelEl.textContent = label;
        ref.card.classList.toggle('is-expired', r.expired);
      }
    }

    function cardButton(id, action) {
      const card = [...listEl.children].find((li) => li.dataset?.id === id);
      return card?.querySelector(`[data-action="${action}"]`) ?? null;
    }

    function iconBtn(action, label, svg, extra = '') {
      const b = el('button', `termo-icon-btn ${extra}`.trim());
      b.type = 'button';
      b.dataset.action = action;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.innerHTML = svg;
      return b;
    }

    // Espacio Mind realmente existente para el evento (null si no hay vínculo o el espacio se borró).
    function linkedSpace(ev) {
      if (!ev.mindSpaceId) return null;
      return mindSpaces.find((item) => item.id === ev.mindSpaceId) ?? null;
    }

    // Reparte 100% entre las entradas del espacio: completadas / total (0 entradas = 0%).
    function linkedProgress(space) {
      const entries = Array.isArray(space?.entries) ? space.entries : [];
      const total = entries.length;
      const completed = entries.filter((entry) => entry.done === true).length;
      const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
      return { total, completed, percent };
    }

    function renderCard(ev) {
      const li = el('li', 'card termo-card');
      li.dataset.id = ev.id;
      li.style.setProperty('--importance-color', levelColor(ev.importance));

      // Encabezado: nombre + acciones
      const top = el('div', 'termo-card-top');
      const title = el('h3', 'termo-title', ev.title);
      const actions = el('div', 'termo-actions');
      const editBtn = iconBtn('edit', `Editar ${ev.title}`, PENCIL_ICON, 'termo-edit-btn');
      const delBtn = iconBtn('delete', `Eliminar ${ev.title}`, TRASH_ICON, 'termo-delete-btn');
      const space = linkedSpace(ev);
      const mindBtn = iconBtn(
        'mind',
        space ? `Abrir espacio Mind: ${ev.title}` : `Vincular a Mind: ${ev.title}`,
        MIND_ICON,
        `termo-mind-btn${space ? ' is-linked' : ''}`,
      );
      mindBtn.setAttribute('aria-pressed', String(Boolean(space)));
      actions.append(mindBtn);
      if (ev.id === confirmId) {
        delBtn.classList.add('is-confirming');
        delBtn.setAttribute('aria-label', `Confirmar eliminar ${ev.title}`);
        delBtn.textContent = '¿Borrar?';
      }
      actions.append(editBtn, delBtn);
      top.append(title, actions);

      // 1) Horas restantes
      const time = el('div', 'termo-time');
      const hoursEl = el('strong', 'termo-hours', '');
      const labelEl = el('span', 'termo-time-label', '');
      const head = el('div', 'termo-time-main');
      head.append(hoursEl, labelEl);
      time.append(head, el('span', 'termo-target text-muted', formatTarget(ev.targetAt)));

      // 2) Peligro / urgencia calculada por días restantes en hora local.
      const danger = getDangerState(ev.targetAt);
      const dangerMeter = el('div', 'termo-meter termo-danger');
      const dangerHead = el('div', 'termo-meter-head');
      dangerHead.append(
        el('span', '', 'Peligro'),
        el('span', 'termo-meter-val', danger.label),
      );
      const dangerBar = el('div', `termo-danger-bar is-${danger.tone}`);
      dangerBar.setAttribute('role', 'progressbar');
      dangerBar.setAttribute('aria-valuemin', '0');
      dangerBar.setAttribute('aria-valuemax', '100');
      dangerBar.setAttribute('aria-valuenow', String(Math.round(danger.percent * 100)));
      dangerBar.setAttribute('aria-label', `Peligro: ${danger.label}`);
      const dangerFill = el('div', 'termo-danger-fill');
      dangerFill.style.setProperty('--danger-p', String(danger.percent));
      dangerBar.append(dangerFill);
      dangerMeter.append(dangerHead, dangerBar);

      // 3) Progreso: solo existe cuando el evento está vinculado a un espacio de Mind.
      let prog = null;
      if (space) {
        const progress = linkedProgress(space);
        prog = el('div', 'termo-meter termo-progress');
        const progHead = el('div', 'termo-meter-head');
        progHead.append(
          el('span', '', 'Progreso'),
          el('span', 'termo-meter-val', `${progress.completed}/${progress.total} · ${progress.percent}%`),
        );
        const bar = el('div', 'termo-bar');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-valuenow', String(progress.percent));
        bar.setAttribute('aria-label', 'Progreso');
        const fill = el('div', 'termo-bar-fill');
        fill.style.setProperty('--p', String(progress.percent / 100));
        bar.append(fill);
        prog.append(progHead, bar);
      }

      li.append(top, time, dangerMeter);
      if (prog) li.append(prog);
      timeRefs.push({ ev, card: li, hoursEl, labelEl });
      return li;
    }

    function render() {
      timeRefs = [];
      if (!loaded) {
        listEl.replaceChildren(el('li', 'termo-empty text-muted', 'Cargando eventos…'));
        return;
      }
      if (!events.length) {
        listEl.replaceChildren(
          el('li', 'termo-empty text-muted', 'Aún no hay eventos. Agrega el primero con "ADD".'),
        );
        return;
      }
      listEl.replaceChildren(...sortEvents(events).map(renderCard));
      updateTimes();
    }

    // --- Eventos de UI ---
    const onAdd = () => openCreate();

    // Primera vez: crea el espacio vinculado y guarda su id en el evento; después solo lo abre.
    const linking = new Set();
    function openMind(ev) {
      const existing = linkedSpace(ev);
      if (existing) {
        location.hash = `/mind/${encodeURIComponent(existing.id)}`;
        return;
      }
      if (linking.has(ev.id)) return;
      linking.add(ev.id);
      showPageError('');
      Promise.resolve((async () => {
        // Reutiliza un espacio ya vinculado a este evento (evita duplicados) o crea uno nuevo.
        const space =
          findSpaceByLinkedEvent(ev.id) ??
          (await createMindSpace({
            title: ev.title,
            linkedEventId: ev.id,
            linkedImportance: ev.importance,
          }));
        if (!space) throw new Error('No se pudo crear el espacio de Mind');
        await ctx.repo.save(COLLECTION, {
          id: ev.id,
          title: ev.title,
          targetAt: ev.targetAt,
          importance: ev.importance,
          progress: ev.progress,
          mindSpaceId: space.id,
          ...(ev.createdAt ? { createdAt: ev.createdAt } : {}),
        });
        if (active) location.hash = `/mind/${encodeURIComponent(space.id)}`;
      })())
        .catch((err) => {
          console.error('[risk] error al vincular con Mind:', err);
          if (active) showPageError('No se pudo vincular con Mind. Inténtalo de nuevo.');
        })
        .finally(() => linking.delete(ev.id));
    }

    const onListClick = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.closest('li.termo-card')?.dataset.id;
      const ev = events.find((x) => x.id === id);
      if (!ev) return;

      if (btn.dataset.action === 'mind') {
        openMind(ev);
        return;
      }

      if (btn.dataset.action === 'edit') {
        const hadConfirm = confirmId !== null;
        resetConfirm();
        if (hadConfirm) render();
        openEdit(ev);
        return;
      }

      // Eliminar: primer toque pide confirmación (4 s), segundo toque borra.
      if (confirmId !== id) {
        resetConfirm();
        confirmId = id;
        confirmTimer = setTimeout(() => {
          confirmTimer = null;
          confirmId = null;
          if (active) render();
        }, CONFIRM_MS);
        render();
        cardButton(id, 'delete')?.focus(); // render() recrea los nodos: conserva el foco del teclado
        return;
      }
      resetConfirm();
      showPageError('');
      Promise.resolve((async () => {
        if (ev.mindSpaceId) await deleteMindSpace(ev.mindSpaceId).catch(() => false);
        await ctx.repo.remove(COLLECTION, id);
      })()).catch((err) => {
        console.error('[termometro] error al eliminar evento:', err);
        if (active) showPageError('No se pudo eliminar el evento. Inténtalo de nuevo.');
      });
    };

    const onImpClick = (e) => {
      const b = e.target.closest('[data-level]');
      if (b) setImportance(b.dataset.level);
    };

    const onImpKeyDown = (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      setImportance(importance + step, { focus: true });
    };

    // Un solo intervalo; no trabaja con la pestaña oculta y se pone al día al volver.
    const tickId = setInterval(() => {
      if (active && !document.hidden) updateTimes();
    }, TICK_MS);
    const onVisibility = () => {
      if (active && !document.hidden) updateTimes();
    };
    document.addEventListener('visibilitychange', onVisibility);

    addBtn.addEventListener('click', onAdd);
    listEl.addEventListener('click', onListClick);
    form.addEventListener('submit', onSubmit);
    impPicker.addEventListener('click', onImpClick);
    impPicker.addEventListener('keydown', onImpKeyDown);
    mClose.addEventListener('click', closeModal);
    mCancel.addEventListener('click', closeModal);
    backdrop.addEventListener('click', closeModal);

    render();

    const unsub = ctx.repo.subscribe(COLLECTION, (docs) => {
      if (!active) return;
      events = (Array.isArray(docs) ? docs : []).map(normalizeEvent).filter(Boolean);
      loaded = true;
      // Si el evento que se está editando desapareció (p. ej. borrado en otro dispositivo), cierra el modal.
      if (modalOpen && editingId && !events.some((x) => x.id === editingId)) closeModal();
      render();
    });
    const unsubMind = subscribeMindSpaces((nextSpaces) => {
      if (!active) return;
      mindSpaces = Array.isArray(nextSpaces) ? nextSpaces : [];
      render();
    });

    cleanup = [
      () => {
        active = false;
      },
      () => clearInterval(tickId),
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => document.removeEventListener('keydown', onDocKeyDown),
      resetConfirm,
      unsub,
      unsubMind,
      () => addBtn.removeEventListener('click', onAdd),
      () => listEl.removeEventListener('click', onListClick),
      () => form.removeEventListener('submit', onSubmit),
      () => impPicker.removeEventListener('click', onImpClick),
      () => impPicker.removeEventListener('keydown', onImpKeyDown),
      () => mClose.removeEventListener('click', closeModal),
      () => mCancel.removeEventListener('click', closeModal),
      () => backdrop.removeEventListener('click', closeModal),
      () => {
        backdrop.remove();
        modal.remove();
      },
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
