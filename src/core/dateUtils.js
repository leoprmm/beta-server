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

// Ventana móvil de 7 días empezando en Hoy (hoy .. hoy + 6) en hora local, sin días pasados.
export function getRollingWeekDays(now = new Date(), count = 7) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const dayIdx = (dt.getDay() + 6) % 7;
    out.push({
      date: dt,
      ymd: toLocalYmd(dt),
      shortLabel: DAYS_SHORT[dayIdx],
      longLabel: DAYS_LONG[dayIdx],
      dayNum: dt.getDate(),
      isToday: i === 0,
    });
  }
  return out;
}

// Último día de la ventana móvil de 7 días (hoy + 6) en hora local ("YYYY-MM-DD").
export function rollingWindowEndYmd(now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6);
  return toLocalYmd(base);
}

// Primer día estrictamente posterior a la ventana de 7 días (hoy + 7) en hora local.
export function afterRollingWindowYmd(now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  return toLocalYmd(base);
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

// Fecha local compacta "DD/MM/YYYY" (nunca toISOString).
export function formatDmy(tsOrDate) {
  const dt = tsOrDate instanceof Date ? tsOrDate : new Date(tsOrDate);
  if (Number.isNaN(dt.getTime())) return '';
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

// Hora local "HH:MM".
export function formatTimeHm(tsOrDate) {
  const dt = tsOrDate instanceof Date ? tsOrDate : new Date(tsOrDate);
  if (Number.isNaN(dt.getTime())) return '';
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

// Encabezado en mayúsculas tipo "SÁBADO 19 DE DICIEMBRE DE 2026" en hora local.
export function formatLongDateUpper(ymdStr) {
  const dt = parseLocalYmd(ymdStr);
  if (!dt) return String(ymdStr ?? '').toUpperCase();
  const dayIdx = (dt.getDay() + 6) % 7;
  return `${DAYS_LONG[dayIdx]} ${dt.getDate()} de ${MONTHS_LONG[dt.getMonth()]} de ${dt.getFullYear()}`.toUpperCase();
}

// Última conexión legible en hora local ("Hoy · 20:30", "Ayer · 14:15", "19 dic · 09:10").
export function formatLastSeen(ts, now = new Date()) {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return 'Sin registro';
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return 'Sin registro';
  const ymd = toLocalYmd(dt);
  const time = formatTimeHm(dt);
  const today = todayYmd(now);
  if (ymd === today) return `Hoy · ${time}`;
  if (ymd === addDaysYmd(today, -1)) return `Ayer · ${time}`;
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} · ${time}`;
}
