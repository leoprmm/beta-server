// Notificación/burbuja no bloqueante del monito al desbloquear un módulo por nivel.
// Escucha el evento desacoplado 'lighter:module-unlocked' en cualquier vista activa.
import './petUnlockToast.css';
import { loadModule } from '../registry.js';

const MINI_MONITO = `
<svg class="pet-unlock-avatar" viewBox="0 0 100 100" width="36" height="36" aria-hidden="true">
  <circle cx="14" cy="52" r="12" fill="#8b5a2b"/><circle cx="14" cy="52" r="6" fill="#f1d3a5"/>
  <circle cx="86" cy="52" r="12" fill="#8b5a2b"/><circle cx="86" cy="52" r="6" fill="#f1d3a5"/>
  <circle cx="50" cy="48" r="38" fill="#8b5a2b"/>
  <ellipse cx="50" cy="58" rx="27" ry="23" fill="#f1d3a5"/>
  <circle cx="38" cy="45" r="5" fill="#1a1033"/><circle cx="62" cy="45" r="5" fill="#1a1033"/>
  <circle cx="40" cy="43" r="1.6" fill="#fff"/><circle cx="64" cy="43" r="1.6" fill="#fff"/>
  <ellipse cx="50" cy="56" rx="4" ry="3" fill="#8b5a2b"/>
  <path d="M38 66q12 10 24 0" fill="none" stroke="#8b5a2b" stroke-width="3" stroke-linecap="round"/>
</svg>`;

const AUTO_HIDE_MS = 4800;

let toastEl = null;
let titleEl = null;
let subEl = null;
let hideTimer = null;
let active = false;

function clearTimer() {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function hide() {
  clearTimer();
  if (!toastEl) return;
  toastEl.classList.remove('open');
}

function ensureEl() {
  if (toastEl) return;
  toastEl = document.createElement('aside');
  toastEl.className = 'pet-unlock-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.innerHTML = `
    ${MINI_MONITO}
    <div class="pet-unlock-body">
      <strong class="pet-unlock-title" data-role="title"></strong>
      <span class="pet-unlock-sub" data-role="sub"></span>
    </div>
    <button type="button" class="pet-unlock-close" data-role="close" aria-label="Cerrar aviso">✕</button>`;

  titleEl = toastEl.querySelector('[data-role="title"]');
  subEl = toastEl.querySelector('[data-role="sub"]');
  toastEl.querySelector('[data-role="close"]').addEventListener('click', hide);
  document.body.append(toastEl);
}

export function formatUnlockMessage(moduleId, level, moduleTitle) {
  if (moduleId === 'store') {
    return `¡Nivel ${level}! Desbloqueaste la Tienda`;
  }
  return `¡Nivel ${level}! Desbloqueaste ${moduleTitle || moduleId}`;
}

async function onModuleUnlocked(event) {
  const { moduleId, level } = event?.detail ?? {};
  if (!moduleId) return;

  let moduleTitle = moduleId;
  try {
    const mod = await loadModule(moduleId);
    moduleTitle = mod?.meta?.title ?? moduleId;
  } catch {
    // Fallback al id del módulo si falla la carga.
  }

  // TODO(petGuide.js): Punto exacto de conexión para el tour interactivo guiado paso a paso.
  // Aquí se podrá invocar petGuide.startForModule(moduleId, { level }) en lugar de (o después de) esta burbuja.
  ensureEl();
  titleEl.textContent = formatUnlockMessage(moduleId, level ?? 2, moduleTitle);
  subEl.textContent = 'Ya está disponible en tu barra de módulos.';
  clearTimer();
  toastEl.classList.add('open');
  hideTimer = setTimeout(hide, AUTO_HIDE_MS);
}

export const petUnlockToast = {
  mount() {
    if (active) return;
    active = true;
    window.addEventListener('lighter:module-unlocked', onModuleUnlocked);
  },

  destroy() {
    if (!active) return;
    active = false;
    window.removeEventListener('lighter:module-unlocked', onModuleUnlocked);
    clearTimer();
    toastEl?.remove();
    toastEl = null;
    titleEl = null;
    subEl = null;
  },
};
