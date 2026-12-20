// Adaptador asíncrono sobre localStorage.
// Simula users/{uid}/{coleccion}/{id}. Solo repo.js debe importarlo.

export const SCHEMA_VERSION = 1;
const ROOT = 'beta';

const prefix = (uid, col) => `${ROOT}:users/${uid}/${col}/`;
const key = (uid, col, id) => prefix(uid, col) + id;
const listeners = new Map(); // "uid/col" -> Set<fn>

function read(k) {
  const raw = localStorage.getItem(k);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function notify(uid, col) {
  const set = listeners.get(`${uid}/${col}`);
  if (!set || !set.size) return;
  const docs = await localAdapter.list(uid, col);
  set.forEach((fn) => fn(docs));
}

const profileKey = (uid) => `${ROOT}:users/${uid}`;

export const localAdapter = {
  async getProfile(uid) {
    return read(profileKey(uid));
  },

  async saveProfile(uid, data) {
    const now = Date.now();
    const prev = read(profileKey(uid)) ?? {};
    const doc = {
      ...prev,
      ...data,
      uid,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: now,
    };
    localStorage.setItem(profileKey(uid), JSON.stringify(doc));
    return doc;
  },

  async get(uid, col, id) {
    return read(key(uid, col, id));
  },

  async save(uid, col, data) {
    const now = Date.now();
    const id = data.id ?? newId();
    const prev = read(key(uid, col, id));
    const doc = {
      ...data,
      id,
      schemaVersion: SCHEMA_VERSION,
      createdAt: data.createdAt ?? prev?.createdAt ?? now,
      updatedAt: now,
    };
    localStorage.setItem(key(uid, col, id), JSON.stringify(doc));
    await notify(uid, col);
    return doc;
  },

  async list(uid, col) {
    const p = prefix(uid, col);
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(p)) {
        const doc = read(k);
        if (doc) out.push(doc);
      }
    }
    return out;
  },

  async remove(uid, col, id) {
    localStorage.removeItem(key(uid, col, id));
    await notify(uid, col);
  },

  subscribe(uid, col, fn) {
    const k = `${uid}/${col}`;
    if (!listeners.has(k)) listeners.set(k, new Set());
    listeners.get(k).add(fn);
    this.list(uid, col).then(fn);
    return () => listeners.get(k)?.delete(fn);
  },
};
