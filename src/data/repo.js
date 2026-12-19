// Única puerta de acceso a datos. Hoy: localAdapter; luego: Firebase.
import { localAdapter } from './localAdapter.js';
import { getCurrentUser } from '../core/user.js';

const adapter = localAdapter;
const listeners = new Map(); // "uid/col" -> Set<fn>

const uidOf = () => getCurrentUser().uid;

async function notify(uid, col) {
  const set = listeners.get(`${uid}/${col}`);
  if (!set || !set.size) return;
  const docs = await adapter.list(uid, col);
  set.forEach((fn) => fn(docs));
}

export const repo = {
  async get(col, id) {
    return adapter.get(uidOf(), col, id);
  },

  async save(col, data) {
    const uid = uidOf();
    const doc = await adapter.save(uid, col, data);
    await notify(uid, col);
    return doc;
  },

  async list(col) {
    return adapter.list(uidOf(), col);
  },

  async remove(col, id) {
    const uid = uidOf();
    await adapter.remove(uid, col, id);
    await notify(uid, col);
  },

  // Devuelve una función para cancelar la suscripción.
  subscribe(col, fn) {
    const k = `${uidOf()}/${col}`;
    if (!listeners.has(k)) listeners.set(k, new Set());
    listeners.get(k).add(fn);
    this.list(col).then(fn);
    return () => listeners.get(k)?.delete(fn);
  },
};
