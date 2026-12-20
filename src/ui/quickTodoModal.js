// Modal único reutilizable para:
// 1) Pop-up de un día en el calendario semanal de Home (lista + captura rápida con fecha prellenada)
// 2) Captura rápida desde Mind / To do
// 3) Edición de cualquier To do (texto y fecha)
import './quickTodoModal.css';
import {
  formatDateShort,
  formatDayHeading,
  nextWeekMondayYmd,
  normalizeDueDate,
  todayYmd,
} from '../core/dateUtils.js';
import { createTodo, subscribeTodos, updateTodo } from '../core/todosStore.js';
import { createTodoList } from './todoList.js';

let mounted = false;
let backdrop = null;
let dialog = null;
let titleEl = null;
let pillEl = null;
let form = null;
let titleInput = null;
let dateInput = null;
let nextWeekBtn = null;
let clearDateBtn = null;
let hintEl = null;
let submitBtn = null;
let cancelBtn = null;
let closeBtn = null;
let dayListWrap = null;
let dayList = null;

let isOpen = false;
let mode = 'create'; // 'day' | 'create' | 'edit'
let activeDayYmd = null;
let editingId = null;
let returnToDay = null;
let openerEl = null;
let onToggleCb = null;
let todosUnsub = null;
let latestTodos = [];

function sortDayItems(a, b) {
  return Number(a.done) - Number(b.done) || (a.createdAt ?? 0) - (b.createdAt ?? 0);
}

function updateHint() {
  const val = normalizeDueDate(dateInput.value);
  clearDateBtn.hidden = !val;
  if (val) {
    hintEl.textContent = `Programado para ${formatDateShort(val)} (${val})`;
  } else {
    hintEl.textContent = 'Sin fecha · se guarda como nota rápida';
  }
}

