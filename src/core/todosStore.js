// Store central de "todos" (fuente única de verdad).
// Mantiene UN único listener de repo.subscribe('todos') en memoria para cambio instantáneo de vistas.
import { repo } from '../data/repo.js';
import { normalizeDueDate } from './dateUtils.js';
import { addReward, awardedAmountOf, rewardForTodo } from './progression.js';

const COLLECTION = 'todos';

let items = [];
let loaded = false;
let repoUnsub = null;
const listeners = new Set();
const busyIds = new Set();

export function normalizeTodo(doc) {
  const done = Boolean(doc.done);
  return {
    id: doc.id,
    title: typeof doc.title === 'string' ? doc.title : '',
    dueDate: normalizeDueDate(doc.dueDate),
    done,
    createdAt: typeof doc.createdAt === 'number' ? doc.createdAt : Date.now(),
    completedAt: done && typeof doc.completedAt === 'number' ? doc.completedAt : null,
    xpAwarded: Boolean(doc.xpAwarded),
    rewardedXp: typeof doc.rewardedXp === 'number' ? doc.rewardedXp : 0,
    rewardedCoins: typeof doc.rewardedCoins === 'number' ? doc.rewardedCoins : 0,
    schemaVersion: doc.schemaVersion ?? 1,
  };
}

function emit() {
  const snapshot = items;
  listeners.forEach((fn) => fn(snapshot));
}

export function startTodosStore() {
  if (repoUnsub) return;
  repoUnsub = repo.subscribe(COLLECTION, (docs) => {
    items = docs.map(normalizeTodo);
    loaded = true;
    emit();
  });
}

export function stopTodosStore() {
  repoUnsub?.();
  repoUnsub = null;
  items = [];
  loaded = false;
  busyIds.clear();
  emit();
}

export function getTodos() {
  return items;
}

export function isTodosLoaded() {
  return loaded;
}

export function getTodoById(id) {
  return items.find((t) => t.id === id) ?? null;
}

export function subscribeTodos(fn) {
  startTodosStore();
  listeners.add(fn);
  fn(items);
  return () => {
    listeners.delete(fn);
  };
}

export async function createTodo({ title, dueDate = null }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return null;
  return repo.save(COLLECTION, {
    title: cleanTitle,
    dueDate: normalizeDueDate(dueDate),
    done: false,
    createdAt: Date.now(),
    completedAt: null,
    xpAwarded: false,
    rewardedXp: 0,
    rewardedCoins: 0,
  });
}

export async function updateTodo(id, patch) {
  const current = getTodoById(id);
  if (!current) return null;
  const nextTitle = patch.title !== undefined ? String(patch.title).trim() : current.title;
  if (!nextTitle) return null;
  const nextDueDate = patch.dueDate !== undefined ? normalizeDueDate(patch.dueDate) : current.dueDate;
  return repo.save(COLLECTION, {
    ...current,
    title: nextTitle,
    dueDate: nextDueDate,
  });
}

// Marca/desmarca un todo conservando XP y monedas reversibles.
export async function toggleTodo(id) {
  if (busyIds.has(id)) return null;
  const item = getTodoById(id);
  if (!item) return null;

  busyIds.add(id);
  try {
    if (!item.done) {
      const r = rewardForTodo(item);
      let leveledUp = false;
      if (!item.xpAwarded) {
        ({ leveledUp } = await addReward(r));
      }
      await repo.save(COLLECTION, {
        ...item,
        done: true,
        completedAt: Date.now(),
        xpAwarded: true,
        rewardedXp: r.xp,
        rewardedCoins: r.coins,
      });
      return { xp: r.xp, coins: r.coins, leveledUp, undone: false };
    }

    const { xp, coins } = awardedAmountOf(item);
    if (xp || coins) await addReward({ xp: -xp, coins: -coins });
    await repo.save(COLLECTION, {
      ...item,
      done: false,
      completedAt: null,
      xpAwarded: false,
      rewardedXp: 0,
      rewardedCoins: 0,
    });
    return { xp: -xp, coins: -coins, leveledUp: false, undone: true };
  } finally {
    busyIds.delete(id);
  }
}

// Elimina un todo; si estaba completado con recompensa, la revierte para no dejar XP/monedas huérfanas.
export async function deleteTodo(id) {
  if (busyIds.has(id)) return false;
  const item = getTodoById(id);
  if (!item) return false;

  busyIds.add(id);
  try {
    if (item.done && item.xpAwarded) {
      const { xp, coins } = awardedAmountOf(item);
      if (xp || coins) await addReward({ xp: -xp, coins: -coins });
    }
    await repo.remove(COLLECTION, id);
    return true;
  } finally {
    busyIds.delete(id);
  }
}
