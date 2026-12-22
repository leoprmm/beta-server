// Acceso compartido a los eventos de Risk (colección 'termometroEvents', se conserva por compatibilidad).
// Lo usan Home (indicadores y alta rápida por día) sin duplicar listeners: UN solo repo.subscribe en memoria.
import { repo } from '../data/repo.js';
import { toLocalYmd } from './dateUtils.js';
import { normalizeEvent } from './termometro/logic.js';

export const RISK_COLLECTION = 'termometroEvents';
export const QUICK_RISK_IMPORTANCE = 2;

let events = [];
let loaded = false;
let repoUnsub = null;
const listeners = new Set();

function emit() {
  const snapshot = events;
  listeners.forEach((fn) => fn(snapshot));
}

function start() {
  if (repoUnsub) return;
  repoUnsub = repo.subscribe(RISK_COLLECTION, (docs) => {
    events = (Array.isArray(docs) ? docs : []).map(normalizeEvent).filter(Boolean);
    loaded = true;
    emit();
  });
}

export function stopRiskStore() {
  repoUnsub?.();
  repoUnsub = null;
  events = [];
  loaded = false;
  emit();
}

export const isRiskLoaded = () => loaded;
export const getRiskEvents = () => events;

export function subscribeRisk(fn) {
  start();
  listeners.add(fn);
  fn(events);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) stopRiskStore();
  };
}

// Día local ("YYYY-MM-DD") de un evento.
export const riskEventYmd = (ev) => toLocalYmd(new Date(ev.targetAt));

// Fecha del día elegido a las 23:59 locales (el evento "vence" ese día).
export function endOfDayMs(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59).getTime();
}

// Crea un evento de Risk para un día con importancia 2. Resuelve cuando la escritura se confirma.
export async function createRiskEventForDay({ title, ymd, importance = QUICK_RISK_IMPORTANCE }) {
  const clean = String(title ?? '').trim();
  if (!clean) return null;
  const doc = {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `risk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    title: clean,
    targetAt: endOfDayMs(ymd),
    importance,
    progress: 0,
    createdAt: Date.now(),
    schemaVersion: 1,
  };
  await repo.save(RISK_COLLECTION, doc);
  return doc;
}
