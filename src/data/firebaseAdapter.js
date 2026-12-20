// Adaptador asíncrono sobre Firestore.
// Todas las lecturas/escrituras van bajo users/{uid}/{coleccion}/{docId}.
// Solo repo.js debe importarlo.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase.js';

export const SCHEMA_VERSION = 1;

function assertDb() {
  if (!db) throw new Error('Firestore no está inicializado');
  return db;
}

function colRef(uid, col) {
  return collection(assertDb(), 'users', uid, col);
}

function docRef(uid, col, id) {
  return doc(assertDb(), 'users', uid, col, id);
}

function userRef(uid) {
  return doc(assertDb(), 'users', uid);
}

// Firestore rechaza campos con valor undefined.
function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

export const firebaseAdapter = {
  async getProfile(uid) {
    const snap = await getDoc(userRef(uid));
    return snap.exists() ? { ...snap.data(), uid: snap.id } : null;
  },

  async saveProfile(uid, data) {
    const now = Date.now();
    const payload = stripUndefined({
      ...data,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: now,
    });
    await setDoc(userRef(uid), payload, { merge: true });
    return payload;
  },

  async get(uid, col, id) {
    const snap = await getDoc(docRef(uid, col, id));
    return snap.exists() ? { ...snap.data(), id: snap.id } : null;
  },

  async save(uid, col, data) {
    const now = Date.now();
    const ref = data.id ? docRef(uid, col, data.id) : doc(colRef(uid, col));
    const id = ref.id;
    const payload = stripUndefined({
      ...data,
      id,
      schemaVersion: SCHEMA_VERSION,
      createdAt: data.createdAt ?? now,
      updatedAt: now,
    });
    await setDoc(ref, payload, { merge: true });
    return payload;
  },

  async list(uid, col) {
    const snap = await getDocs(colRef(uid, col));
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  },

  async remove(uid, col, id) {
    await deleteDoc(docRef(uid, col, id));
  },

  // Devuelve la función unsubscribe de onSnapshot para limpiar en unmount().
  subscribe(uid, col, fn) {
    return onSnapshot(
      colRef(uid, col),
      (snap) => {
        fn(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      },
      (err) => {
        console.error(`[firebaseAdapter] error en subscribe(${col}):`, err);
      },
    );
  },
};
