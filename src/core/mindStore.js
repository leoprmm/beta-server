// Store central de espacios y entradas de Mind (users/{uid}/mindSpaces/{spaceId}).
// Mantiene UN único listener de repo.subscribe('mindSpaces') con Optimistic UI y rollback seguro.
import { repo } from '../data/repo.js';
import { formatDmy, formatLongDateUpper, formatTimeHm, toLocalYmd } from './dateUtils.js';
import { applyRewardOptimistic, REWARDS } from './progression.js';

const COLLECTION = 'mindSpaces';

let spaces = [];
let loaded = false;
let repoUnsub = null;
const listeners = new Set();

const pendingCounts = new Map();
const idQueues = new Map();

function newId(prefix = 'm') {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
}

function normalizeEntry(raw) {
  return {
    id: typeof raw?.id === 'string' && raw.id ? raw.id : newId('e'),
    text: typeof raw?.text === 'string' ? raw.text : '',
    createdAt: typeof raw?.createdAt === 'number' ? raw.createdAt : Date.now(),
    xpAwarded: Boolean(raw?.xpAwarded),
    // Completada/pendiente. Entradas viejas sin el campo: se consideran hechas si ya tenían XP otorgado.
    done: typeof raw?.done === 'boolean' ? raw.done : Boolean(raw?.xpAwarded),
    rewardedXp: typeof raw?.rewardedXp === 'number' ? raw.rewardedXp : 0,
    todoId: typeof raw?.todoId === 'string' ? raw.todoId : null,
    dueDate: typeof raw?.dueDate === 'string' ? raw.dueDate : null,
  };
}

export function normalizeMindSpace(doc) {
  const now = Date.now();
  const createdAt = typeof doc?.createdAt === 'number' ? doc.createdAt : now;
  const updatedAt = typeof doc?.updatedAt === 'number' ? doc.updatedAt : createdAt;
  const rawEntries = Array.isArray(doc?.entries) ? doc.entries : [];
  return {
    id: doc?.id || newId('s'),
    title: typeof doc?.title === 'string' ? doc.title : '',
    createdAt,
    updatedAt,
    entries: rawEntries.map(normalizeEntry),
    linkedEventId: typeof doc?.linkedEventId === 'string' ? doc.linkedEventId : null,
    thermometerId: typeof doc?.thermometerId === 'string'
      ? doc.thermometerId
      : typeof doc?.linkedEventId === 'string'
        ? doc.linkedEventId
        : null,
    linkedImportance: typeof doc?.linkedImportance === 'number' ? doc.linkedImportance : null,
    schemaVersion: doc?.schemaVersion ?? 1,
  };
}

