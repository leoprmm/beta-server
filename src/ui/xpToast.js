import './xpToast.css';

let toastEl = null;
let timer = null;

function ensureMounted() {
  if (toastEl) return;
  toastEl = document.createElement('div');
  toastEl.className = 'xp-toast';
  toastEl.setAttribute('role' ,'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.setAttribute('aria-atomic', 'true');
  toastEl.innerHTML = '<span data-role="xp-toast-value"></span>';
  document.body.append(toastEl);
}

function show(amount) {
  const xp = Math.max(0, Math.floor(Number(amount) || 0));
  if (!xp) return;
  ensureMounted();
  const valueEl = toastEl.querySelector('[data-role="xp-toast-value"]');
  valueEl.textContent = `+${xp} XP`;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  toastEl.classList.remove('open');
  void toastEl.offsetWidth;
  toastEl.classList.add('open');
  timer = setTimeout(() => {
    toastEl.classList.remove('open');
    timer = null;
  }, 1200);
}

function destroy() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  toastEl?.remove();
  toastEl = null;
}

export const xpToast = { show, destroy };
