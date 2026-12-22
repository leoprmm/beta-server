// Store central de "todos" (fuente única de verdad) con Optimistic UI.
// Mantiene UN único listener de repo.subscribe('todos') en memoria, aplica cambios al instante
// y revierte limpiamente si la escritura en Firestore/local falla.
import { repo } from '../data/repo.js';
import { normalizeDueDate } from './dateUtils.js';
import { applyRewardOptimistic, awardedAmountOf, rewardForTodo } from './progression.js';
import { addMindEntryConfirmed, deleteMindEntry, updateMindEntry } from './mindStore.js';

const COLLECTION = 'todos';

let items = [];
let loaded = false;
let repoUnsub = null;
const listeners = new Set();

// Seguimiento por id para evitar que un snapshot intermedio pise una escritura optimista en curso
// y para serializar operaciones sucesivas sobre el mismo ítem.
const pendingCounts = new Map();
const idQueues = new Map();

function newTodoId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `t-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
}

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
    savedToMind: Boolean(doc.savedToMind),
    savedToMindSpaceId:
      typeof doc.savedToMindSpaceId === 'string' ? doc.savedToMindSpaceId : null,
    savedToMindEntryId:
      typeof doc.savedToMindEntryId === 'string' ? doc.savedToMindEntryId : null,
    schemaVersion: doc.schemaVersion ?? 1,
  };
}

function emit() {
  const snapshot = items;
  listeners.forEach((fn) => fn(snapshot));
}

function incPending(id) {
  pendingCounts.set(id, (pendingCounts.get(id) ?? 0) + 1);
}

function decPending(id) {
  const next = (pendingCounts.get(id) ?? 1) - 1;
  if (next <= 0) pendingCounts.delete(id);
  else pendingCounts.set(id, next);
}

function enqueueForId(id, task) {
  const prev = idQueues.get(id) ?? Promise.resolve();
  incPending(id);
  const next = prev
    .catch(() => {})
    .then(task)
    .finally(() => {
      decPending(id);
      if (idQueues.get(id) === next) idQueues.delete(id);
    });
  idQueues.set(id, next);
  return next;
}

// Combina el snapshot remoto preservando ítems con escrituras locales aún pendientes.
function mergeSnapshot(remoteDocs) {
  const remote = remoteDocs.map(normalizeTodo);
  if (pendingCounts.size === 0) {
    items = remote;
    return;
  }
  const localById = new Map(items.map((t) => [t.id, t]));
  const merged = [];
  const seen = new Set();

  for (const doc of remote) {
    seen.add(doc.id);
    if (pendingCounts.has(doc.id)) {
      const local = localById.get(doc.id);
      if (local) merged.push(local);
      // Si no está en localById significa que hay un delete pendiente; no lo reinsertamos.
    } else {
      merged.push(doc);
    }
  }

  // Conserva ítems creados optimísticamente que aún no llegan en el snapshot.
  for (const id of pendingCounts.keys()) {
    if (!seen.has(id)) {
      const local = localById.get(id);
      if (local) merged.push(local);
    }
  }

  items = merged;
}

export function startTodosStore() {
  if (repoUnsub) return;
  repoUnsub = repo.subscribe(COLLECTION, (docs) => {
    mergeSnapshot(docs);
    loaded = true;
    emit();
  });
}

export function stopTodosStore() {
  repoUnsub?.();
  repoUnsub = null;
  items = [];
  loaded = false;
  pendingCounts.clear();
  idQueues.clear();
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

// Crea un todo en memoria al instante y persiste en segundo plano con rollback en error.
export async function createTodo({ title, dueDate = null }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return null;

  const nextItem = normalizeTodo({
    id: newTodoId(),
    title: cleanTitle,
    dueDate: normalizeDueDate(dueDate),
    done: false,
    createdAt: Date.now(),
    completedAt: null,
    xpAwarded: false,
    rewardedXp: 0,
    schemaVersion: 1,
  });

  items = [...items, nextItem];
  emit();

  enqueueForId(nextItem.id, async () => {
    try {
      await repo.save(COLLECTION, nextItem);
    } catch (err) {
      console.error('[todosStore] error al crear todo, revirtiendo:', err);
      items = items.filter((t) => t.id !== nextItem.id);
      emit();
    }
  });

  return nextItem;
}

// Actualiza un todo al instante en memoria y revierte si falla la persistencia.
export async function updateTodo(id, patch) {
  const current = getTodoById(id);
  if (!current) return null;
  const nextTitle = patch.title !== undefined ? String(patch.title).trim() : current.title;
  if (!nextTitle) return null;
  const nextDueDate = patch.dueDate !== undefined ? normalizeDueDate(patch.dueDate) : current.dueDate;

  const updated = {
    ...current,
    title: nextTitle,
    dueDate: nextDueDate,
    savedToMind:
      patch.savedToMind !== undefined ? Boolean(patch.savedToMind) : current.savedToMind,
    savedToMindSpaceId:
      patch.savedToMindSpaceId !== undefined
        ? patch.savedToMindSpaceId
        : current.savedToMindSpaceId,
    savedToMindEntryId:
      patch.savedToMindEntryId !== undefined
        ? patch.savedToMindEntryId
        : current.savedToMindEntryId,
  };

  items = items.map((t) => (t.id === id ? updated : t));
  emit();

  enqueueForId(id, async () => {
    try {
      await repo.save(COLLECTION, updated);
      if (
        updated.savedToMind &&
        updated.savedToMindSpaceId &&
        updated.savedToMindEntryId
      ) {
        await updateMindEntry(
          updated.savedToMindSpaceId,
          updated.savedToMindEntryId,
          updated.title,
          { dueDate: updated.dueDate, todoId: updated.id },
        );
      }
    } catch (err) {
      console.error('[todosStore] error al editar todo, revirtiendo:', err);
      items = items.map((t) => (t.id === id ? current : t));
      emit();
    }
  });

  return updated;
}

// Marca/desmarca un todo optimísticamente (incluyendo XP reversible).
export async function toggleTodo(id) {
  const current = getTodoById(id);
  if (!current) return null;

  let nextItem;
  let delta;
  let result;

  if (!current.done) {
    const r = rewardForTodo(current);
    delta = current.xpAwarded ? { xp: 0 } : r;
    const rewardOp = delta.xp ? applyRewardOptimistic(delta) : null;
    nextItem = {
      ...current,
      done: true,
      completedAt: Date.now(),
      xpAwarded: true,
      rewardedXp: r.xp,
    };
    result = {
      xp: r.xp,
      leveledUp: Boolean(rewardOp?.leveledUp),
      undone: false,
    };

    items = items.map((t) => (t.id === id ? nextItem : t));
    emit();

    enqueueForId(id, async () => {
      try {
        await repo.save(COLLECTION, nextItem);
        if (rewardOp) await rewardOp.persisted;
      } catch (err) {
        console.error('[todosStore] error al completar todo, revirtiendo:', err);
        items = items.map((t) => (t.id === id ? current : t));
        emit();
        if (delta.xp) {
          applyRewardOptimistic({ xp: -delta.xp });
        }
      }
    });

    return result;
  }

  const awarded = awardedAmountOf(current);
  delta = { xp: -awarded.xp };
  const rewardOp = delta.xp ? applyRewardOptimistic(delta) : null;
  nextItem = {
    ...current,
    done: false,
    completedAt: null,
    xpAwarded: false,
    rewardedXp: 0,
  };
  result = {
    xp: -awarded.xp,
    leveledUp: false,
    undone: true,
  };

  items = items.map((t) => (t.id === id ? nextItem : t));
  emit();

  enqueueForId(id, async () => {
    try {
      await repo.save(COLLECTION, nextItem);
      if (rewardOp) await rewardOp.persisted;
    } catch (err) {
      console.error('[todosStore] error al desmarcar todo, revirtiendo:', err);
      items = items.map((t) => (t.id === id ? current : t));
      emit();
      if (delta.xp) {
        applyRewardOptimistic({ xp: -delta.xp });
      }
    }
  });

  return result;
}

// Elimina un todo optimísticamente sin modificar la XP ya ganada.
export async function deleteTodo(id) {
  const current = getTodoById(id);
  if (!current) return false;

  items = items.filter((t) => t.id !== id);
  emit();

  enqueueForId(id, async () => {
    try {
      await repo.remove(COLLECTION, id);
    } catch (err) {
      console.error('[todosStore] error al eliminar todo, revirtiendo:', err);
      if (!items.some((t) => t.id === current.id)) {
        items = [...items, current];
        emit();
      }
    }
  });

  return true;
}

// Elimina un todo y RESUELVE solo cuando el borrado quedó confirmado; si falla, restaura y lanza.
async function deleteTodoConfirmed(id) {
  const current = getTodoById(id);
  if (!current) return false;

  items = items.filter((t) => t.id !== id);
  emit();

  await enqueueForId(id, async () => {
    try {
      await repo.remove(COLLECTION, id);
    } catch (err) {
      console.error('[todosStore] error al eliminar todo, revirtiendo:', err);
      if (!items.some((t) => t.id === current.id)) {
        items = [...items, current];
        emit();
      }
      throw err;
    }
  });
  return true;
}

// Mueve una nota a un espacio de Mind SIN duplicarla:
// 1) guarda la entrada en Mind y espera la confirmación de la escritura;
// 2) solo entonces borra la nota de To do (UI y repo).
// Si falla el paso 1, la nota no se toca. Si falla el paso 2, se deshace la entrada de Mind.
export async function moveTodoToMind(id, spaceId) {
  const todo = getTodoById(id);
  if (!todo) return null;

  const alreadyInTarget = todo.savedToMindSpaceId === spaceId && todo.savedToMindEntryId;
  const entry = alreadyInTarget
    ? { id: todo.savedToMindEntryId }
    : await addMindEntryConfirmed(spaceId, todo.title, { dueDate: todo.dueDate });

  try {
    await deleteTodoConfirmed(id);
  } catch (err) {
    if (!alreadyInTarget) await deleteMindEntry(spaceId, entry.id).catch(() => {});
    throw err;
  }

  // Vínculo antiguo (legado) en otro espacio: se retira para que tampoco quede duplicada ahí.
  if (todo.savedToMindSpaceId && todo.savedToMindEntryId && !alreadyInTarget) {
    await deleteMindEntry(todo.savedToMindSpaceId, todo.savedToMindEntryId).catch(() => {});
  }
  return entry;
}

// Elimina en lote todos los items completados (done === true) sin revertir XP ya ganada.
export async function clearCompletedTodos() {
  const completed = items.filter((t) => t.done);
  if (!completed.length) return 0;

  const doneIds = completed.map((t) => t.id);
  const doneSet = new Set(doneIds);

  doneIds.forEach((id) => incPending(id));
  items = items.filter((t) => !doneSet.has(t.id));
  emit();

  try {
    await repo.removeMany(COLLECTION, doneIds);
  } catch (err) {
    console.error('[todosStore] error al limpiar hechos, revirtiendo:', err);
    const existingIds = new Set(items.map((t) => t.id));
    const toRestore = completed.filter((t) => !existingIds.has(t.id));
    if (toRestore.length) {
      items = [...items, ...toRestore];
      emit();
    }
    throw err;
  } finally {
    doneIds.forEach((id) => decPending(id));
  }

  return completed.length;
}
