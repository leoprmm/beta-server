import { authErrorMessage, loginWithEmail, loginWithGoogle } from '../core/auth.js';

// Vista de inicio de sesión en modo beta cerrada (sin registro público).
// Usa solo variables CSS de los temas, sin backdrop-filter, animaciones solo transform/opacity.
export function mountLoginView(root) {
  root.innerHTML = `
    <main class="login-wrap">
      <section class="card login-card" aria-labelledby="login-title">
        <header class="login-head">
          <h1 id="login-title">Lighter</h1>
          <p class="text-muted">Acceso beta privada</p>
        </header>

        <form class="login-form" data-role="form" novalidate>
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
  const errorEl = root.querySelector('[data-role="error"]');
  const submitBtn = root.querySelector('[data-role="submit"]');
  const googleBtn = root.querySelector('[data-role="google"]');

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

  function setBusy(state) {
    busy = state;
    submitBtn.disabled = state;
    googleBtn.disabled = state;
    submitBtn.textContent = state ? 'Entrando…' : 'Iniciar sesión';
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    if (!email || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setError(authErrorMessage(err));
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

  form.addEventListener('submit', onSubmit);
  googleBtn.addEventListener('click', onGoogle);

  return () => {
    form.removeEventListener('submit', onSubmit);
    googleBtn.removeEventListener('click', onGoogle);
    root.replaceChildren();
  };
}
