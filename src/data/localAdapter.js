// Adaptador asíncrono sobre localStorage.
// Simula users/{uid}/{coleccion}/{id}, users/{uid} y usernames/{handleLower}. Solo repo.js debe importarlo.

export const SCHEMA_VERSION = 1;
const ROOT = 'beta';

const prefix = (uid, col) => `${ROOT}:users/${uid}/${col}/`;
const key = (uid, col, id) => prefix(uid, col) + id;
const profilePrefix = `${ROOT}:users/`;
const profileKey = (uid) => `${profilePrefix}${uid}`;
const usernameKey = (handleLower) => `${ROOT}:usernames/${handleLower}`;
const tellPrefix = `${ROOT}:tellLeo/`;
const tellKey = (id) => `${tellPrefix}${id}`;
const listeners = new Map(); // "uid/col" -> Set<fn>
const profileListeners = new Map(); // uid -> Set<fn>
const tellListeners = new Set();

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

function notifyProfile(uid, doc) {
  const set = profileListeners.get(uid);
  if (!set || !set.size) return;
  set.forEach((fn) => fn(doc, { fromCache: false }));
}

function listTellDocs() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(tellPrefix)) {
      const doc = read(k);
      if (doc) out.push(doc);
    }
  }
  return out.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

function notifyTell() {
  if (!tellListeners.size) return;
  const docs = listTellDocs();
  tellListeners.forEach((fn) => fn(docs));
}

function usernameTakenError() {
  const err = new Error('Ese usuario ya está en uso');
  err.code = 'username/taken';
  return err;
}

function buildCandidateHandle(base, attempt) {
  if (attempt === 0) return base;
  const suffix = attempt <= 20 ? String(attempt + 1) : Math.random().toString(36).slice(2, 6);
  const maxBase = Math.max(1, 20 - suffix.length);
  return `${base.slice(0, maxBase)}${suffix}`;
}

