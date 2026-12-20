// Menú rápido reutilizable del monito (instancia única en el DOM).
// Renderiza acciones desde src/core/petActions.js, alterna tema Blanco/Negro y muestra resumen inline.
import './petMenu.css';
import { getAvailablePetActions, getPetActions, runPetAction } from '../core/petActions.js';

const MENU_ID = 'pet-menu-dialog';
const DESKTOP_MQ = '(min-width: 768px)';

const ACTION_ICONS = {
  quick_summary:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="6" width="4" height="14" rx="1"/><rect x="16" y="9" width="4" height="11" rx="1"/></svg>',
  default:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>',
};

let mounted = false;
let isOpen = false;
let backdrop = null;
let panel = null;
let backBtn = null;
let titleEl = null;
let themeBtn = null;
let closeBtn = null;
let actionsWrap = null;
let statusEl = null;
let placeholderEl = null;
let summaryWrap = null;
let summaryGrid = null;
let summaryMsg = null;

let triggerEl = null;
let actionContext = {};
let themeController = null;
let feedbackTimer = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearFeedbackTimer() {
  if (feedbackTimer !== null) {
    clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }
}

function syncTriggerExpanded(expanded) {
  if (triggerEl) {
    triggerEl.setAttribute('aria-expanded', String(expanded));
  }
}

function syncThemeButton() {
  if (!themeBtn) return;
  if (!themeController) {
    themeBtn.hidden = true;
    return;
  }
  themeBtn.hidden = false;
  const isDark = themeController.get() === 'dark';
  themeBtn.textContent = isDark ? '☀️' : '🌙';
  const label = isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  themeBtn.setAttribute('aria-label', label);
  themeBtn.title = label;
}

function positionDesktopPopover(anchor) {
  if (!anchor || !window.matchMedia?.(DESKTOP_MQ).matches) return;
  const rect = anchor.getBoundingClientRect();
  const menuW = Math.min(360, window.innerWidth - 32);
  const estH = 260;
  const left = Math.max(16, Math.min(rect.left, window.innerWidth - menuW - 16));
  const below = rect.bottom + 10;
  const top =
    below + estH <= window.innerHeight - 16
      ? below
      : Math.max(16, window.innerHeight - estH - 16);
  panel.style.setProperty('--pet-x', `${Math.round(left)}px`);
  panel.style.setProperty('--pet-y', `${Math.round(top)}px`);
}

function showActionsView() {
  backBtn.hidden = true;
  titleEl.textContent = 'Acciones del monito';
  syncThemeButton();
  actionsWrap.hidden = false;
  summaryWrap.hidden = true;

  const available = getAvailablePetActions();
  actionsWrap.replaceChildren(
    ...available.map((action) => {
      const btn = el('button', 'pet-action-btn');
      btn.type = 'button';
      btn.dataset.actionId = action.id;
      const icon = ACTION_ICONS[action.id] ?? ACTION_ICONS.default;
      btn.innerHTML = `<span class="pet-action-main">${icon}<span class="pet-action-label"></span></span><span class="pet-action-tag" data-role="tag"></span>`;
      btn.querySelector('.pet-action-label').textContent = action.label;
      return btn;
    }),
  );

  const hasDisabledAi = getPetActions().some((a) => a.id === 'ai_assistant' && !a.available);
  placeholderEl.hidden = !hasDisabledAi;
}

function showSummaryView(result) {
  const d = result.data ?? {
    overdue: 0,
    today: 0,
    upcoming: 0,
    unscheduled: 0,
    completed: 0,
    total: 0,
  };
  backBtn.hidden = false;
  themeBtn.hidden = true;
  titleEl.textContent = 'Resumen rápido';
  actionsWrap.hidden = true;
  placeholderEl.hidden = true;
  statusEl.hidden = true;
  summaryWrap.hidden = false;

  const stats = [
    { label: 'Vencidos', value: d.overdue, alert: d.overdue > 0 },
    { label: 'Hoy', value: d.today, alert: false },
    { label: 'Sin fecha', value: d.unscheduled, alert: false },
    { label: 'Próximos', value: d.upcoming, alert: false },
    { label: 'Hechos', value: d.completed, alert: false },
    { label: 'Total', value: d.total, alert: false },
  ];

  summaryGrid.replaceChildren(
    ...stats.map((s) => {
      const box = el('div', `pet-stat${s.alert ? ' is-alert' : ''}`);
      box.append(
        el('span', 'pet-stat-value', String(s.value)),
        el('span', 'pet-stat-label', s.label),
      );
      return box;
    }),
  );
  summaryMsg.textContent = result.message || '';
  backBtn.focus();
}

function showInlineStatus(message) {
  if (!message) {
    statusEl.hidden = true;
    statusEl.textContent = '';
    return;
  }
  statusEl.textContent = message;
  statusEl.hidden = false;
}

function onKeyDown(e) {
  if (e.key === 'Escape') close();
}

function onThemeChange() {
  syncThemeButton();
}

