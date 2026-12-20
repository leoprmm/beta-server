// Helpers de autenticación y perfil con Firebase Auth + repo.js (users/{uid}).
// Ningún módulo de features importa esto directamente; lo consume el shell/arranque.
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../data/firebase.js';
import { repo } from '../data/repo.js';
import { getCurrentUser, setCurrentUser } from './user.js';

export const isAuthEnabled = isFirebaseConfigured && Boolean(auth);
export const MAX_DISPLAY_NAME = 24;
export const MIN_PASSWORD_LENGTH = 6;

const googleProvider = new GoogleAuthProvider();
const pendingDisplayNames = new Map();

export function fallbackNameFromEmail(email) {
  const prefix = String(email ?? '').trim().split('@')[0] ?? '';
  return prefix.trim().slice(0, MAX_DISPLAY_NAME);
}

export function validateDisplayName(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) return { ok: false, error: 'Escribe un nombre o apodo.' };
  if (clean.length > MAX_DISPLAY_NAME) {
    return { ok: false, error: `Máximo ${MAX_DISPLAY_NAME} caracteres.` };
  }
  return { ok: true, value: clean };
}

export function consumePendingDisplayName(email) {
  const key = String(email ?? '').trim().toLowerCase();
  if (!key || !pendingDisplayNames.has(key)) return null;
  const val = pendingDisplayNames.get(key);
  pendingDisplayNames.delete(key);
  return val;
}

export function hasPasswordProvider(fbUser = auth?.currentUser) {
  if (!isAuthEnabled || !fbUser?.email || !Array.isArray(fbUser.providerData)) return false;
  return fbUser.providerData.some((p) => p?.providerId === 'password');
}

export function subscribeAuth(callback) {
  if (!isAuthEnabled) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function loginWithEmail(email, password) {
  if (!isAuthEnabled) throw new Error('Firebase Auth no está configurado');
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmail(email, password, rawDisplayName = '') {
  if (!isAuthEnabled) throw new Error('Firebase Auth no está configurado');
  const cleanEmail = String(email ?? '').trim();
  const trimmedName = String(rawDisplayName ?? '').trim();
  if (trimmedName.length > MAX_DISPLAY_NAME) {
    throw new Error(`El nombre debe tener máximo ${MAX_DISPLAY_NAME} caracteres.`);
  }
  if (String(password ?? '').length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }

  const finalName = trimmedName || fallbackNameFromEmail(cleanEmail);
  const emailKey = cleanEmail.toLowerCase();
  if (finalName) pendingDisplayNames.set(emailKey, finalName);

  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (finalName) {
      await updateProfile(cred.user, { displayName: finalName }).catch((err) => {
        console.error('[auth] error al guardar displayName en Auth:', err);
      });
    }
    return cred;
  } catch (err) {
    pendingDisplayNames.delete(emailKey);
    throw err;
  }
}

export async function loginWithGoogle() {
  if (!isAuthEnabled) throw new Error('Firebase Auth no está configurado');
  return signInWithPopup(auth, googleProvider);
}

export async function logout() {
  if (!isAuthEnabled) return;
  await signOut(auth);
}

// Actualiza el nombre/apodo de forma optimista en memoria y persiste en Firebase Auth + users/{uid}.
export async function updateUserDisplayName(rawName) {
  const check = validateDisplayName(rawName);
  if (!check.ok) throw new Error(check.error);

  const nextName = check.value;
  const prevUser = getCurrentUser();
  const prevName = prevUser?.displayName ?? '';

  const nextUser = { ...prevUser, displayName: nextName };
  setCurrentUser(nextUser);
  window.dispatchEvent(new CustomEvent('lighter:user-updated', { detail: { displayName: nextName } }));

  try {
    const writes = [repo.saveProfile({ displayName: nextName })];
    if (isAuthEnabled && auth?.currentUser) {
      writes.push(updateProfile(auth.currentUser, { displayName: nextName }));
    }
    await Promise.all(writes);
    return nextName;
  } catch (err) {
    console.error('[auth] error al actualizar nombre, revirtiendo:', err);
    setCurrentUser({ ...getCurrentUser(), displayName: prevName });
    window.dispatchEvent(new CustomEvent('lighter:user-updated', { detail: { displayName: prevName } }));
    throw new Error('No se pudo guardar el nombre. Inténtalo de nuevo.');
  }
}

// Cambia la contraseña previa reautenticación con EmailAuthProvider (solo cuentas con proveedor 'password').
export async function changeUserPassword(currentPassword, newPassword) {
  const fbUser = auth?.currentUser;
  if (!hasPasswordProvider(fbUser)) {
    throw new Error('Tu cuenta no usa contraseña de correo.');
  }
  if (!currentPassword) {
    throw new Error('Ingresa tu contraseña actual.');
  }
  if (String(newPassword ?? '').length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (currentPassword === newPassword) {
    throw new Error('La nueva contraseña debe ser diferente a la actual.');
  }

  try {
    const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    await updatePassword(fbUser, newPassword);
    return true;
  } catch (err) {
    throw new Error(authErrorMessage(err, 'password'));
  }
}

export function authErrorMessage(err, context = 'login') {
  const code = err?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return context === 'password'
        ? 'La contraseña actual es incorrecta.'
        : 'Correo o contraseña incorrectos.';
    case 'auth/user-not-found':
      return 'No encontramos una cuenta con ese correo.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/email-already-in-use':
      return 'Ese correo ya está registrado.';
    case 'auth/weak-password':
      return `La contraseña es muy débil (mínimo ${MIN_PASSWORD_LENGTH} caracteres).`;
    case 'auth/requires-recent-login':
      return 'Vuelve a iniciar sesión para cambiar tu contraseña.';
    case 'auth/user-disabled':
      return 'Esta cuenta está deshabilitada.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera un momento e inténtalo de nuevo.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet. Revisa tu red e inténtalo de nuevo.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Se canceló el inicio de sesión con Google.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes e inténtalo de nuevo.';
    default:
      if (err?.message && !code) return err.message;
      return context === 'password'
        ? 'No se pudo actualizar la contraseña.'
        : context === 'register'
          ? 'No se pudo crear la cuenta. Inténtalo de nuevo.'
          : 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }
}
