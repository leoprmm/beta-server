// Adaptador asíncrono sobre Firestore.
// Todas las lecturas/escrituras de datos van bajo users/{uid}/{coleccion}/{docId},
// el perfil bajo users/{uid} y el índice único de nombres bajo usernames/{handleLower}.
// Solo repo.js debe importarlo.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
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

function usernameRef(handleLower) {
  return doc(assertDb(), 'usernames', handleLower);
}

// Firestore rechaza campos con valor undefined.
function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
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

export const firebaseAdapter = {
  async lookupUsername(handleLower) {
    const snap = await getDoc(usernameRef(handleLower));
    return snap.exists() ? { ...snap.data(), handle: snap.id } : null;
  },

  async claimInitialUsername(uid, { email = '', base, role = 'user' }) {
    const database = assertDb();
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = buildCandidateHandle(base, attempt);
      const lower = candidate.toLowerCase();
      try {
        return await runTransaction(database, async (tx) => {
          const handleRef = usernameRef(lower);
          const snap = await tx.get(handleRef);
          if (snap.exists() && snap.data()?.uid !== uid) {
            throw usernameTakenError();
          }
          const now = Date.now();
          tx.set(
            handleRef,
            stripUndefined({
              email,
              uid,
              schemaVersion: SCHEMA_VERSION,
              updatedAt: now,
            }),
            { merge: true },
          );
          const profile = stripUndefined({
            username: candidate,
            usernameLower: lower,
            displayName: candidate,
            email,
            role,
            schemaVersion: SCHEMA_VERSION,
            updatedAt: now,
          });
          tx.set(userRef(uid), profile, { merge: true });
          return profile;
        });
      } catch (err) {
        if (err?.code === 'username/taken') continue;
        throw err;
      }
    }
    throw new Error('No se pudo asignar un nombre de usuario disponible.');
  },

  async changeUsername(uid, { email = '', oldLower = '', newUsername, newLower }) {
    const database = assertDb();
    return runTransaction(database, async (tx) => {
      const nextRef = usernameRef(newLower);
      const prevRef = oldLower && oldLower !== newLower ? usernameRef(oldLower) : null;

      // En transacciones Firestore todas las lecturas deben ir antes de cualquier escritura.
      const nextSnap = await tx.get(nextRef);
      const prevSnap = prevRef ? await tx.get(prevRef) : null;

      if (nextSnap.exists() && nextSnap.data()?.uid !== uid) {
        throw usernameTakenError();
      }

      const now = Date.now();
      tx.set(
        nextRef,
        stripUndefined({
          email,
          uid,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: now,
        }),
        { merge: true },
      );

      if (prevRef && prevSnap?.exists() && prevSnap.data()?.uid === uid) {
        tx.delete(prevRef);
      }

      const profile = stripUndefined({
        username: newUsername,
        usernameLower: newLower,
        displayName: newUsername,
        schemaVersion: SCHEMA_VERSION,
        updatedAt: now,
      });
      tx.set(userRef(uid), profile, { merge: true });
      return profile;
    });
  },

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
