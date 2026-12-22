import { loadModule } from '../registry.js';

// Router por hash (#/home). Monta/desmonta módulos según el contrato { id, meta, mount, unmount }.
// getIds() devuelve los ids activos en ese momento (puede cambiar desde el panel "+").
export function createRouter({ container, ctx, getIds, onChange }) {
  let active = null;
  let seq = 0;

  const idFromHash = () => {
    const ids = getIds();
    const id = location.hash
      .replace(/^#\/?/, '')
      .split(/[/?]/, 1)[0];
    return ids.includes(id) ? id : ids[0];
  };

  function animateView() {
    container.classList.remove('view-enter');
    void container.offsetWidth;
    container.classList.add('view-enter');
  }

  async function render() {
    const id = idFromHash();
    const hashId = location.hash.replace(/^#\/?/, '').split(/[/?]/, 1)[0];
    if (hashId !== id) location.replace(`#/${id}`); // corrige hash inválido o módulo desactivado
    if (active?.id === id) return;
    const run = ++seq;
    const mod = await loadModule(id);
    if (run !== seq) return; // llegó una navegación más nueva

    const switching = Boolean(active);
    if (active) {
      active.unmount();
      container.replaceChildren();
    }
    active = mod;
    mod.mount(container, ctx);
    if (switching) animateView();
    onChange?.(id, mod);
  }

  return {
    start() {
      window.addEventListener('hashchange', render);
      return render();
    },
    refresh: render,
    stop() {
      window.removeEventListener('hashchange', render);
      active?.unmount();
      active = null;
    },
  };
}
