// Vista placeholder ligera que cumple el contrato de módulo.
// Incluye un contador guardado vía repo para comprobar persistencia.
export function createPlaceholder({ id, title, icon = id }) {
  let off = null;

  return {
    id,
    meta: { title, icon },
    mount(container, ctx) {
      container.innerHTML = `
        <h1>${title}</h1>
        <section class="card">
          <p class="text-muted">Vista placeholder de <strong>${title}</strong>. Tema actual: <span data-role="theme"></span>.</p>
          <p>Guardados en repo: <strong data-role="count">0</strong></p>
          <button type="button" class="btn btn-primary" data-role="save">Guardar prueba</button>
          <button type="button" class="btn btn-xp" data-role="xp">+XP</button>
          <button type="button" class="btn btn-edit" data-role="edit">Editar</button>
        </section>`;
      const q = (r) => container.querySelector(`[data-role="${r}"]`);
      q('theme').textContent = ctx.theme.get();
      q('save').addEventListener('click', () => ctx.repo.save('placeholder', { kind: id }));
      off = ctx.repo.subscribe('placeholder', (docs) => {
        q('count').textContent = docs.filter((d) => d.kind === id).length;
      });
    },
    unmount() {
      off?.();
      off = null;
    },
  };
}
