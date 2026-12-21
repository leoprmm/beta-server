// Helpers de autenticación privada (Correo o Usuario + Contraseña), rol admin y perfil.
// Ningún módulo de features importa esto directamente; lo consume el shell/arranque.
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../data/firebase.js';
import { repo } from '../data/repo.js';
import { getCurrentUser, setCurrentUser } from './user.js';
import { DEFAULT_PET_ID } from './petCatalog.js';
import { buildStreakPatch } from './streaks.js';

export const isAuthEnabled = isFirebaseConfigured && Boolean(auth);
export const ADMIN_EMAILS = ['leoprzdelacrz@gmail.com'];
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 20;
export const MIN_PASSWORD_LENGTH = 6;

const USERNAME_RE = /^[a-zA-Z0-9._]{3,20}$/;

export function isAdminEmail(email) {
  return ADMIN_EMAILS.includes(String(email ?? '').trim().toLowerCase());
}

export function resolveRole(email) {
  return isAdminEmail(email) ? 'admin' : 'user';
}

export function normalizeHandleInput(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function validateUsername(raw) {
  const clean = String(raw ?? '').trim();
  if (clean.length < MIN_USERNAME_LENGTH) {
    return { ok: false, error: `Mínimo ${MIN_USERNAME_LENGTH} caracteres.` };
  }
  if (clean.length > MAX_USERNAME_LENGTH) {
    return { ok: false, error: `Máximo ${MAX_USERNAME_LENGTH} caracteres.` };
  }
  if (!USERNAME_RE.test(clean)) {
    return { ok: false, error: 'Solo letras, números, "." y "_" (sin espacios).' };
  }
  return { ok: true, value: clean, lower: clean.toLowerCase() };
}

export function sanitizeUsernameBase(emailOrFallback) {
  const raw = String(emailOrFallback ?? '').trim();
  const prefix = raw.includes('@') ? raw.split('@')[0] : raw;
  let cleaned = prefix.replace(/[^a-zA-Z0-9._]/g, '').slice(0, MAX_USERNAME_LENGTH);
  if (cleaned.length < MIN_USERNAME_LENGTH) {
    cleaned = `${cleaned || 'user'}000`.slice(0, Math.max(MIN_USERNAME_LENGTH, cleaned.length));
  }
  return cleaned;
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

function invalidCredentialsError() {
  const err = new Error('Usuario, correo o contraseña incorrectos.');
  err.code = 'auth/invalid-credential';
  return err;
}

// Inicia sesión con correo electrónico o con nombre de usuario único (resolviendo usernames/{handle}).
export async function loginWithIdentifier(identifier, password) {
  if (!isAuthEnabled) throw new Error('Firebase Auth no está configurado');
  const raw = String(identifier ?? '').trim();
  if (!raw || !password) throw invalidCredentialsError();

  // Si contiene '@' después del primer carácter es correo; si no (o empieza con '@') es usuario.
  const isEmail = raw.indexOf('@') > 0;
  let email = raw;

  if (!isEmail) {
    const handle = normalizeHandleInput(raw);
    if (!USERNAME_RE.test(handle)) throw invalidCredentialsError();
    const record = await repo.lookupUsername(handle);
    if (!record?.email) throw invalidCredentialsError();
    email = record.email;
  }

  return signInWithEmailAndPassword(auth, email, password);
}

export async function logout() {
  if (!isAuthEnabled) return;
  await signOut(auth);
}

// Hidrata users/{uid} desde Firestore (priorizando servidor), sincroniza username/rol/rachas
// con merge parcial y JAMÁS pisa level, xp, coins ni unlockedModules.
export async function ensureUserProfile({ email = '', displayName = '' } = {}) {
  const role = resolveRole(email);
  const isAdmin = role === 'admin';
  const hydrated = await repo.getProfileFromServer().catch(() => ({
    exists: false,
    fromServer: false,
    data: null,
  }));
  const existing = hydrated?.data ?? null;
  const isHydrated = Boolean(hydrated?.fromServer || existing);
  const allowedPacks = Array.isArray(existing?.allowedPacks) ? existing.allowedPacks : [];
  const equippedPet =
    typeof existing?.equippedPet === 'string' && existing.equippedPet.trim()
      ? existing.equippedPet.trim()
      : DEFAULT_PET_ID;

  let username = existing?.username ? String(existing.username).trim() : '';
  let usernameLower = username
    ? String(existing?.usernameLower || username).toLowerCase()
    : '';

  if (!username) {
    const base = sanitizeUsernameBase(displayName || email || 'usuario');
    const claimed = await repo.claimInitialUsername({ email, base, role });
    username = claimed.username;
    usernameLower = claimed.usernameLower;
    if (isAuthEnabled && auth?.currentUser && auth.currentUser.displayName !== username) {
      updateProfile(auth.currentUser, { displayName: username }).catch((err) => {
        console.error('[auth] error al sincronizar displayName inicial:', err);
      });
    }
  }

  // Solo sincroniza campos de perfil/rol y rachas después de hidratar el documento real.
  const patch = {};
  if (existing) {
    if (existing.role !== role) patch.role = role;
    if (existing.usernameLower !== usernameLower) patch.usernameLower = usernameLower;
    if (email && existing.email !== email) patch.email = email;
  }

  const streakFallback = {
    streakCurrent: Math.max(0, Math.floor(Number(existing?.streakCurrent) || 0)),
    streakBest: Math.max(0, Math.floor(Number(existing?.streakBest) || 0)),
    lastActiveDate: existing?.lastActiveDate ?? null,
    lastSeenAt: typeof existing?.lastSeenAt === 'number' ? existing.lastSeenAt : 0,
    changed: false,
  };
  let streak = { ...streakFallback };

  if (Object.keys(patch).length > 0) {
    await repo.saveProfile(patch).catch((err) => {
      console.error('[auth] error al sincronizar perfil:', err);
    });
  }

  if (isHydrated) {
    const now = new Date();
    try {
      // Atómico sobre users/{uid}: el perfil es único por usuario, así que dos dispositivos que
      // abren a la vez se consolidan (no duplican el día de racha ni pisan la última conexión).
      await repo.updateProfileAtomic((current) => {
        const result = buildStreakPatch(current, now);
        streak = result.next;
        return result.patch;
      });
    } catch (err) {
      console.error('[auth] error al sincronizar rachas:', err);
      streak = { ...streakFallback };
    }
  }

  return {
    username,
    usernameLower,
    displayName: username,
    role,
    isAdmin,
    allowedPacks,
    equippedPet,
    streakCurrent: streak.streakCurrent,
    streakBest: streak.streakBest,
    lastActiveDate: streak.lastActiveDate,
    lastSeenAt: streak.lastSeenAt,
    hydratedResult: hydrated,
  };
}

// Cambia el nombre de usuario único de forma atómica (runTransaction en Firestore) + Auth displayName.
export async function updateUsername(rawUsername) {
  const check = validateUsername(rawUsername);
  if (!check.ok) throw new Error(check.error);

  const prevUser = getCurrentUser();
  const oldLower = String(prevUser?.usernameLower || prevUser?.username || '').toLowerCase();
  const email = prevUser?.email || auth?.currentUser?.email || '';

  try {
    await repo.changeUsername({
      email,
      oldLower,
      newUsername: check.value,
      newLower: check.lower,
    });
  } catch (err) {
    if (err?.code === 'username/taken') {
      throw new Error('Ese usuario ya está en uso');
    }
    console.error('[auth] error al actualizar nombre de usuario:', err);
    throw new Error('No se pudo actualizar el usuario. Inténtalo de nuevo.');
  }

  const nextUser = {
    ...prevUser,
    username: check.value,
    usernameLower: check.lower,
    displayName: check.value,
  };
  setCurrentUser(nextUser);
  window.dispatchEvent(
    new CustomEvent('lighter:user-updated', {
      detail: { username: check.value, displayName: check.value },
    }),
  );

  if (isAuthEnabled && auth?.currentUser) {
    updateProfile(auth.currentUser, { displayName: check.value }).catch((err) => {
      console.error('[auth] error al actualizar displayName en Auth:', err);
    });
  }

  return check.value;
}

// Cambia la contraseña previa reautenticación con EmailAuthProvider.
export async function changePassword(currentPassword, newPassword) {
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
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return context === 'password'
        ? 'La contraseña actual es incorrecta.'
        : 'Usuario, correo o contraseña incorrectos.';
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
    default:
      if (err?.message && !code) return err.message;
      return context === 'password'
        ? 'No se pudo actualizar la contraseña.'
        : 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }
}
