// Menú rápido reutilizable del monito (instancia única en el DOM).
// Centraliza acciones de petActions.js, tema Blanco/Negro, sub-vista inline "Tell Leo",
// sub-vista inline "Mi cuenta" (solo lectura + formularios plegables) y Cerrar sesión (2 toques).
import './petMenu.css';
import { getAvailablePetActions, getPetActions, runPetAction } from '../core/petActions.js';

const MENU_ID = 'pet-menu-dialog';
const DESKTOP_MQ = '(min-width: 768px)';
const MAX_USERNAME_LEN = 20;
const MAX_TELL_LEN = 500;
const TELL_TAGS = ['Comentario', 'Idea', 'Bug'];

const ACTION_ICONS = {
  quick_summary:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="6" width="4" height="14" rx="1"/><rect x="16" y="9" width="4" height="11" rx="1"/></svg>',
  tell:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 13.5h5"/></svg>',
  account:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  default:
    '<svg class="pet-action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>',
};

let mounted = false;
let isOpen = false;
let activeView = 'actions'; // 'actions' | 'summary' | 'tell' | 'account'

let backdrop = null;
let panel = null;
let backBtn = null;
let titleEl = null;
let themeBtn = null;
let closeBtn = null;
let actionsWrap = null;
let statusEl = null;
let placeholderEl = null;
let logoutWrap = null;
let logoutBtn = null;

// Sub-vista Resumen rápido
let summaryWrap = null;
let summaryGrid = null;
let summaryMsg = null;

// Sub-vista Tell Leo
let tellWrap = null;
let tellTagsEl = null;
let tellForm = null;
let tellTextarea = null;
let tellCountEl = null;
let tellSubmitBtn = null;
let tellFeedbackEl = null;
let selectedTellTag = 'Comentario';

// Sub-vista Mi cuenta
let accountWrap = null;
let accountUsernameEl = null;
let accountEmailEl = null;
let adminBadgeEl = null;
let nameBox = null;
let nameForm = null;
let nameInput = null;
let nameSubmitBtn = null;
let nameFeedbackEl = null;
let passwordBox = null;
let passwordForm = null;
let currentPassInput = null;
let newPassInput = null;
let passwordSubmitBtn = null;
let passwordFeedbackEl = null;

let triggerEl = null;
let actionContext = {};
let themeController = null;
let feedbackTimer = null;
let logoutConfirmTimer = null;
let logoutConfirming = false;

