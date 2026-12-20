// Registro desacoplado de acciones del monito/mascota (sin dependencias de DOM ni estilos).
// Listo para invocarse desde botones UI y, en Fase 2, desde un Worker con function calling:
// - El Worker lee getAvailablePetActions() para construir las declaraciones de herramientas
//   ({ name: id, description, parameters: inputSchema }).
// - Cada tool call recibido del modelo se despacha con runPetAction(id, { getTodos, repo }, args).
import { normalizeDueDate, todayYmd } from './dateUtils.js';

export const ENABLE_PET_AI = false;

function normalizeItem(raw) {
  return {
    title: typeof raw?.title === 'string' ? raw.title : '',
    dueDate: normalizeDueDate(raw?.dueDate),
    done: Boolean(raw?.done),
    createdAt: typeof raw?.createdAt === 'number' ? raw.createdAt : null,
  };
}

async function resolveTodos(context = {}) {
  const { getTodos, isLoaded, repo } = context;
  if (typeof getTodos === 'function') {
    const cached = getTodos();
    const cacheReady = typeof isLoaded === 'function' ? isLoaded() : true;
    if (Array.isArray(cached) && (cached.length > 0 || cacheReady || !repo?.list)) {
      return cached.map(normalizeItem);
    }
  }
  if (typeof repo?.list === 'function') {
    const docs = await repo.list('todos');
    return Array.isArray(docs) ? docs.map(normalizeItem) : [];
  }
  return [];
}

function formatSummaryMessage({ overdue, today, upcoming, unscheduled, completed, total }) {
  if (total === 0) return 'No tienes pendientes registrados todavía.';
  const active = overdue + today + upcoming + unscheduled;
  if (active === 0) {
    return `Todo al día: ${completed} ${completed === 1 ? 'completado' : 'completados'}.`;
  }
  const parts = [];
  if (overdue > 0) parts.push(`${overdue} ${overdue === 1 ? 'vencido' : 'vencidos'}`);
  if (today > 0) parts.push(`${today} para hoy`);
  if (upcoming > 0) parts.push(`${upcoming} ${upcoming === 1 ? 'próximo' : 'próximos'}`);
  if (unscheduled > 0) parts.push(`${unscheduled} sin fecha`);
  return `Pendientes activos: ${parts.join(', ')}.`;
}

export const PET_ACTIONS = [
  {
    id: 'quick_summary',
    label: 'Resumen rápido',
    description:
      'Calcula en memoria el conteo de pendientes del usuario: vencidos, hoy, próximos, sin fecha, completados y total.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    available: true,
    async execute(context = {}) {
      const todos = await resolveTodos(context);
      const today = todayYmd();
      let overdue = 0;
      let todayCount = 0;
      let upcoming = 0;
      let unscheduled = 0;
      let completed = 0;

      for (const t of todos) {
        if (t.done) {
          completed++;
        } else if (t.dueDate === null) {
          unscheduled++;
        } else if (t.dueDate < today) {
          overdue++;
        } else if (t.dueDate === today) {
          todayCount++;
        } else {
          upcoming++;
        }
      }

      const user = typeof context.getUser === 'function' ? context.getUser() : null;
      const streakCurrent = Math.max(0, Math.floor(Number(user?.streakCurrent) || 0));
      const streakBest = Math.max(streakCurrent, Math.floor(Number(user?.streakBest) || 0));

      const data = {
        overdue,
        today: todayCount,
        upcoming,
        unscheduled,
        completed,
        total: todos.length,
        streakCurrent,
        streakBest,
      };
      return {
        ok: true,
        type: 'summary',
        data,
        message: formatSummaryMessage(data),
      };
    },
  },
  // Fase 2 (sin IA activa): cuando ENABLE_PET_AI sea true, este slot conectará el Worker
  // con function calling reutilizando PET_ACTIONS y despachando tool calls vía runPetAction().
  {
    id: 'ai_assistant',
    label: 'Asistente IA',
    description: 'Interactúa con el monito mediante lenguaje natural y function calling sobre PET_ACTIONS.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Instrucción en lenguaje natural para el asistente del monito.',
        },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    available: ENABLE_PET_AI,
    async execute() {
      return {
        ok: false,
        type: 'info',
        message: 'Asistente · Próximamente',
        data: null,
      };
    },
  },
];

export function getAvailablePetActions() {
  return PET_ACTIONS.filter((action) => Boolean(action.available));
}

export function getPetActions() {
  return [...PET_ACTIONS];
}

export function registerPetAction(action) {
  if (!action || typeof action.id !== 'string' || !action.id.trim()) {
    throw new Error('La acción debe incluir un id válido.');
  }
  if (typeof action.execute !== 'function') {
    throw new Error(`La acción "${action.id}" debe incluir una función execute(context, args).`);
  }
  if (PET_ACTIONS.some((a) => a.id === action.id)) {
    throw new Error(`Acción de monito duplicada: ${action.id}`);
  }
  const normalized = {
    id: action.id.trim(),
    label: String(action.label ?? action.id),
    description: String(action.description ?? ''),
    inputSchema: action.inputSchema ?? {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    available: action.available ?? true,
    execute: action.execute,
  };
  PET_ACTIONS.push(normalized);
  return normalized;
}

export async function runPetAction(id, context = {}, args = {}) {
  const action = PET_ACTIONS.find((a) => a.id === id);
  if (!action) {
    return {
      ok: false,
      type: 'error',
      message: `Acción desconocida: ${id}`,
      data: null,
    };
  }
  if (!action.available) {
    return {
      ok: false,
      type: 'error',
      message: `${action.label} no está disponible todavía.`,
      data: null,
    };
  }
  try {
    return await action.execute(context, args);
  } catch (err) {
    return {
      ok: false,
      type: 'error',
      message: err?.message || 'No se pudo completar la acción.',
      data: null,
    };
  }
}
