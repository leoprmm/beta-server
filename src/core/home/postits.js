// Lógica de selección y cooldown para post-its de notas aleatorias en Home.
// Toda persistencia local pasa por repo.getLocalMeta / repo.setLocalMeta (sin tocar localStorage directo).

export const POSTIT_META_KEY = 'homePostits';
export const POSTIT_COOLDOWN_MS = 5 * 60 * 60 * 1000; // 5 horas entre apariciones/sesiones
export const MAX_POSTITS = 1;

// Identificador único en memoria para la sesión actual de la app (evita rotar al cambiar de pestaña).
const APP_SESSION_ID =
  globalThis.crypto?.randomUUID?.() ??
  `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export function getAppSessionId() {
  return APP_SESSION_ID;
}

export function getEligibleNotes(todos) {
  if (!Array.isArray(todos)) return [];
  return todos.filter((t) =>
    t &&
    !t.done &&
    !t.dueDate &&
    !t.savedToMind &&
    !t.savedToMindSpaceId,
  );
}

// Selección aleatoria sin sesgo (Fisher-Yates), evitando repetir el lote previo si hay alternativas.
export function pickRandomNotes(eligible, count = MAX_POSTITS, avoidIds = [], rng = Math.random) {
  if (!Array.isArray(eligible) || !eligible.length || count <= 0) return [];
  const avoid = new Set(avoidIds);
  const fresh = eligible.filter((n) => !avoid.has(n.id));
  const fallback = eligible.filter((n) => avoid.has(n.id));

  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const pool = [...shuffle(fresh), ...shuffle(fallback)];
  return pool.slice(0, Math.min(count, pool.length));
}

// Evalúa qué notas deben mostrarse en Home según el cooldown y la sesión actual.
// Devuelve { visibleIds, state, shouldPersist }.
export function resolvePostitSession({
  todos,
  savedState,
  now = Date.now(),
  sessionId = APP_SESSION_ID,
  cooldownMs = POSTIT_COOLDOWN_MS,
  maxCount = MAX_POSTITS,
  rng = Math.random,
}) {
  const eligible = getEligibleNotes(todos);
  if (!eligible.length) {
    return {
      visibleIds: [],
      state: savedState ?? null,
      shouldPersist: false,
    };
  }

  const eligibleSet = new Set(eligible.map((n) => n.id));
  const saved = savedState && typeof savedState === 'object' ? savedState : null;
  const shownAt = typeof saved?.shownAt === 'number' && Number.isFinite(saved.shownAt) ? saved.shownAt : 0;
  const sameSession = Boolean(saved && saved.sessionId === sessionId);
  const withinCooldown = shownAt > 0 && now - shownAt < cooldownMs;

  // Misma sesión activa: conserva el lote congelado sin rotar al cambiar de pestaña.
  if (sameSession) {
    if (saved.finished) {
      return { visibleIds: [], state: saved, shouldPersist: false };
    }
    const dismissed = new Set(Array.isArray(saved.dismissedIds) ? saved.dismissedIds : []);
    const remaining = (Array.isArray(saved.noteIds) ? saved.noteIds : []).filter(
      (id) => eligibleSet.has(id) && !dismissed.has(id),
    );
    if (!remaining.length) {
      const next = pickRandomNotes(eligible, maxCount, [
        ...dismissed,
        ...(Array.isArray(saved.noteIds) ? saved.noteIds : []),
      ], rng);
      if (!next.length) {
        return {
          visibleIds: [],
          state: { ...saved, finished: true },
          shouldPersist: true,
        };
      }
      const nextState = {
        ...saved,
        shownAt: now,
        noteIds: next.map((note) => note.id),
        dismissedIds: [],
        finished: false,
      };
      return { visibleIds: nextState.noteIds, state: nextState, shouldPersist: true };
    }
    return { visibleIds: remaining, state: saved, shouldPersist: false };
  }

  // Nueva sesión dentro del cooldown: respetar descanso y no mostrar post-its.
  if (withinCooldown) {
    return { visibleIds: [], state: saved, shouldPersist: false };
  }

  // Cooldown cumplido (o primera vez): elegir un nuevo lote aleatorio y registrar timestamp.
  const prevIds = Array.isArray(saved?.noteIds) ? saved.noteIds : [];
  const picked = pickRandomNotes(eligible, maxCount, prevIds, rng).map((n) => n.id);
  const nextState = {
    shownAt: now,
    sessionId,
    noteIds: picked,
    dismissedIds: [],
    finished: false,
  };
  return {
    visibleIds: picked,
    state: nextState,
    shouldPersist: true,
  };
}

// Marca notas tachadas como descartadas en el lote actual al salir de Home.
export function markPostitsDismissed(savedState, struckIds) {
  if (!savedState || !Array.isArray(struckIds) || !struckIds.length) return savedState;
  const prevDismissed = Array.isArray(savedState.dismissedIds) ? savedState.dismissedIds : [];
  const nextDismissed = [...new Set([...prevDismissed, ...struckIds])];
  const noteIds = Array.isArray(savedState.noteIds) ? savedState.noteIds : [];
  const remaining = noteIds.filter((id) => !nextDismissed.includes(id));
  return {
    ...savedState,
    dismissedIds: nextDismissed,
    finished: remaining.length === 0,
  };
}
