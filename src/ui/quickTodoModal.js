// Modal único reutilizable para:
// 1) Pop-up de un día en la tira de 7 días de Home: eventos de Risk de ese día + alta rápida
//    (se guarda directo como evento de Risk con la fecha del día e importancia 2).
// 2) Captura rápida de una nueva nota (To do / post-its de Home), siempre sin fecha.
// 3) Edición del texto de una nota.
import './quickTodoModal.css';
import { formatDayHeading, formatTimeHm, normalizeDueDate, todayYmd } from '../core/dateUtils.js';
import { createTodo, updateTodo } from '../core/todosStore.js';
import {
  createRiskEventForDay,
  QUICK_RISK_IMPORTANCE,
  riskEventYmd,
  subscribeRisk,
} from '../core/riskStore.js';

let mounted = false;
let backdrop = null;
let dialog = null;
let titleEl = null;
let pillEl = null;
let form = null;
let titleInput = null;
let hintEl = null;
let submitBtn = null;
let cancelBtn = null;
let closeBtn = null;
let dayListWrap = null;

let isOpen = false;
let mode = 'create'; // 'day' | 'create' | 'edit'
let activeDayYmd = null;
let editingId = null;
let openerEl = null;
let riskUnsub = null;
let latestRisk = [];
let onCreateCb = null;
let saving = false;

function renderDayList() {
  if (mode !== 'day' || !activeDayYmd || !dayListWrap) return;
  const items = latestRisk
    .filter((ev) => riskEventYmd(ev) === activeDayYmd)
    .sort((a, b) => a.targetAt - b.targetAt);

  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'todo-empty text-muted';
    empty.textContent = 'Sin eventos de Risk para este día.';
    dayListWrap.replaceChildren(empty);
    return;
  }

  const ul = document.createElement('ul');
  ul.className = 'qmodal-risk-list';
  for (const ev of items) {
    const li = document.createElement('li');
    li.className = 'qmodal-risk-item';
    li.dataset.id = ev.id;
    const name = document.createElement('span');
    name.className = 'qmodal-risk-title';
    name.textContent = ev.title;
    const meta = document.createElement('span');
    meta.className = 'qmodal-risk-meta text-muted';
    meta.textContent = `${formatTimeHm(ev.targetAt)} · Imp. ${ev.importance}`;
    li.append(name, meta);
    ul.append(li);
  }
  dayListWrap.replaceChildren(ul);
}

function setOpen(next) {
  isOpen = next;
  backdrop.classList.toggle('open', next);
  dialog.classList.toggle('open', next);
  dialog.inert = !next;
  if (next) {
    document.addEventListener('keydown', onKeyDown);
  } else {
    document.removeEventListener('keydown', onKeyDown);
  }
}

function onKeyDown(e) {
  if (e.key === 'Escape') close();
}

function setHint(text) {
  hintEl.textContent = text;
  hintEl.hidden = !text;
}

function onCloseClick() {
  close();
}