async function onActionsClick(e) {
  const btn = e.target.closest('[data-action-id]');
  if (!btn || btn.disabled) return;
  const id = btn.dataset.actionId;
  const tag = btn.querySelector('[data-role="tag"]');

  btn.disabled = true;
  try {
    const result = await runPetAction(id, actionContext);
    if (!result.ok) {
      showInlineStatus(result.message || 'No se pudo completar la acción.');
      return;
    }
    if (result.type === 'summary') {
      showSummaryView(result);
      return;
    }
    if (tag) {
      tag.textContent = 'Listo ✓';
      clearFeedbackTimer();
      feedbackTimer = setTimeout(() => {
        if (tag.isConnected) tag.textContent = '';
        feedbackTimer = null;
      }, 2200);
    }
    showInlineStatus(result.message);
  } finally {
    btn.disabled = false;
  }
}

function ensureMounted() {
  if (mounted) return;
  mounted = true;

  backdrop = el('div', 'pet-menu-backdrop');

  panel = el('div', 'pet-menu');
  panel.id = MENU_ID;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'pet-menu-title');
  panel.inert = true;
  panel.innerHTML = `
    <div class="pet-menu-head">
      <div class="pet-menu-head-left">
        <button type="button" class="btn btn-sm btn-ghost" data-role="back" hidden>← Volver</button>
        <h2 class="pet-menu-title" id="pet-menu-title" data-role="title">Acciones del monito</h2>
      </div>
      <div class="pet-menu-head-right">
        <button type="button" class="pet-theme-toggle" data-role="theme-toggle" hidden></button>
        <button type="button" class="btn btn-sm btn-ghost" data-role="close">Cerrar</button>
      </div>
    </div>
    <div class="pet-menu-actions" data-role="actions"></div>
    <p class="pet-menu-status text-muted" data-role="status" role="status" aria-live="polite" hidden></p>
    <div class="pet-menu-placeholder" data-role="placeholder" aria-disabled="true" hidden>
      <span>Asistente</span>
      <span class="pet-menu-soon">Próximamente</span>
    </div>
    <div class="pet-summary" data-role="summary" hidden>
      <div class="pet-summary-grid" data-role="summary-grid"></div>
      <p class="pet-summary-msg text-muted" data-role="summary-msg"></p>
    </div>`;

  backBtn = panel.querySelector('[data-role="back"]');
  titleEl = panel.querySelector('[data-role="title"]');
  themeBtn = panel.querySelector('[data-role="theme-toggle"]');
  closeBtn = panel.querySelector('[data-role="close"]');
  actionsWrap = panel.querySelector('[data-role="actions"]');
  statusEl = panel.querySelector('[data-role="status"]');
  placeholderEl = panel.querySelector('[data-role="placeholder"]');
  summaryWrap = panel.querySelector('[data-role="summary"]');
  summaryGrid = panel.querySelector('[data-role="summary-grid"]');
  summaryMsg = panel.querySelector('[data-role="summary-msg"]');

  backdrop.addEventListener('click', close);
  closeBtn.addEventListener('click', close);
  themeBtn.addEventListener('click', () => {
    themeController?.toggle?.();
  });
  backBtn.addEventListener('click', () => {
    showActionsView();
    actionsWrap.querySelector('button')?.focus();
  });
  actionsWrap.addEventListener('click', onActionsClick);
  document.addEventListener('themechange', onThemeChange);

  document.body.append(backdrop, panel);
}

function setOpen(next) {
  isOpen = next;
  backdrop.classList.toggle('open', next);
  panel.classList.toggle('open', next);
  panel.inert = !next;
  syncTriggerExpanded(next);
  if (next) {
    document.addEventListener('keydown', onKeyDown);
  } else {
    document.removeEventListener('keydown', onKeyDown);
  }
}

function open({ trigger = null, getTodos, isLoaded, repo, theme = null } = {}) {
  ensureMounted();
  if (triggerEl && triggerEl !== trigger) syncTriggerExpanded(false);
  triggerEl = trigger;
  themeController = theme;
  actionContext = { getTodos, isLoaded, repo };

  clearFeedbackTimer();
  showInlineStatus('');
  syncThemeButton();
  showActionsView();
  positionDesktopPopover(triggerEl);
  setOpen(true);
  actionsWrap.querySelector('button')?.focus();
}

function close() {
  if (!mounted || !isOpen) return;
  clearFeedbackTimer();
  setOpen(false);
  const opener = triggerEl;
  opener?.focus?.();
}

function toggle(options = {}) {
  if (isOpen) {
    close();
    return;
  }
  open(options);
}

function destroy() {
  if (!mounted) return;
  clearFeedbackTimer();
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('themechange', onThemeChange);
  syncTriggerExpanded(false);
  backdrop?.remove();
  panel?.remove();
  mounted = false;
  isOpen = false;
  backdrop = null;
  panel = null;
  triggerEl = null;
  themeController = null;
  actionContext = {};
}

export const petMenu = {
  id: MENU_ID,
  open,
  close,
  toggle,
  destroy,
};