// Hooks configurados una sola vez por el shell (sin acoplar Home con auth.js).
let accountHooks = {
  getUser: () => ({ uid: '', username: '', displayName: '', email: '', isAdmin: false, canChangePassword: false }),
  getActiveModule: () => 'home',
  onUpdateUsername: null,
  onChangePassword: null,
  onLogout: null,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearTimers() {
  if (feedbackTimer !== null) {
    clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }
  if (logoutConfirmTimer !== null) {
    clearTimeout(logoutConfirmTimer);
    logoutConfirmTimer = null;
  }
}

function resetLogoutConfirm() {
  logoutConfirming = false;
  if (logoutConfirmTimer !== null) {
    clearTimeout(logoutConfirmTimer);
    logoutConfirmTimer = null;
  }
  if (logoutBtn) {
    logoutBtn.disabled = false;
    logoutBtn.classList.remove('is-confirming');
    logoutBtn.textContent = 'Cerrar sesión';
  }
}

function syncTriggerExpanded(expanded) {
  if (triggerEl) {
    triggerEl.setAttribute('aria-expanded', String(expanded));
  }
}

function syncThemeButton() {
  if (!themeBtn) return;
  if (!themeController || activeView !== 'actions') {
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
  const estH = 340;
  const left = Math.max(16, Math.min(rect.right - menuW, window.innerWidth - menuW - 16));
  const below = rect.bottom + 10;
  const top =
    below + estH <= window.innerHeight - 16
      ? below
      : Math.max(16, window.innerHeight - estH - 16);
  panel.style.setProperty('--pet-x', `${Math.round(left)}px`);
  panel.style.setProperty('--pet-y', `${Math.round(top)}px`);
}

function setFieldFeedback(node, text = '', tone = '') {
  node.textContent = text;
  node.className = `pet-account-feedback${tone ? ` is-${tone}` : ''}`;
  node.hidden = !text;
}

function syncTellTagButtons() {
  if (!tellTagsEl) return;
  for (const btn of tellTagsEl.children) {
    btn.setAttribute('aria-pressed', String(btn.dataset.tellTag === selectedTellTag));
  }
}

function syncTellCounter() {
  if (!tellCountEl || !tellTextarea) return;
  tellCountEl.textContent = `${tellTextarea.value.length}/${MAX_TELL_LEN}`;
}

function syncAccountReadOnly() {
  if (!accountUsernameEl || !accountEmailEl || !adminBadgeEl) return;
  const user = accountHooks.getUser?.() ?? {};
  const uname = user.username || user.displayName || 'Sin nombre';
  accountUsernameEl.textContent = uname;
  accountEmailEl.textContent = user.email || 'Modo local (sin correo)';
  adminBadgeEl.hidden = !user.isAdmin;
}

function showActionsView() {
  activeView = 'actions';
  resetLogoutConfirm();
  backBtn.hidden = true;
  titleEl.textContent = 'Monito';
  syncThemeButton();
  actionsWrap.hidden = false;
  summaryWrap.hidden = true;
  tellWrap.hidden = true;
  accountWrap.hidden = true;

  const available = getAvailablePetActions();
  const buttons = available.map((action) => {
    const btn = el('button', 'pet-action-btn');
    btn.type = 'button';
    btn.dataset.actionId = action.id;
    const icon = ACTION_ICONS[action.id] ?? ACTION_ICONS.default;
    btn.innerHTML = `<span class="pet-action-main">${icon}<span class="pet-action-label"></span></span><span class="pet-action-tag" data-role="tag"></span>`;
    btn.querySelector('.pet-action-label').textContent = action.label;
    return btn;
  });

  // Opción "Tell Leo" disponible para todos los usuarios
  const tellBtn = el('button', 'pet-action-btn');
  tellBtn.type = 'button';
  tellBtn.dataset.openView = 'tell';
  tellBtn.innerHTML = `<span class="pet-action-main">${ACTION_ICONS.tell}<span class="pet-action-label">Tell Leo</span></span><span class="pet-action-tag text-muted">›</span>`;
  buttons.push(tellBtn);

  // Botón de sub-vista inline "Mi cuenta"
  const accountBtn = el('button', 'pet-action-btn');
  accountBtn.type = 'button';
  accountBtn.dataset.openView = 'account';
  accountBtn.innerHTML = `<span class="pet-action-main">${ACTION_ICONS.account}<span class="pet-action-label">Mi cuenta</span></span><span class="pet-action-tag text-muted">›</span>`;
  buttons.push(accountBtn);

  actionsWrap.replaceChildren(...buttons);

  const hasDisabledAi = getPetActions().some((a) => a.id === 'ai_assistant' && !a.available);
  placeholderEl.hidden = !hasDisabledAi;
  logoutWrap.hidden = typeof accountHooks.onLogout !== 'function';
}

function showSummaryView(result) {
  activeView = 'summary';
  resetLogoutConfirm();
  const d = result.data ?? {
    overdue: 0,
    today: 0,
    upcoming: 0,
    unscheduled: 0,
    completed: 0,
    total: 0,
    streakCurrent: 0,
    streakBest: 0,
  };
  backBtn.hidden = false;
  syncThemeButton();
  titleEl.textContent = 'Resumen rápido';
  actionsWrap.hidden = true;
  placeholderEl.hidden = true;
  logoutWrap.hidden = true;
  statusEl.hidden = true;
  tellWrap.hidden = true;
  accountWrap.hidden = true;
  summaryWrap.hidden = false;

  const user = accountHooks.getUser?.() ?? {};
  const streakCurrent = Math.max(0, Math.floor(Number(d.streakCurrent ?? user.streakCurrent) || 0));
  const streakBest = Math.max(
    streakCurrent,
    Math.floor(Number(d.streakBest ?? user.streakBest) || 0),
  );

  const stats = [
    { label: 'Vencidos', value: String(d.overdue), alert: d.overdue > 0 },
    { label: 'Hoy', value: String(d.today), alert: false },
    { label: 'Sin fecha', value: String(d.unscheduled), alert: false },
    { label: 'Próximos', value: String(d.upcoming), alert: false },
    { label: 'Hechos', value: String(d.completed), alert: false },
    {
      label: streakBest > streakCurrent ? `Racha · Máx ${streakBest}d` : 'Racha',
      value: `🔥 ${streakCurrent}d`,
      alert: false,
    },
  ];

  summaryGrid.replaceChildren(
    ...stats.map((s) => {
      const box = el('div', `pet-stat${s.alert ? ' is-alert' : ''}`);
      box.append(
        el('span', 'pet-stat-value', s.value),
        el('span', 'pet-stat-label', s.label),
      );
      return box;
    }),
  );
  summaryMsg.textContent = result.message || '';
  backBtn.focus();
}

function showTellView() {
  activeView = 'tell';
  resetLogoutConfirm();
  backBtn.hidden = false;
  syncThemeButton();
  titleEl.textContent = 'Tell Leo';
  actionsWrap.hidden = true;
  placeholderEl.hidden = true;
  logoutWrap.hidden = true;
  statusEl.hidden = true;
  summaryWrap.hidden = true;
  accountWrap.hidden = true;
  tellWrap.hidden = false;

  selectedTellTag = 'Comentario';
  syncTellTagButtons();
  tellTextarea.value = '';
  syncTellCounter();
  tellSubmitBtn.disabled = false;
  tellSubmitBtn.textContent = 'Enviar';
  setFieldFeedback(tellFeedbackEl, '');
  backBtn.focus();
}

function showAccountView() {
  activeView = 'account';
  resetLogoutConfirm();
  const user = accountHooks.getUser?.() ?? {};

  backBtn.hidden = false;
  syncThemeButton();
  titleEl.textContent = 'Mi cuenta';
  actionsWrap.hidden = true;
  placeholderEl.hidden = true;
  logoutWrap.hidden = true;
  statusEl.hidden = true;
  summaryWrap.hidden = true;
  tellWrap.hidden = true;
  accountWrap.hidden = false;

  syncAccountReadOnly();

  const canEditName = typeof accountHooks.onUpdateUsername === 'function';
  nameBox.hidden = !canEditName;
  nameBox.open = false;
  nameInput.value = user.username || user.displayName || '';
  setFieldFeedback(nameFeedbackEl, '');

  const canChangePass = Boolean(user.canChangePassword && accountHooks.onChangePassword);
  passwordBox.hidden = !canChangePass;
  passwordBox.open = false;
  currentPassInput.value = '';
  newPassInput.value = '';
  setFieldFeedback(passwordFeedbackEl, '');

  // Sin autofocus en inputs para evitar abrir el teclado en móvil.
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

function onUserUpdated() {
  if (!mounted || activeView !== 'account') return;
  syncAccountReadOnly();
}

async function onActionsClick(e) {
  const openViewBtn = e.target.closest('[data-open-view]');
  if (openViewBtn) {
    const target = openViewBtn.dataset.openView;
    if (target === 'account') showAccountView();
    else if (target === 'tell') showTellView();
    return;
  }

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
      if (feedbackTimer !== null) clearTimeout(feedbackTimer);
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

function onTellTagClick(e) {
  const btn = e.target.closest('[data-tell-tag]');
  if (!btn) return;
  selectedTellTag = btn.dataset.tellTag;
  syncTellTagButtons();
}

async function onTellSubmit(e) {
  e.preventDefault();
  if (tellSubmitBtn.disabled) return;

  const message = tellTextarea.value.trim().slice(0, MAX_TELL_LEN);
  if (!message) {
    setFieldFeedback(tellFeedbackEl, 'Escribe un mensaje antes de enviar.', 'error');
    return;
  }
  if (typeof actionContext.repo?.createTellMessage !== 'function') {
    setFieldFeedback(tellFeedbackEl, 'No se pudo enviar en este momento.', 'error');
    return;
  }

  const user = accountHooks.getUser?.() ?? {};
  const activeModule = accountHooks.getActiveModule?.() || 'home';

  tellSubmitBtn.disabled = true;
  tellSubmitBtn.textContent = 'Enviando…';
  setFieldFeedback(tellFeedbackEl, '');

  try {
    await actionContext.repo.createTellMessage({
      message,
      tag: selectedTellTag,
      uid: user.uid || '',
      username: user.username || user.displayName || '',
      email: user.email || '',
      activeModule,
      read: false,
      createdAt: Date.now(),
    });
    tellTextarea.value = '';
    selectedTellTag = 'Comentario';
    syncTellTagButtons();
    syncTellCounter();
    setFieldFeedback(tellFeedbackEl, 'Enviado a Leo ✓', 'ok');
  } catch (err) {
    console.error('[petMenu] error al enviar Tell Leo:', err);
    setFieldFeedback(tellFeedbackEl, 'No se pudo enviar. Intenta de nuevo.', 'error');
  } finally {
    tellSubmitBtn.disabled = false;
    tellSubmitBtn.textContent = 'Enviar';
  }
}

async function onNameSubmit(e) {
  e.preventDefault();
  if (typeof accountHooks.onUpdateUsername !== 'function') return;
  nameSubmitBtn.disabled = true;
  setFieldFeedback(nameFeedbackEl, '');
  try {
    const saved = await accountHooks.onUpdateUsername(nameInput.value);
    nameInput.value = saved;
    syncAccountReadOnly();
    setFieldFeedback(nameFeedbackEl, 'Guardado ✓', 'ok');
  } catch (err) {
    setFieldFeedback(nameFeedbackEl, err?.message || 'No se pudo guardar.', 'error');
  } finally {
    nameSubmitBtn.disabled = false;
  }
}

async function onPasswordSubmit(e) {
  e.preventDefault();
  if (typeof accountHooks.onChangePassword !== 'function') return;
  passwordSubmitBtn.disabled = true;
  setFieldFeedback(passwordFeedbackEl, '');
  try {
    await accountHooks.onChangePassword(currentPassInput.value, newPassInput.value);
    currentPassInput.value = '';
    newPassInput.value = '';
    setFieldFeedback(passwordFeedbackEl, 'Contraseña actualizada ✓', 'ok');
  } catch (err) {
    setFieldFeedback(passwordFeedbackEl, err?.message || 'No se pudo actualizar.', 'error');
  } finally {
    passwordSubmitBtn.disabled = false;
  }
}

async function onLogoutClick() {
  if (typeof accountHooks.onLogout !== 'function') return;
  if (!logoutConfirming) {
    logoutConfirming = true;
    logoutBtn.classList.add('is-confirming');
    logoutBtn.textContent = '¿Seguro? Toca de nuevo';
    logoutConfirmTimer = setTimeout(resetLogoutConfirm, 4000);
    return;
  }
  logoutBtn.disabled = true;
  logoutBtn.textContent = 'Cerrando…';
  clearTimers();
  close();
  await accountHooks.onLogout();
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
        <h2 class="pet-menu-title" id="pet-menu-title" data-role="title">Monito</h2>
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
    <div class="pet-menu-logout-wrap" data-role="logout-wrap" hidden>
      <button type="button" class="pet-logout-btn" data-role="logout">Cerrar sesión</button>
    </div>
    <div class="pet-summary" data-role="summary" hidden>
      <div class="pet-summary-grid" data-role="summary-grid"></div>
      <p class="pet-summary-msg text-muted" data-role="summary-msg"></p>
    </div>
    <div class="pet-tell" data-role="tell" hidden>
      <div class="pet-tell-tags" role="group" aria-label="Tipo de mensaje" data-role="tell-tags">
        ${TELL_TAGS.map(
          (t) =>
            `<button type="button" class="btn btn-chip pet-tell-chip" data-tell-tag="${t}" aria-pressed="${t === 'Comentario'}">${t}</button>`,
        ).join('')}
      </div>
      <form class="pet-tell-form" data-role="tell-form" novalidate>
        <textarea
          name="message"
          rows="4"
          maxlength="${MAX_TELL_LEN}"
          placeholder="Cuéntale algo a Leo: ideas, bugs o sugerencias..."
          aria-label="Mensaje para Leo"
        ></textarea>
        <div class="pet-tell-foot">
          <span class="pet-tell-count text-muted" data-role="tell-count">0/${MAX_TELL_LEN}</span>
          <button type="submit" class="btn btn-sm btn-primary" data-role="tell-submit">Enviar</button>
        </div>
        <p class="pet-account-feedback" data-role="tell-feedback" role="status" aria-live="polite" hidden></p>
      </form>
    </div>
    <div class="pet-account" data-role="account" hidden>
      <div class="pet-account-card">
        <div class="pet-account-field">
          <div class="pet-account-label-row">
            <span class="text-muted">Usuario</span>
            <span class="pet-admin-badge" data-role="admin-badge" hidden>Admin</span>
          </div>
          <span class="pet-account-value" data-role="account-username"></span>
        </div>
        <div class="pet-account-field">
          <span class="text-muted">Correo</span>
          <span class="pet-account-email" data-role="account-email"></span>
        </div>
      </div>
      <details class="pet-collapsible" data-role="name-box">
        <summary>Cambiar nombre de usuario</summary>
        <form class="pet-account-form pet-collapsible-body" data-role="name-form" novalidate>
          <div class="pet-account-row">
            <input type="text" name="username" minlength="3" maxlength="${MAX_USERNAME_LEN}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="tu_usuario" aria-label="Nuevo nombre de usuario" />
            <button type="submit" class="btn btn-sm btn-primary" data-role="name-submit">Guardar</button>
          </div>
          <span class="pet-account-hint text-muted">3–20 caracteres · letras, números, . y _</span>
          <p class="pet-account-feedback" data-role="name-feedback" role="status" aria-live="polite" hidden></p>
        </form>
      </details>
      <details class="pet-collapsible" data-role="password-box" hidden>
        <summary>Cambiar contraseña</summary>
        <form class="pet-password-form pet-collapsible-body" data-role="password-form" novalidate>
          <input type="password" name="currentPassword" autocomplete="current-password" placeholder="Contraseña actual" aria-label="Contraseña actual" />
          <input type="password" name="newPassword" autocomplete="new-password" minlength="6" placeholder="Nueva contraseña (mín. 6)" aria-label="Nueva contraseña" />
          <button type="submit" class="btn btn-sm btn-primary" data-role="password-submit">Actualizar</button>
          <p class="pet-account-feedback" data-role="password-feedback" role="status" aria-live="polite" hidden></p>
        </form>
      </details>
    </div>`;

  backBtn = panel.querySelector('[data-role="back"]');
  titleEl = panel.querySelector('[data-role="title"]');
  themeBtn = panel.querySelector('[data-role="theme-toggle"]');
  closeBtn = panel.querySelector('[data-role="close"]');
  actionsWrap = panel.querySelector('[data-role="actions"]');
  statusEl = panel.querySelector('[data-role="status"]');
  placeholderEl = panel.querySelector('[data-role="placeholder"]');
  logoutWrap = panel.querySelector('[data-role="logout-wrap"]');
  logoutBtn = panel.querySelector('[data-role="logout"]');

  summaryWrap = panel.querySelector('[data-role="summary"]');
  summaryGrid = panel.querySelector('[data-role="summary-grid"]');
  summaryMsg = panel.querySelector('[data-role="summary-msg"]');

  tellWrap = panel.querySelector('[data-role="tell"]');
  tellTagsEl = panel.querySelector('[data-role="tell-tags"]');
  tellForm = panel.querySelector('[data-role="tell-form"]');
  tellTextarea = tellForm.elements.message;
  tellCountEl = panel.querySelector('[data-role="tell-count"]');
  tellSubmitBtn = panel.querySelector('[data-role="tell-submit"]');
  tellFeedbackEl = panel.querySelector('[data-role="tell-feedback"]');

  accountWrap = panel.querySelector('[data-role="account"]');
  accountUsernameEl = panel.querySelector('[data-role="account-username"]');
  accountEmailEl = panel.querySelector('[data-role="account-email"]');
  adminBadgeEl = panel.querySelector('[data-role="admin-badge"]');
  nameBox = panel.querySelector('[data-role="name-box"]');
  nameForm = panel.querySelector('[data-role="name-form"]');
  nameInput = nameForm.elements.username;
  nameSubmitBtn = panel.querySelector('[data-role="name-submit"]');
  nameFeedbackEl = panel.querySelector('[data-role="name-feedback"]');
  passwordBox = panel.querySelector('[data-role="password-box"]');
  passwordForm = panel.querySelector('[data-role="password-form"]');
  currentPassInput = passwordForm.elements.currentPassword;
  newPassInput = passwordForm.elements.newPassword;
  passwordSubmitBtn = panel.querySelector('[data-role="password-submit"]');
  passwordFeedbackEl = panel.querySelector('[data-role="password-feedback"]');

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
  tellTagsEl.addEventListener('click', onTellTagClick);
  tellTextarea.addEventListener('input', syncTellCounter);
  tellForm.addEventListener('submit', onTellSubmit);
  nameForm.addEventListener('submit', onNameSubmit);
  passwordForm.addEventListener('submit', onPasswordSubmit);
  logoutBtn.addEventListener('click', onLogoutClick);

  document.addEventListener('themechange', onThemeChange);
  window.addEventListener('lighter:user-updated', onUserUpdated);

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

function configure(hooks = {}) {
  accountHooks = { ...accountHooks, ...hooks };
}

function open({ trigger = null, getTodos, isLoaded, repo, theme = null } = {}) {
  ensureMounted();
  if (triggerEl && triggerEl !== trigger) syncTriggerExpanded(false);
  triggerEl = trigger;
  themeController = theme;
  actionContext = { getTodos, isLoaded, repo, getUser: () => accountHooks.getUser?.() };

  clearTimers();
  showInlineStatus('');
  showActionsView();
  positionDesktopPopover(triggerEl);
  setOpen(true);
  actionsWrap.querySelector('button')?.focus();
}

function close() {
  if (!mounted || !isOpen) return;
  clearTimers();
  resetLogoutConfirm();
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
  clearTimers();
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('themechange', onThemeChange);
  window.removeEventListener('lighter:user-updated', onUserUpdated);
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
  configure,
  open,
  close,
  toggle,
  destroy,
};
