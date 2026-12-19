import { loadModule, hasModule } from '../registry.js';

// Router por hash (#/home). Monta/desmonta módulos según el contrato { id, meta, mount, unmount }.
export function createRouter({ container, ctx, ids, onChange }) {
  let active = null;
  let seq = 0;

  const idFromHash = () => {
    const id = location.hash.replace(/^#\/?/, '');
    return ids.includes(id) && hasModule(id) ? id : ids[0];
  };

  async function render() {
    const id = idFromHash();
    if (active?.id === id) return;
    const run = ++seq;
    const mod = await loadModule(id);
    if (run !== seq) return; // llegó una navegación más nueva

    if (active) {
      active.unmount();
      container.replaceChildren();
    }
    active = mod;
    mod.mount(container, ctx);
    onChange?.(id, mod);
  }

  return {
    start() {
      window.addEventListener('hashchange', render);
      if (!location.hash) location.replace(`#/${ids[0]}`);
      return render();
    },
    stop() {
      window.removeEventListener('hashchange', render);
      active?.unmount();
      active = null;
    },
  };
}