async function onSubmit(e) {
  e.preventDefault();
  if (saving) return;
  const title = titleInput.value.trim();
  if (!title) {
    titleInput.focus();
    return;
  }

  const currentMode = mode;
  const targetDay = activeDayYmd;

  if (currentMode === 'edit' && editingId) {
    // Solo cambia el texto; las notas no tienen fecha.
    await updateTodo(editingId, { title });
    close();
    return;
  }

  if (currentMode === 'day') {
    saving = true;
    submitBtn.disabled = true;
    try {
      await createRiskEventForDay({ title, ymd: targetDay, importance: QUICK_RISK_IMPORTANCE });
      if (isOpen && mode === 'day' && activeDayYmd === targetDay) {
        titleInput.value = '';
        setHint('');
        titleInput.focus();
      }
    } catch (err) {
      console.error('[quickTodoModal] error al guardar evento de Risk:', err);
      if (isOpen) setHint('No se pudo guardar en Risk. Inténtalo de nuevo.');
    } finally {
      saving = false;
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }

  const created = await createTodo({ title, dueDate: null });
  onCreateCb?.(created);
  close();
}

function ensureMounted() {
  if (mounted) return;
  mounted = true;

  backdrop = document.createElement('div');
  backdrop.className = 'qmodal-backdrop';

  dialog = document.createElement('div');
  dialog.className = 'qmodal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'qmodal-title');
  dialog.inert = true;
  dialog.innerHTML = `
    <div class="qmodal-head">
      <div class="qmodal-heading-wrap">
        <h2 class="qmodal-title" id="qmodal-title" data-role="title"></h2>
        <span class="qmodal-pill" data-role="pill" hidden>Hoy</span>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-role="close">Cerrar</button>
    </div>
    <form class="qmodal-form" data-role="form" novalidate>
      <input name="title" maxlength="120" autocomplete="off" aria-label="Título" />
      <span class="qmodal-hint text-muted" data-role="hint" hidden></span>
      <div class="qmodal-footer">
        <button type="button" class="btn btn-sm btn-ghost" data-role="cancel">Cancelar</button>
        <button type="submit" class="btn btn-sm btn-primary" data-role="submit">Agregar</button>
      </div>
    </form>
    <div class="qmodal-day-list" data-role="day-list" hidden></div>`;

  titleEl = dialog.querySelector('[data-role="title"]');
  pillEl = dialog.querySelector('[data-role="pill"]');
  form = dialog.querySelector('[data-role="form"]');
  titleInput = form.elements.title;
  hintEl = dialog.querySelector('[data-role="hint"]');
  submitBtn = dialog.querySelector('[data-role="submit"]');
  cancelBtn = dialog.querySelector('[data-role="cancel"]');
  closeBtn = dialog.querySelector('[data-role="close"]');
  dayListWrap = dialog.querySelector('[data-role="day-list"]');

  closeBtn.addEventListener('click', onCloseClick);
  backdrop.addEventListener('click', onCloseClick);
  cancelBtn.addEventListener('click', onCloseClick);
  form.addEventListener('submit', onSubmit);

  document.body.append(backdrop, dialog);
}

function subscribeLive() {
  if (riskUnsub) return;
  riskUnsub = subscribeRisk((events) => {
    latestRisk = events;
    renderDayList();
  });
}

function unsubscribeLive() {
  riskUnsub?.();
  riskUnsub = null;
}

function configureDay(dateYmd) {
  mode = 'day';
  activeDayYmd = dateYmd;
  editingId = null;

  titleEl.textContent = formatDayHeading(dateYmd);
  pillEl.hidden = dateYmd !== todayYmd();
  titleInput.value = '';
  titleInput.placeholder = 'Agregar a Risk';
  cancelBtn.hidden = true;
  submitBtn.textContent = 'ADD';
  submitBtn.disabled = false;
  dayListWrap.hidden = false;
  setHint(`Se guarda en Risk · importancia ${QUICK_RISK_IMPORTANCE}`);

  subscribeLive();
  renderDayList();
  closeBtn.focus();
}

function configureEdit(item) {
  mode = 'edit';
  editingId = item.id;

  titleEl.textContent = 'Editar nota';
  pillEl.hidden = true;
  titleInput.value = item.title;
  titleInput.placeholder = 'Escribe una nota...';
  cancelBtn.hidden = false;
  submitBtn.textContent = 'Guardar';
  submitBtn.disabled = false;
  dayListWrap.hidden = true;
  setHint('');
  titleInput.focus();
  titleInput.select();
}

function openDay(dateYmd, { opener = null } = {}) {
  const valid = normalizeDueDate(dateYmd) ?? todayYmd();
  ensureMounted();
  openerEl = opener;
  onCreateCb = null;
  setOpen(true);
  configureDay(valid);
}

function openCreate({
  heading = 'Nueva nota',
  placeholder = 'Escribe una nota...',
  opener = null,
  onCreate = null,
} = {}) {
  ensureMounted();
  openerEl = opener;
  onCreateCb = onCreate;
  mode = 'create';
  activeDayYmd = null;
  editingId = null;

  titleEl.textContent = heading;
  pillEl.hidden = true;
  titleInput.value = '';
  titleInput.placeholder = placeholder;
  cancelBtn.hidden = false;
  submitBtn.textContent = 'Agregar';
  submitBtn.disabled = false;
  dayListWrap.hidden = true;
  setHint('');

  unsubscribeLive();
  setOpen(true);
  titleInput.focus();
}

function openEdit(item, { opener = null } = {}) {
  if (!item) return;
  ensureMounted();
  openerEl = opener;
  onCreateCb = null;
  activeDayYmd = null;
  unsubscribeLive();
  setOpen(true);
  configureEdit(item);
}

function close() {
  if (!mounted || !isOpen) return;
  setOpen(false);
  unsubscribeLive();
  activeDayYmd = null;
  editingId = null;
  openerEl?.focus?.();
  openerEl = null;
}

function destroy() {
  if (!mounted) return;
  document.removeEventListener('keydown', onKeyDown);
  unsubscribeLive();
  closeBtn?.removeEventListener('click', onCloseClick);
  backdrop?.removeEventListener('click', onCloseClick);
  cancelBtn?.removeEventListener('click', onCloseClick);
  form?.removeEventListener('submit', onSubmit);
  backdrop?.remove();
  dialog?.remove();
  mounted = false;
  isOpen = false;
  saving = false;
  backdrop = null;
  dialog = null;
  dayListWrap = null;
  openerEl = null;
}

export const quickTodoModal = {
  openDay,
  openCreate,
  openEdit,
  close,
  destroy,
};
