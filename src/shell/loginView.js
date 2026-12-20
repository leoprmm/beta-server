import {
  authErrorMessage,
  loginWithEmail,
  loginWithGoogle,
  MAX_DISPLAY_NAME,
  MIN_PASSWORD_LENGTH,
  registerWithEmail,
} from '../core/auth.js';

// Vista de inicio de sesión y registro con nombre/apodo opcional.
// Usa solo variables CSS de los temas, sin backdrop-filter, animaciones solo transform/opacity.
export function mountLoginView(root) {
  root.innerHTML = `
    <main class="login-wrap">
      <section class="card login-card" aria-labelledby="login-title">
        <header class="login-head">
          <h1 id="login-title">Lighter</h1>
          <p class="text-muted" data-role="subtitle">Inicia sesión para continuar</p>
        </header>

        <div class="login-modes" role="group" aria-label="Modo de acceso">
          <button type="button" class="btn btn-chip" data-mode="login" aria-pressed="true">Entrar</button>
          <button type="button" class="btn btn-chip" data-mode="register" aria-pressed="false">Crear cuenta</button>
        </div>

        <form class="login-form" data-role="form" novalidate>
          <label class="login-field" data-role="name-field" hidden>
            <span class="text-muted">Nombre o apodo (opcional)</span>
            <input
              type="text"
              name="displayName"
              autocomplete="nickname"
              maxlength="${MAX_DISPLAY_NAME}"
              placeholder="¿Cómo quieres que te llame?"
            />
          </label>

          <label class="login-field">
            <span class="text-muted">Correo</span>
            <input
              type="email"
              name="email"
              autocomplete="email"
              inputmode="email"
              placeholder="tu@correo.com"
              required
            />
          </label>

          <label class="login-field">
            <span class="text-muted">Contraseña</span>
            <input
              type="password"
              name="password"
              autocomplete="current-password"
              placeholder="••••••••"
              required
            />
          </label>

          <p class="login-error" data-role="error" role="alert" aria-live="polite" hidden></p>

          <button type="submit" class="btn btn-primary" data-role="submit">Iniciar sesión</button>
        </form>

        <div class="login-divider" aria-hidden="true"><span>o</span></div>

        <button type="button" class="btn btn-ghost login-google" data-role="google">
          Continuar con Google
        </button>
      </section>
    </main>`;

  const form = root.querySelector('[data-role="form"]');
  const subtitleEl = root.querySelector('[data-role="subtitle"]');
  const modesEl = root.querySelector('.login-modes');
  const nameField = root.querySelector('[data-role="name-field"]');
  const errorEl = root.querySelector('[data-role="error"]');
  const submitBtn = root.querySelector('[data-role="submit"]');
  const googleBtn = root.querySelector('[data-role="google"]');

  let mode = 'login'; // 'login' | 'register'
  let busy = false;

  function setError(msg) {
    if (!msg) {
      errorEl.textContent = '';
      errorEl.hidden = true;
      return;
    }
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function syncMode() {
    const isReg = mode === 'register';
    nameField.hidden = !isReg;
    subtitleEl.textContent = isReg ? 'Crea tu cuenta y elige tu apodo' : 'Inicia sesión para continuar';
    form.elements.password.autocomplete = isReg ? 'new-password' : 'current-password';
    submitBtn.textContent = isReg ? 'Crear cuenta' : 'Iniciar sesión';
    for (const b of modesEl.children) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    }
    setError('');
  }

  function setBusy(state) {
    busy = state;
    submitBtn.disabled = state;
    googleBtn.disabled = state;
    submitBtn.textContent = state
      ? mode === 'register'
        ? 'Creando…'
        : 'Entrando…'
      : mode === 'register'
        ? 'Crear cuenta'
        : 'Iniciar sesión';
  }

  function onModeClick(e) {
    if (busy) return;
    const btn = e.target.closest('[data-mode]');
    if (!btn || btn.dataset.mode === mode) return;
    mode = btn.dataset.mode;
    syncMode();
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const displayName = form.elements.displayName.value.trim();

    if (!email || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    if (mode === 'register' && password.length < MIN_PASSWORD_LENGTH) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }

    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(email, password, displayName);
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err) {
      setError(authErrorMessage(err, mode));
      setBusy(false);
    }
  }

  async function onGoogle() {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  modesEl.addEventListener('click', onModeClick);
  form.addEventListener('submit', onSubmit);
  googleBtn.addEventListener('click', onGoogle);

  return () => {
    modesEl.removeEventListener('click', onModeClick);
    form.removeEventListener('submit', onSubmit);
    googleBtn.removeEventListener('click', onGoogle);
    root.replaceChildren();
  };
}
