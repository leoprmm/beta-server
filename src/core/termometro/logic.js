// Lógica pura del Termómetro (sin DOM ni repo): normalización, cuenta regresiva, orden y fechas.
// Fechas siempre en hora local (nunca toISOString); targetAt se guarda como epoch en milisegundos.

export const IMPORTANCE_MIN = 1;
export const IMPORTANCE_MAX = 5;
export const DEFAULT_IMPORTANCE = 3;

const HOUR_MS = 3600000;
const MIN_MS = 60000;
const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function clampImportance(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_IMPORTANCE;
  return Math.min(IMPORTANCE_MAX, Math.max(IMPORTANCE_MIN, n));
}

export function clampProgress(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

// Devuelve el evento limpio o null si el documento no sirve (sin id, sin título o sin fecha válida).
export function normalizeEvent(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const id = typeof doc.id === 'string' ? doc.id : '';
  const title = typeof doc.title === 'string' ? doc.title.trim() : '';
  const targetAt = typeof doc.targetAt === 'number' ? doc.targetAt : Number.NaN;
  if (!id || !title || !Number.isFinite(targetAt)) return null;
  return {
    id,
    title,
    targetAt,
    importance: clampImportance(doc.importance),
    progress: clampProgress(doc.progress),
    mindSpaceId: typeof doc.mindSpaceId === 'string' && doc.mindSpaceId ? doc.mindSpaceId : null,
    createdAt: typeof doc.createdAt === 'number' ? doc.createdAt : 0,
  };
}

// Cuenta regresiva en horas reales. >= 24 h: "72 h". < 24 h: "5h 12m" (o "45m" / "<1m").
// Vencido (diferencia <= 0): "0 h" con expired = true.
export function formatRemaining(targetAt, now = Date.now()) {
  const diff = targetAt - now;
  if (!(diff > 0)) return { text: '0 h', expired: true, ms: 0 };

  const hours = Math.floor(diff / HOUR_MS);
  if (hours >= 24) return { text: `${hours} h`, expired: false, ms: diff };

  const minutes = Math.floor((diff % HOUR_MS) / MIN_MS);
  let text;
  if (hours > 0) text = `${hours}h ${minutes}m`;
  else if (minutes > 0) text = `${minutes}m`;
  else text = '<1m';
  return { text, expired: false, ms: diff };
}

// Próximos primero (el más cercano arriba); los vencidos al final, el más reciente primero.
export function sortEvents(list, now = Date.now()) {
  const upcoming = list.filter((e) => e.targetAt > now).sort((a, b) => a.targetAt - b.targetAt);
  const expired = list.filter((e) => !(e.targetAt > now)).sort((a, b) => b.targetAt - a.targetAt);
  return [...upcoming, ...expired];
}

// epoch -> valor para <input type="datetime-local"> ("YYYY-MM-DDTHH:mm", hora local).
export function toLocalInputValue(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Valor de <input type="datetime-local"> -> epoch local, o null si no es una fecha real.
export function parseLocalInputValue(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const dt = new Date(y, mo - 1, d, h, mi);
  const valid =
    dt.getFullYear() === y &&
    dt.getMonth() === mo - 1 &&
    dt.getDate() === d &&
    dt.getHours() === h &&
    dt.getMinutes() === mi;
  return valid ? dt.getTime() : null;
}

// Fecha sugerida al crear: mañana a las 09:00 locales.
export function defaultTargetAt(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0).getTime();
}

// "lun 22 dic · 18:00"
export function formatTarget(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Nivel de importancia -> índice del token de color del medidor (5 = más crítico = --gauge-1).
export const gaugeIndexForImportance = (importance) => 6 - clampImportance(importance);

export function importanceColorToken(importance) {
  return `var(--importance-${clampImportance(importance)})`;
}

export function getDangerState(targetAt, now = Date.now()) {
  const target = new Date(targetAt);
  const current = new Date(now);
  if (Number.isNaN(target.getTime()) || Number.isNaN(current.getTime())) {
    return { tone: 'green', percent: 0.2, label: 'Sin fecha' };
  }

  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const today = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const days = Math.ceil((targetDay - today) / 86400000);

  if (days <= 2) {
    const percent = days <= 0 ? 1 : days === 1 ? 0.88 : 0.76;
    return { tone: 'red', percent, label: days <= 0 ? 'Ya vencido' : days === 1 ? 'Hoy / mañana' : 'Muy urgente' };
  }
  if (days <= 7) {
    const percent = 0.58 + ((7 - days) / 4) * 0.16;
    return { tone: 'yellow', percent: Math.min(0.74, percent), label: `${days} días` };
  }
  const percent = Math.max(0.18, Math.min(0.38, 38 / Math.max(days, 8) * 0.38));
  return { tone: 'green', percent, label: `${days} días` };
}
