// Única puerta de acceso a datos.
// Usa firebaseAdapter cuando hay sesión activa en Firebase; localAdapter como fallback.
import { isFirebaseConfigured, db } from './firebase.js';
import { firebaseAdapter } from './firebaseAdapter.js';
import { localAdapter } from './localAdapter.js';
import { getCurrentUser } from '../core/user.js';

export const DEFAULT_ENABLED_MODULES = ['home', 'mind', 'todo'];
export const DEFAULT_THEME_VALUE = 'dark';

let activeAdapter = localAdapter;
let activeUid = null;

const uidOf = () => activeUid ?? getCurrentUser().uid;

// Cambia el adaptador y el uid según la sesión activa.
// Si uid es válido y Firebase está configurado, usa Firestore; si no, cae a localAdapter.
export function setRepoSession({ uid = null, useFirebase = isFirebaseConfigured } = {}) {
  activeUid = uid;
  const canUseFirebase = Boolean(useFirebase && isFirebaseConfigured && db && uid);
  activeAdapter = canUseFirebase ? firebaseAdapter : localAdapter;
  return activeAdapter === firebaseAdapter ? 'firebase' : 'local';
}

export const getRepoMode = () => (activeAdapter === firebaseAdapter ? 'firebase' : 'local');

// Inicializa documentos base de un usuario nuevo SOLO si no existen en el servidor/caché.
// Nunca sobrescribe módulos o tema existentes tras un deploy o caché vacía.
export async function ensureUserDefaults() {
  const [modulesDoc, themeDoc] = await Promise.all([
    repo.getFromServer('settings', 'modules').catch(() => null),
    repo.getFromServer('settings', 'theme').catch(() => null),
  ]);

  const writes = [];
  if (!modulesDoc) {
    writes.push(
      repo.save('settings', {
        id: 'modules',
        enabled: [...DEFAULT_ENABLED_MODULES],
        unlocked: [],
      }),
    );
  }
  if (!themeDoc) {
    writes.push(repo.save('settings', { id: 'theme', value: DEFAULT_THEME_VALUE }));
  }
  if (writes.length) await Promise.all(writes);
}

export const repo = {
  // Permite resolver usernames/{handle} incluso antes de iniciar sesión cuando Firebase está activo.
  async lookupUsername(handleLower) {
    const adapter = isFirebaseConfigured && db ? firebaseAdapter : localAdapter;
    return adapter.lookupUsername(handleLower);
  },

  async claimInitialUsername(payload) {
    return activeAdapter.claimInitialUsername(uidOf(), payload);
  },

  async changeUsername(payload) {
    return activeAdapter.changeUsername(uidOf(), payload);
  },

  async getProfile() {
    return activeAdapter.getProfile(uidOf());
  },

  async getProfileFromServer() {
    return activeAdapter.getProfileFromServer(uidOf());
  },

  async saveProfile(data) {
    return activeAdapter.saveProfile(uidOf(), data);
  },

  subscribeProfile(fn) {
    return activeAdapter.subscribeProfile(uidOf(), fn);
  },

  async applyProgressionDelta(delta) {
    return activeAdapter.applyProgressionDelta(uidOf(), delta);
  },

  // Actualiza el perfil de forma atómica: updater(perfilActual) => patch | null (debe ser puro).
  async updateProfileAtomic(updater) {
    return activeAdapter.updateProfileAtomic(uidOf(), updater);
  },

  async listAllUsers() {
    return activeAdapter.listAllUsers();
  },

  async get(col, id) {
    return activeAdapter.get(uidOf(), col, id);
  },

  async getFromServer(col, id) {
    return activeAdapter.getFromServer(uidOf(), col, id);
  },

  async save(col, data) {
    return activeAdapter.save(uidOf(), col, data);
  },

  async list(col) {
    return activeAdapter.list(uidOf(), col);
  },

  async remove(col, id) {
    return activeAdapter.remove(uidOf(), col, id);
  },

  async removeMany(col, ids) {
    return activeAdapter.removeMany(uidOf(), col, ids);
  },

  async resetUser(targetUid) {
    if (typeof activeAdapter.resetUser !== 'function') {
      throw new Error('Reset de usuario no disponible');
    }
    return activeAdapter.resetUser(uidOf(), targetUid);
  },

  async removeUser(targetUid) {
    if (typeof activeAdapter.removeUser !== 'function') {
      throw new Error('Eliminación de usuario no disponible');
    }
    return activeAdapter.removeUser(uidOf(), targetUid);
  },

  // Devuelve una función para cancelar la suscripción (limpia onSnapshot o listener local).
  subscribe(col, fn) {
    return activeAdapter.subscribe(uidOf(), col, fn);
  },

  // Buzón "Tell Leo" (colección tellLeo).
  async createTellMessage(data) {
    return activeAdapter.createTellMessage(data);
  },

  async updateTellMessage(id, patch) {
    return activeAdapter.updateTellMessage(id, patch);
  },

  async removeTellMessage(id) {
    return activeAdapter.removeTellMessage(id);
  },

  subscribeTellMessages(fn, onError) {
    return activeAdapter.subscribeTellMessages(fn, onError);
  },

  // Metadatos ligeros en localStorage aislados por usuario (ej. cooldown de post-its en Home).
  async getLocalMeta(metaName) {
    return localAdapter.getLocalMeta(uidOf(), metaName);
  },

  async setLocalMeta(metaName, value) {
    return localAdapter.setLocalMeta(uidOf(), metaName, value);
  },
};