function renderDayList() {
  if (mode !== 'day' || !activeDayYmd || !dayList) return;
  const items = latestTodos
    .filter((t) => t.dueDate === activeDayYmd)
    .sort(sortDayItems);
  dayList.render([{ items }], 'Sin To do para este día.');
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
    <form class="qmodal-form" data-role="form">
      <input name="title" required maxlength="120" autocomplete="off" aria-label="Título" />
      <div class="qmodal-date-row">
        <input type="date" name="dueDate" aria-label="Fecha (opcional)" />
        <button type="button" class="btn btn-sm btn-chip" data-role="next-week" hidden>Próx. semana</button>
        <button type="button" class="btn btn-sm btn-ghost" data-role="clear-date" hidden>Sin fecha</button>
      </div>
      <span class="qmodal-hint text-muted" data-role="hint"></span>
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
  dateInput = form.elements.dueDate;
  nextWeekBtn = dialog.querySelector('[data-role="next-week"]');
  clearDateBtn = dialog.querySelector('[data-role="clear-date"]');
  hintEl = dialog.querySelector('[data-role="hint"]');
  submitBtn = dialog.querySelector('[data-role="submit"]');
  cancelBtn = dialog.querySelector('[data-role="cancel"]');
  closeBtn = dialog.querySelector('[data-role="close"]');
  dayListWrap = dialog.querySelector('[data-role="day-list"]');

  dayList = createTodoList(dayListWrap, {
    hideDate: true,
    showNoteBadge: false,
    onToggle: (item, res) => onToggleCb?.(item, res),
    onEdit: (item) => {
      returnToDay = activeDayYmd;
      configureEdit(item);
    },
  });

  dateInput.addEventListener('change', updateHint);
  dateInput.addEventListener('input', updateHint);

  nextWeekBtn.addEventListener('click', () => {
    dateInput.value = nextWeekMondayYmd();
    updateHint();
  });

  clearDateBtn.addEventListener('click', () => {
    dateInput.value = '';
    updateHint();
  });

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  cancelBtn.addEventListener('click', () => {
    if (mode === 'edit' && returnToDay) {
      const targetDay = returnToDay;
      returnToDay = null;
      configureDay(targetDay);
      return;
    }
    close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title) return;
    const dueDate = normalizeDueDate(dateInput.value);

    submitBtn.disabled = true;
    try {
      if (mode === 'edit' && editingId) {
        await updateTodo(editingId, { title, dueDate });
        if (returnToDay) {
          const targetDay = returnToDay;
          returnToDay = null;
          configureDay(targetDay);
        } else {
          close();
        }
      } else if (mode === 'day') {
        await createTodo({ title, dueDate });
        titleInput.value = '';
        dateInput.value = activeDayYmd;
        updateHint();
        titleInput.focus();
      } else {
        await createTodo({ title, dueDate });
        close();
      }
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.body.append(backdrop, dialog);
}

function subscribeLive() {
  if (todosUnsub) return;
  todosUnsub = subscribeTodos((docs) => {
    latestTodos = docs;
    renderDayList();
  });
}

function unsubscribeLive() {
  todosUnsub?.();
  todosUnsub = null;
}

function configureDay(dateYmd) {
  mode = 'day';
  activeDayYmd = dateYmd;
  editingId = null;

  titleEl.textContent = formatDayHeading(dateYmd);
  pillEl.hidden = dateYmd !== todayYmd();
  titleInput.value = '';
  titleInput.placeholder = 'Nuevo To do para este día...';
  dateInput.value = dateYmd;
  nextWeekBtn.hidden = true;
  cancelBtn.hidden = true;
  submitBtn.textContent = 'Agregar';
  dayListWrap.hidden = false;

  updateHint();
  subscribeLive();
  renderDayList();
  closeBtn.focus();
}

function configureEdit(item) {
  mode = 'edit';
  editingId = item.id;

  titleEl.textContent = 'Editar To do';
  pillEl.hidden = true;
  titleInput.value = item.title;
  titleInput.placeholder = 'Título del To do';
  dateInput.value = item.dueDate ?? '';
  nextWeekBtn.hidden = false;
  cancelBtn.hidden = false;
  submitBtn.textContent = 'Guardar';
  dayListWrap.hidden = true;

  updateHint();
  titleInput.focus();
  titleInput.select();
}

function openDay(dateYmd, { opener = null, onToggle = null } = {}) {
  const valid = normalizeDueDate(dateYmd) ?? todayYmd();
  ensureMounted();
  openerEl = opener;
  onToggleCb = onToggle;
  returnToDay = null;
  setOpen(true);
  configureDay(valid);
}

function openCreate({
  defaultDate = null,
  heading = 'Nuevo To do',
  placeholder = '¿Qué tienes en mente?',
  showNextWeekShortcut = false,
  opener = null,
} = {}) {
  ensureMounted();
  openerEl = opener;
  onToggleCb = null;
  returnToDay = null;
  mode = 'create';
  activeDayYmd = null;
  editingId = null;

  titleEl.textContent = heading;
  pillEl.hidden = true;
  titleInput.value = '';
  titleInput.placeholder = placeholder;
  dateInput.value = normalizeDueDate(defaultDate) ?? '';
  nextWeekBtn.hidden = !showNextWeekShortcut;
  cancelBtn.hidden = false;
  submitBtn.textContent = 'Agregar';
  dayListWrap.hidden = true;

  unsubscribeLive();
  updateHint();
  setOpen(true);
  titleInput.focus();
}

function openEdit(item, { opener = null } = {}) {
  if (!item) return;
  ensureMounted();
  openerEl = opener;
  onToggleCb = null;
  returnToDay = null;
  activeDayYmd = null;
  unsubscribeLive();
  setOpen(true);
  configureEdit(item);
}

function close() {
  if (!mounted || !isOpen) return;
  setOpen(false);
  unsubscribeLive();
  returnToDay = null;
  activeDayYmd = null;
  editingId = null;
  onToggleCb = null;
  openerEl?.focus?.();
  openerEl = null;
}

function destroy() {
  if (!mounted) return;
  document.removeEventListener('keydown', onKeyDown);
  unsubscribeLive();
  dayList?.destroy();
  backdrop?.remove();
  dialog?.remove();
  mounted = false;
  isOpen = false;
  backdrop = null;
  dialog = null;
  dayList = null;
  openerEl = null;
  onToggleCb = null;
}

export const quickTodoModal = {
  openDay,
  openCreate,
  openEdit,
  close,
  destroy,
};