function sortSpaces(list) {
  return [...list].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

function emit() {
  const snapshot = spaces;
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

function mergeSnapshot(remoteDocs) {
  const remote = remoteDocs.map(normalizeMindSpace);
  if (pendingCounts.size === 0) {
    spaces = sortSpaces(remote);
    return;
  }
  const localById = new Map(spaces.map((s) => [s.id, s]));
  const merged = [];
  const seen = new Set();

  for (const doc of remote) {
    seen.add(doc.id);
    if (pendingCounts.has(doc.id)) {
      const local = localById.get(doc.id);
      if (local) merged.push(local);
    } else {
      merged.push(doc);
    }
  }

  for (const id of pendingCounts.keys()) {
    if (!seen.has(id)) {
      const local = localById.get(id);
      if (local) merged.push(local);
    }
  }

  spaces = sortSpaces(merged);
}

export function startMindStore() {
  if (repoUnsub) return;
  repoUnsub = repo.subscribe(COLLECTION, (docs) => {
    mergeSnapshot(docs);
    loaded = true;
    emit();
  });
}

export function stopMindStore() {
  repoUnsub?.();
  repoUnsub = null;
  spaces = [];
  loaded = false;
  pendingCounts.clear();
  idQueues.clear();
  emit();
}

export function getMindSpaces() {
  return spaces;
}

export function isMindLoaded() {
  return loaded;
}

export function getMindSpaceById(id) {
  return spaces.find((s) => s.id === id) ?? null;
}

// Espacio vinculado a un evento de Risk (por id del evento), o null.
export function findSpaceByLinkedEvent(eventId) {
  if (!eventId) return null;
  return spaces.find((s) => s.linkedEventId === eventId || s.thermometerId === eventId) ?? null;
}

export function subscribeMindSpaces(fn) {
  startMindStore();
  listeners.add(fn);
  fn(spaces);
  return () => {
    listeners.delete(fn);
  };
}

export async function createMindSpace({ title, id = null, linkedEventId = null, linkedImportance = null }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return null;

  const now = Date.now();
  const nextSpace = normalizeMindSpace({
    id: typeof id === 'string' && id ? id : newId('s'),
    title: cleanTitle,
    createdAt: now,
    updatedAt: now,
    entries: [],
    linkedEventId,
    linkedImportance,
    schemaVersion: 1,
  });

  spaces = sortSpaces([...spaces, nextSpace]);
  emit();

  enqueueForId(nextSpace.id, async () => {
    try {
      await repo.save(COLLECTION, nextSpace);
    } catch (err) {
      console.error('[mindStore] error al crear espacio, revirtiendo:', err);
      spaces = spaces.filter((s) => s.id !== nextSpace.id);
      emit();
    }
  });

  return nextSpace;
}

export async function ensureMindSpace({ id = null, title, linkedEventId = null, linkedImportance = null }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return null;
  if (id) {
    const linked = getMindSpaceById(id);
    if (linked) {
      return mutateSpace(
        id,
        (cur) => ({
          ...cur,
          title: cleanTitle,
          linkedEventId: linkedEventId ?? cur.linkedEventId ?? null,
          linkedImportance: linkedImportance ?? cur.linkedImportance ?? null,
          updatedAt: Date.now(),
        }),
        'error al vincular espacio Mind',
      );
    }
  }
  const existing = spaces.find((space) =>
    space.title.trim().toLocaleLowerCase() === cleanTitle.toLocaleLowerCase(),
  );
  return existing
    ? mutateSpace(
        existing.id,
        (cur) => ({
          ...cur,
          title: cleanTitle,
          linkedEventId: linkedEventId ?? cur.linkedEventId ?? null,
          linkedImportance: linkedImportance ?? cur.linkedImportance ?? null,
          updatedAt: Date.now(),
        }),
        'error al vincular espacio Mind',
      )
    : createMindSpace({
        id: id ?? undefined,
        title: cleanTitle,
        linkedEventId,
        linkedImportance,
      });
}

function mutateSpace(id, updater, errLabel) {
  const current = getMindSpaceById(id);
  if (!current) return null;
  const updated = updater(current);
  if (!updated) return null;

  spaces = sortSpaces(spaces.map((s) => (s.id === id ? updated : s)));
  emit();

  enqueueForId(id, async () => {
    try {
      await repo.save(COLLECTION, updated);
    } catch (err) {
      console.error(`[mindStore] ${errLabel}, revirtiendo:`, err);
      spaces = sortSpaces(spaces.map((s) => (s.id === id ? current : s)));
      emit();
    }
  });

  return updated;
}

export async function renameMindSpace(id, newTitle) {
  const clean = String(newTitle ?? '').trim();
  if (!clean) return null;
  return mutateSpace(
    id,
    (cur) => ({ ...cur, title: clean, updatedAt: Date.now() }),
    'error al renombrar espacio',
  );
}

// Vacía todas las entradas del espacio sin restar XP ya ganado.
export async function clearMindSpaceEntries(id) {
  return mutateSpace(
    id,
    (cur) => (cur.entries.length ? { ...cur, entries: [], updatedAt: Date.now() } : null),
    'error al vaciar entradas',
  );
}

export async function deleteMindSpace(id) {
  const current = getMindSpaceById(id);
  if (!current) return false;
  spaces = spaces.filter((s) => s.id !== id);
  emit();

  enqueueForId(id, async () => {
    try {
      // El evento de Risk vinculado NO se borra: al faltar el espacio vuelve al estado sin vincular.
      await repo.remove(COLLECTION, id);
    } catch (err) {
      console.error('[mindStore] error al eliminar espacio, revirtiendo:', err);
      if (!spaces.some((s) => s.id === current.id)) {
        spaces = sortSpaces([...spaces, current]);
        emit();
      }
    }
  });

  return true;
}

export async function addMindEntry(spaceId, text, meta = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) return null;
  const now = Date.now();
  const entry = normalizeEntry({
    id: newId('e'),
    text: clean,
    createdAt: now,
    xpAwarded: false,
    rewardedXp: 0,
    todoId: typeof meta.todoId === 'string' ? meta.todoId : null,
    dueDate: typeof meta.dueDate === 'string' ? meta.dueDate : null,
  });

  const updated = mutateSpace(
    spaceId,
    (cur) => ({
      ...cur,
      entries: [...cur.entries, entry],
      updatedAt: now,
    }),
    'error al agregar entrada',
  );
  return updated ? entry : null;
}

// Agrega una entrada y RESUELVE solo cuando la escritura quedó confirmada en el repo.
// Si falla, revierte la UI y lanza el error (para que quien llama NO borre el original).
export async function addMindEntryConfirmed(spaceId, text, meta = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) throw new Error('Texto vacío');
  const current = getMindSpaceById(spaceId);
  if (!current) throw new Error('Espacio de Mind no encontrado');

  const now = Date.now();
  const entry = normalizeEntry({
    id: newId('e'),
    text: clean,
    createdAt: now,
    xpAwarded: false,
    rewardedXp: 0,
    todoId: typeof meta.todoId === 'string' ? meta.todoId : null,
    dueDate: typeof meta.dueDate === 'string' ? meta.dueDate : null,
  });
  const updated = { ...current, entries: [...current.entries, entry], updatedAt: now };

  spaces = sortSpaces(spaces.map((s) => (s.id === spaceId ? updated : s)));
  emit();

  await enqueueForId(spaceId, async () => {
    try {
      await repo.save(COLLECTION, updated);
    } catch (err) {
      console.error('[mindStore] error al guardar entrada, revirtiendo:', err);
      spaces = sortSpaces(
        spaces.map((s) =>
          s.id === spaceId ? { ...s, entries: s.entries.filter((e) => e.id !== entry.id) } : s,
        ),
      );
      emit();
      throw err;
    }
  });
  return entry;
}

