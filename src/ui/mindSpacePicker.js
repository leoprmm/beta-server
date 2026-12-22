import './mindSpacePicker.css';
import { getMindSpaces, subscribeMindSpaces } from '../core/mindStore.js';

let mounted = false;
let backdrop = null;
let dialog = null;
let listEl = null;
let closeBtn = null;
let pending = null;
let unsub = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setOpen(open) {
  if (!mounted) return;
  backdrop.classList.toggle('open', open);
  dialog.classList.toggle('open', open);
  dialog.inert = !open;
  if (open) {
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
  backdrop = el('div', 'mind-space-picker-backdrop');
  dialog = el('div', 'mind-space-picker');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'mind-space-picker-title');
  dialog.inert = true;
  dialog.innerHTML = `
    <div class="mind-space-picker-head">
      <div>
        <h2 id="mind-space-picker-title">Guardar nota en Mind</h2>
        <p class="mind-space-picker-preview text-muted" data-role="preview"></p>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-role="close">Cerrar</button>
    </div>
    <div class="mind-space-picker-list" data-role="list"></div>`;
  closeBtn = dialog.querySelector('[data-role="close"]');
  listEl = dialog.querySelector('[data-role="list"]');
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  listEl.addEventListener('click', onListClick);
  document.body.append(backdrop, dialog);
}

function renderSpaces() {
  if (!listEl) return;
  const spaces = getMindSpaces();
  listEl.replaceChildren();
  if (!spaces.length) {
    listEl.append(el('p', 'mind-space-picker-empty text-muted', 'Aún no tienes espacios en Mind'));
    return;
  }
  if (pending?.currentSpaceId) {
    const unlink = el('button', 'mind-space-picker-unlink');
    unlink.type = 'button';
    unlink.dataset.unlink = 'true';
    unlink.textContent = 'Quitar vínculo';
    listEl.append(unlink);
  }
  for (const space of spaces) {
    const button = el('button', 'mind-space-picker-choice');
    button.type = 'button';
    button.dataset.spaceId = space.id;
    const name = el('strong', 'mind-space-picker-name', space.title);
    const count = (space.entries?.length ?? 0);
    const meta = el(
      'span',
      'mind-space-picker-meta text-muted',
      `${count} ${count === 1 ? 'entrada' : 'entradas'}`,
    );
    button.append(name, meta);
    if (pending?.currentSpaceId === space.id) {
      button.classList.add('is-current');
      const current = el('span', 'mind-space-picker-current', 'Actual');
      button.append(current);
    }
    if (space.thermometerId || space.linkedEventId) {
      button.classList.add('is-linked');
    }
    listEl.append(button);
  }
}

async function onListClick(e) {
  if (e.target.closest('[data-unlink]')) {
    if (pending?.onUnlink) await pending.onUnlink();
    close();
    return;
  }
  const button = e.target.closest('[data-space-id]');
  if (!button || button.disabled) return;
  const space = getMindSpaces().find((item) => item.id === button.dataset.spaceId);
  if (!space || !pending) return;
  if (pending.currentSpaceId === space.id) {
    close();
    return;
  }
  button.disabled = true;
  await pending.onSelect(space);
  close();
}

export function openMindSpacePicker({
  title,
  opener = null,
  onSelect,
  currentSpaceId = null,
  onUnlink = null,
}) {
  ensureMounted();
  pending = { opener, onSelect, currentSpaceId, onUnlink };
  dialog.querySelector('[data-role="preview"]').textContent =
    title.length > 90 ? `${title.slice(0, 87)}…` : title;
  renderSpaces();
  unsub?.();
  unsub = subscribeMindSpaces(renderSpaces);
  setOpen(true);
  closeBtn.focus();
}

export function close() {
  if (!mounted) return;
  setOpen(false);
  unsub?.();
  unsub = null;
  const opener = pending?.opener;
  pending = null;
  opener?.focus?.();
}

export function destroyMindSpacePicker() {
  if (!mounted) return;
  close();
  closeBtn?.removeEventListener('click', close);
  backdrop?.remove();
  dialog?.remove();
  mounted = false;
  backdrop = null;
  dialog = null;
  listEl = null;
  closeBtn = null;
}
