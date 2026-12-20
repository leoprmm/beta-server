// Utilidades de fechas exclusivamente en hora local (nunca toISOString).
const pad = (n) => String(n).padStart(2, '0');

export const DAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const DAYS_LONG = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export function toLocalYmd(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayYmd(now = new Date()) {
  return toLocalYmd(now);
}

// Formatea un timestamp (ms) como "YYYY-MM-DD HH:mm" en hora local (nunca toISOString).
export function formatLocalDateTime(epochMs) {
  if (typeof epochMs !== 'number' || !Number.isFinite(epochMs)) return '';
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return '';
  return `${toLocalYmd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseLocalYmd(value) {
  if (typeof value !== 'string' || !YMD_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function normalizeDueDate(value) {
  return parseLocalYmd(value) ? value : null;
}

export function addDaysYmd(ymdStr, days) {
  const dt = parseLocalYmd(ymdStr);
  if (!dt) return null;
  dt.setDate(dt.getDate() + days);
  return toLocalYmd(dt);
}

// Devuelve los 7 días (Lun..Dom) de la semana actual en hora local.
export function getCurrentWeekDays(now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStr = toLocalYmd(base);
  const offsetToMonday = (base.getDay() + 6) % 7;
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offsetToMonday);

  return DAYS_SHORT.map((shortLabel, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const ymd = toLocalYmd(dt);
    return {
      date: dt,
      ymd,
      shortLabel,
      longLabel: DAYS_LONG[i],
      dayNum: dt.getDate(),
      isToday: ymd === todayStr,
    };
  });
}

// Domingo de la semana actual en hora local ("YYYY-MM-DD").
export function endOfCurrentWeekYmd(now = new Date()) {
  return getCurrentWeekDays(now)[6].ymd;
}

// Lunes de la próxima semana en hora local ("YYYY-MM-DD").
export function nextWeekMondayYmd(now = new Date()) {
  return addDaysYmd(endOfCurrentWeekYmd(now), 1);
}

// Etiqueta compacta para tarjetas ("Hoy", "Mañana", "Ayer", o "22 dic").
export function formatDateShort(ymdStr, now = new Date()) {
  const dt = parseLocalYmd(ymdStr);
  if (!dt) return '';
  const today = todayYmd(now);
  if (ymdStr === today) return 'Hoy';
  if (ymdStr === addDaysYmd(today, 1)) return 'Mañana';
  if (ymdStr === addDaysYmd(today, -1)) return 'Ayer';
  const sameYear = dt.getFullYear() === now.getFullYear();
  return sameYear
    ? `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]}`
    : `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

// Título legible para el pop-up de un día ("Lunes 22 de diciembre").
export function formatDayHeading(ymdStr) {
  const dt = parseLocalYmd(ymdStr);
  if (!dt) return ymdStr;
  const dayIdx = (dt.getDay() + 6) % 7;
  return `${DAYS_LONG[dayIdx]} ${dt.getDate()} de ${MONTHS_LONG[dt.getMonth()]}`;
}