export async function updateMindEntry(spaceId, entryId, text, patch = {}) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return null;
  return mutateSpace(
    spaceId,
    (cur) => {
      if (!cur.entries.some((e) => e.id === entryId)) return null;
      return {
        ...cur,
        entries: cur.entries.map((e) =>
          e.id === entryId
            ? {
                ...e,
                text: clean,
                todoId: patch.todoId !== undefined ? patch.todoId : e.todoId,
                dueDate: patch.dueDate !== undefined ? patch.dueDate : e.dueDate,
              }
            : e
        ),
        updatedAt: Date.now(),
      };
    },
    'error al editar entrada',
  );
}

export async function moveMindEntry(fromSpaceId, entryId, toSpaceId, todo) {
  const from = getMindSpaceById(fromSpaceId);
  const entry = from?.entries.find((item) => item.id === entryId);
  if (!entry || fromSpaceId === toSpaceId) return entry;
  const to = getMindSpaceById(toSpaceId);
  if (!to) return null;

  const nextEntry = normalizeEntry({
    ...entry,
    text: todo?.title ?? entry.text,
    todoId: todo?.id ?? entry.todoId,
    dueDate: todo?.dueDate ?? entry.dueDate ?? null,
  });

  const now = Date.now();
  mutateSpace(
    fromSpaceId,
    (cur) => ({
      ...cur,
      entries: cur.entries.filter((item) => item.id !== entryId),
      updatedAt: now,
    }),
    'error al mover entrada desde Mind',
  );
  mutateSpace(
    toSpaceId,
    (cur) => ({
      ...cur,
      entries: [...cur.entries.filter((item) => item.id !== entryId), nextEntry],
      updatedAt: now,
    }),
    'error al mover entrada a Mind',
  );
  return nextEntry;
}

// Otorga o revierte XP de una entrada usando la misma mecánica reversible de Lighter.
export async function toggleMindEntryXp(spaceId, entryId) {
  const current = getMindSpaceById(spaceId);
  const entry = current?.entries.find((e) => e.id === entryId);
  if (!current || !entry) return null;

  const base = REWARDS.note;
  let nextEntry;
  let delta;
  let result;

  if (!entry.xpAwarded) {
    delta = { xp: base.xp };
    nextEntry = {
      ...entry,
      xpAwarded: true,
      done: true,
      rewardedXp: base.xp,
    };
    const rewardOp = applyRewardOptimistic(delta);
    result = { xp: base.xp, leveledUp: Boolean(rewardOp?.leveledUp), undone: false };

    const updated = {
      ...current,
      entries: current.entries.map((e) => (e.id === entryId ? nextEntry : e)),
      updatedAt: Date.now(),
    };
    spaces = sortSpaces(spaces.map((s) => (s.id === spaceId ? updated : s)));
    emit();

    enqueueForId(spaceId, async () => {
      try {
        await repo.save(COLLECTION, updated);
        if (rewardOp) await rewardOp.persisted;
      } catch (err) {
        console.error('[mindStore] error al otorgar XP de entrada, revirtiendo:', err);
        spaces = sortSpaces(spaces.map((s) => (s.id === spaceId ? current : s)));
        emit();
        applyRewardOptimistic({ xp: -delta.xp });
      }
    });
    return result;
  }

  const revXp = entry.rewardedXp > 0 ? entry.rewardedXp : base.xp;
  delta = { xp: -revXp };
  nextEntry = {
    ...entry,
    xpAwarded: false,
    done: false,
    rewardedXp: 0,
  };
  const rewardOp = applyRewardOptimistic(delta);
  result = { xp: -revXp, leveledUp: false, undone: true };

  const updated = {
    ...current,
    entries: current.entries.map((e) => (e.id === entryId ? nextEntry : e)),
    updatedAt: Date.now(),
  };
  spaces = sortSpaces(spaces.map((s) => (s.id === spaceId ? updated : s)));
  emit();

  enqueueForId(spaceId, async () => {
    try {
      await repo.save(COLLECTION, updated);
      if (rewardOp) await rewardOp.persisted;
    } catch (err) {
      console.error('[mindStore] error al revertir XP de entrada, revirtiendo:', err);
      spaces = sortSpaces(spaces.map((s) => (s.id === spaceId ? current : s)));
      emit();
      applyRewardOptimistic({ xp: -delta.xp });
    }
  });
  return result;
}

