import { authErrorMessage, loginWithIdentifier } from '../core/auth.js';

// Vista única de inicio de sesión privado (Correo o usuario + Contraseña).
// Sin Google Sign-In ni registro público. Solo variables CSS de los temas, sin backdrop-filter.
export function mountLoginView(root) {
  root.innerHTML = `
    <main class="login-wrap">
      <section class="card login-card" aria-labelledby="login-title">
        <header class="login-head">
          <h1 id="login-title">Lighter</h1>
          <p class="text-muted">Acceso privado</p>
        </header>

        <form class="login-form" data-role="form" novalidate>
          <label class="login-field">
            <span class="text-muted">Correo o usuario</span>
            <input
              type="text"
              name="identifier"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              placeholder="correo@ejemplo.com o usuario"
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

          <button type="submit" class="btn btn-primary" data-role="submit">Entrar</button>
        </form>
      </section>
    </main>`;

  const form = root.querySelector('[data-role="form"]');
  const errorEl = root.querySelector('[data-role="error"]');
  const submitBtn = root.querySelector('[data-role="submit"]');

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
    submitBtn.textContent = state ? 'Entrando…' : 'Entrar';
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const identifier = form.elements.identifier.value.trim();
    const password = form.elements.password.value;

    if (!identifier || !password) {
      setError('Ingresa tu correo o usuario y contraseña.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      await loginWithIdentifier(identifier, password);
    } catch (err) {
      setError(authErrorMessage(err, 'login'));
      setBusy(false);
    }
  }

  form.addEventListener('submit', onSubmit);

  return () => {
    form.removeEventListener('submit', onSubmit);
    root.replaceChildren();
  };
}
