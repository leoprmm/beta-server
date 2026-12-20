// Helper puro de saludos y comentarios personalizados del monito.
// Usa solo la hora local, username del usuario y el array de todos en memoria (sin intervalos).
import { normalizeDueDate, todayYmd } from './dateUtils.js';

export function cleanPetName(displayName) {
  const name = String(displayName ?? '').trim();
  return name.length > 0 ? name : '';
}

function summarizeActive(todos = [], now = new Date()) {
  const todayStr = todayYmd(now);
  let today = 0;
  let overdue = 0;
  for (const t of todos) {
    if (!t || t.done) continue;
    const due = normalizeDueDate(t.dueDate);
    if (!due) continue;
    if (due < todayStr) overdue++;
    else if (due === todayStr) today++;
  }
  return { today, overdue };
}

export function getOverdueLine(displayName, overdue) {
  const name = cleanPetName(displayName);
  const unit = overdue === 1 ? 'atrasado' : 'atrasados';
  return name
    ? `Ojo, ${name}: traes ${overdue} ${unit}.`
    : `Ojo: traes ${overdue} ${unit}.`;
}

// Devuelve por separado el saludo por hora local y el comentario contextual compacto para el header.
export function getPetHeaderParts({
  username = '',
  displayName = '',
  todos = [],
  now = new Date(),
} = {}) {
  const name = cleanPetName(username || displayName);
  const { today, overdue } = summarizeActive(todos, now);
  const h = now.getHours();

  const periodGreeting =
    h >= 5 && h < 12
      ? 'Buenos días'
      : h >= 12 && h < 19
        ? 'Buenas tardes'
        : 'Buenas noches';

  const greeting = name ? `${periodGreeting}, ${name}` : periodGreeting;

  if (!name) {
    const comment =
      overdue > 0
        ? `Traes ${overdue} ${overdue === 1 ? 'atrasado' : 'atrasados'}. Toca al monito para configurar tu usuario.`
        : 'Toca al monito para configurar tu usuario.';
    return { greeting, comment };
  }

  let comment;
  if (today > 0 && overdue > 0) {
    comment = `Traes ${today} para hoy y ${overdue} ${overdue === 1 ? 'atrasado' : 'atrasados'}.`;
  } else if (overdue > 0) {
    comment = `Ojo: traes ${overdue} ${overdue === 1 ? 'atrasado' : 'atrasados'}.`;
  } else if (today > 0) {
    comment = `Traes ${today} ${today === 1 ? 'pendiente' : 'pendientes'} para hoy.`;
  } else if (h >= 19 || h < 5) {
    comment = 'Todo listo por hoy. A descansar.';
  } else if (h >= 5 && h < 12) {
    comment = '¿Qué hay que hacer hoy?';
  } else {
    comment = 'Todo al día por ahora.';
  }

  return { greeting, comment };
}

// Saludo combinado de una sola línea (usado en la cabecera de petMenu.js).
export function getPetGreeting({
  username = '',
  displayName = '',
  todos = [],
  now = new Date(),
  preferOverdue = false,
} = {}) {
  const name = cleanPetName(username || displayName);
  const { today, overdue } = summarizeActive(todos, now);

  if (!name) {
    if (preferOverdue && overdue > 0) return getOverdueLine('', overdue);
    return '¡Hola! Pícame para configurar tu usuario.';
  }

  if (preferOverdue && overdue > 0) {
    return getOverdueLine(name, overdue);
  }

  const h = now.getHours();

  // Mañana: 05:00 - 11:59
  if (h >= 5 && h < 12) {
    if (today > 0) return `Buenos días, ${name}. Traes ${today} para hoy.`;
    if (overdue > 0) return getOverdueLine(name, overdue);
    return `Buenos días, ${name}. ¿Qué hay que hacer hoy?`;
  }

  // Tarde: 12:00 - 18:59
  if (h >= 12 && h < 19) {
    if (today > 0) {
      return `Te quedan ${today} ${today === 1 ? 'pendiente' : 'pendientes'} hoy, ${name}.`;
    }
    if (overdue > 0) return getOverdueLine(name, overdue);
    return `¿Cómo va la tarde, ${name}?`;
  }

  // Noche: 19:00 - 04:59
  if (today === 0) {
    if (overdue > 0) return getOverdueLine(name, overdue);
    return `Todo listo por hoy, ${name}.`;
  }
  return `Buenas noches, ${name}. Te ${today === 1 ? 'queda' : 'quedan'} ${today} para hoy.`;
}