export const localAdapter = {
  async lookupUsername(handleLower) {
    return read(usernameKey(handleLower));
  },

  async claimInitialUsername(uid, { email = '', base, role = 'user' }) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = buildCandidateHandle(base, attempt);
      const lower = candidate.toLowerCase();
      const existing = read(usernameKey(lower));
      if (existing && existing.uid !== uid) continue;

      const now = Date.now();
      localStorage.setItem(
        usernameKey(lower),
        JSON.stringify({ email, uid, schemaVersion: SCHEMA_VERSION, updatedAt: now }),
      );
      return this.saveProfile(uid, {
        username: candidate,
        usernameLower: lower,
        displayName: candidate,
        email,
        role,
      });
    }
    throw new Error('No se pudo asignar un nombre de usuario disponible.');
  },

  async changeUsername(uid, { email = '', oldLower = '', newUsername, newLower }) {
    const existing = read(usernameKey(newLower));
    if (existing && existing.uid !== uid) {
      throw usernameTakenError();
    }

    const now = Date.now();
    localStorage.setItem(
      usernameKey(newLower),
      JSON.stringify({ email, uid, schemaVersion: SCHEMA_VERSION, updatedAt: now }),
    );
    if (oldLower && oldLower !== newLower) {
      const prev = read(usernameKey(oldLower));
      if (prev && prev.uid === uid) {
        localStorage.removeItem(usernameKey(oldLower));
      }
    }
    return this.saveProfile(uid, {
      username: newUsername,
      usernameLower: newLower,
      displayName: newUsername,
    });
  },

  async getProfile(uid) {
    return read(profileKey(uid));
  },

  async getProfileFromServer(uid) {
    const doc = read(profileKey(uid));
    return {
      exists: Boolean(doc),
      fromServer: true,
      data: doc,
    };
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
    notifyProfile(uid, doc);
    return doc;
  },

  subscribeProfile(uid, fn) {
    if (!profileListeners.has(uid)) profileListeners.set(uid, new Set());
    profileListeners.get(uid).add(fn);
    Promise.resolve().then(() => {
      if (profileListeners.get(uid)?.has(fn)) {
        fn(read(profileKey(uid)), { fromCache: false });
      }
    });
    return () => profileListeners.get(uid)?.delete(fn);
  },

  async applyProgressionDelta(uid, { xpDelta = 0, xpPerLevel = 100 }) {
    const prev = read(profileKey(uid)) ?? {};
    const curXp = Math.max(0, Number(prev?.xp) || 0);
    const nextXp = Math.max(0, curXp + xpDelta);
    const nextLevel = Math.floor(nextXp / xpPerLevel) + 1;
    await this.saveProfile(uid, { xp: nextXp, level: nextLevel });
    return { xp: nextXp, level: nextLevel };
  },

  // Mismo contrato que firebaseAdapter.updateProfileAtomic (localStorage es síncrono, sin carreras).
  async updateProfileAtomic(uid, updater) {
    const current = read(profileKey(uid));
    const patch = updater(current);
    if (!patch || !Object.keys(patch).length) return { patch: null, profile: current };
    const profile = await this.saveProfile(uid, patch);
    return { patch, profile };
  },

  async listAllUsers() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(profilePrefix)) {
        const rest = k.slice(profilePrefix.length);
        if (!rest.includes('/')) {
          const doc = read(k);
          if (doc) out.push({ ...doc, uid: doc.uid || rest });
        }
      }
    }
    return out;
  },

  async get(uid, col, id) {
    return read(key(uid, col, id));
  },

  async getFromServer(uid, col, id) {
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

  async removeMany(uid, col, ids) {
    const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
    if (!list.length) return;
    for (const id of list) {
      localStorage.removeItem(key(uid, col, id));
    }
    await notify(uid, col);
  },

  async resetUser(adminUid, targetUid) {
    for (const colName of ['todos', 'mindSpaces', 'termometroEvents', 'thermometer']) {
      const p = prefix(targetUid, colName);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(p)) localStorage.removeItem(k);
      }
    }
    const profile = read(key(targetUid, 'profile', 'main')) ?? read(profileKey(targetUid));
    const base = profile ?? {};
    await this.saveProfile(targetUid, {
      email: base.email ?? '',
      username: base.username ?? base.displayName ?? 'sin_usuario',
      usernameLower: base.usernameLower ?? String(base.username ?? base.displayName ?? 'sin_usuario').toLowerCase(),
      role: base.role ?? 'user',
      level: 1,
      xp: 0,
      streakCurrent: 0,
      streakBest: 0,
      lastActiveDate: null,
      unlockedModules: [],
      enabledModules: ['home', 'mind', 'todo'],
      equippedPet: 'default',
    });
  },

  async removeUser(adminUid, targetUid) {
    for (const colName of ['todos', 'mindSpaces', 'termometroEvents', 'thermometer', 'settings']) {
      const p = prefix(targetUid, colName);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(p)) localStorage.removeItem(k);
      }
    }
    localStorage.removeItem(profileKey(targetUid));
  },

  subscribe(uid, col, fn) {
    const k = `${uid}/${col}`;
    if (!listeners.has(k)) listeners.set(k, new Set());
    listeners.get(k).add(fn);
    this.list(uid, col).then(fn);
    return () => listeners.get(k)?.delete(fn);
  },

  // Metadatos locales por usuario (ej. cooldown de post-its en Home) en localStorage.
  async getLocalMeta(uid, metaName) {
    try {
      return read(`${ROOT}:users/${uid}/meta/${metaName}`);
    } catch {
      return null;
    }
  },

  async setLocalMeta(uid, metaName, value) {
    const payload = {
      ...value,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(`${ROOT}:users/${uid}/meta/${metaName}`, JSON.stringify(payload));
    } catch {
      // Ignora fallo de cuota/modo privado sin romper la UI.
    }
    return payload;
  },

  async createTellMessage(data) {
    const now = Date.now();
    const id = newId();
    const doc = {
      id,
      message: data.message,
      tag: data.tag,
      uid: data.uid,
      username: data.username,
      email: data.email,
      activeModule: data.activeModule,
      read: Boolean(data.read),
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : now,
      schemaVersion: SCHEMA_VERSION,
    };
    localStorage.setItem(tellKey(id), JSON.stringify(doc));
    notifyTell();
    return doc;
  },

  async updateTellMessage(id, patch) {
    const prev = read(tellKey(id));
    if (!prev) return null;
    const next = {
      ...prev,
      ...patch,
      id,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: Date.now(),
    };
    localStorage.setItem(tellKey(id), JSON.stringify(next));
    notifyTell();
    return next;
  },

  async removeTellMessage(id) {
    localStorage.removeItem(tellKey(id));
    notifyTell();
  },

  subscribeTellMessages(fn) {
    tellListeners.add(fn);
    Promise.resolve().then(() => {
      if (tellListeners.has(fn)) fn(listTellDocs());
    });
    return () => tellListeners.delete(fn);
  },
};