// Elimina una entrada sin descontar XP ya ganado (consistente con Vaciar).
export async function deleteMindEntry(spaceId, entryId) {
  return mutateSpace(
    spaceId,
    (cur) => {
      const nextEntries = cur.entries.filter((e) => e.id !== entryId);
      if (nextEntries.length === cur.entries.length) return null;
      return { ...cur, entries: nextEntries, updatedAt: Date.now() };
    },
    'error al eliminar entrada',
  );
}

// Formatea un espacio completo y todas sus entradas en Markdown estructurado listo para cualquier IA.
export function formatSpaceForAI(space, now = new Date()) {
  const title = space?.title || 'Sin título';
  const entries = [...(space?.entries ?? [])].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const lines = [
    `# ${title}`,
    `Exportado desde Lighter (Mind) el ${formatDmy(now)} a las ${formatTimeHm(now)} · ${entries.length} ${entries.length === 1 ? 'entrada' : 'entradas'}`,
    '',
  ];

  if (!entries.length) {
    lines.push('_Este espacio aún no tiene entradas._');
    return lines.join('\n');
  }

  let currentYmd = '';
  for (const entry of entries) {
    const dt = new Date(entry.createdAt);
    const ymd = toLocalYmd(dt);
    if (ymd !== currentYmd) {
      if (currentYmd) lines.push('');
      currentYmd = ymd;
      lines.push(`## ${formatLongDateUpper(ymd)}`);
    }
    const dueCopy = entry.dueDate
      ? ` (Para el ${formatDmy(entry.dueDate)})`
      : '';
    lines.push(`- [${formatTimeHm(dt)}] ${entry.text}${dueCopy}`);
  }

  return lines.join('\n');
}

// Formatea todas las entradas de un día local ("YYYY-MM-DD") de un espacio, con el mismo formato que el espacio completo.
export function formatDayForAI(space, ymd) {
  const title = space?.title || 'Sin título';
  const entries = (space?.entries ?? [])
    .filter((e) => toLocalYmd(new Date(e.createdAt)) === ymd)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

  const lines = [`# ${title}`, `## ${formatLongDateUpper(ymd)}`];
  if (!entries.length) {
    lines.push('_Sin entradas este día._');
    return lines.join('\n');
  }
  for (const entry of entries) {
    const dueCopy = entry.dueDate ? ` (Para el ${formatDmy(entry.dueDate)})` : '';
    lines.push(`- [${formatTimeHm(new Date(entry.createdAt))}] ${entry.text}${dueCopy}`);
  }
  return lines.join('\n');
}

// Formatea una entrada individual con su contexto ([Espacio · Fecha Hora]) lista para pegar en una IA.
export function formatEntryForAI(space, entry) {
  const title = space?.title || 'Mind';
  const dt = new Date(entry?.createdAt ?? Date.now());
  const dueCopy = entry?.dueDate ? ` (Para el ${formatDmy(entry.dueDate)})` : '';
  return `[${title} · ${formatDmy(dt)} ${formatTimeHm(dt)}] ${entry?.text ?? ''}${dueCopy}`;
}

// Copia texto al portapapeles con fallback seguro para navegadores/móviles sin Clipboard API.
export async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Cae al fallback con textarea temporal.
    }
  }
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    ta.remove();
  }
  return ok;
}
