// Helpers de autenticación con Firebase Auth.
// Ningún módulo de features importa esto directamente; lo consume el shell/arranque.
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../data/firebase.js';

export const isAuthEnabled = isFirebaseConfigured && Boolean(auth);

const googleProvider = new GoogleAuthProvider();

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

export async function loginWithGoogle() {
  if (!isAuthEnabled) throw new Error('Firebase Auth no está configurado');
  return signInWithPopup(auth, googleProvider);
}

export async function logout() {
  if (!isAuthEnabled) return;
  await signOut(auth);
}

export function authErrorMessage(err) {
  const code = err?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Correo o contraseña incorrectos.';
    case 'auth/user-not-found':
      return 'No encontramos una cuenta con ese correo.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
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
      return 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }
}
