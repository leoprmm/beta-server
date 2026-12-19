// Adaptador asíncrono sobre localStorage.
// Simula users/{uid}/{coleccion}/{id}. Solo repo.js debe importarlo.

export const SCHEMA_VERSION = 1;
const ROOT = 'beta';

const prefix = (uid, col) => `${ROOT}:users/${uid}/${col}/`;
const key = (uid, col, id) => prefix(uid, col) + id;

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

export const localAdapter = {
  async get(uid, col, id) {
    return read(key(uid, col, id));
  },

  async save(uid, col, data) {
    const id = data.id ?? newId();
    const doc = { ...data, id, schemaVersion: SCHEMA_VERSION };
    localStorage.setItem(key(uid, col, id), JSON.stringify(doc));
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
  },
};
