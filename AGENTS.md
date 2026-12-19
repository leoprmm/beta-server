\# Reglas de arquitectura — beta-server



\- Stack: Vite + JavaScript Vanilla modular (sin frameworks).

\- Datos: ningún módulo toca localStorage ni Firebase directo; todo pasa por `src/data/repo.js` usando async/await.

\- Colecciones aisladas por usuario (`users/{uid}/...`) y campo `schemaVersion: 1` en documentos.

\- Contrato de módulos: cada módulo exporta `{ id, meta, mount(container, ctx), unmount() }`.

\- `ctx` solo expone `{ repo, user, theme, monito }`. Prohibido meter condicionales por usuario en el core.

\- Rendimiento móvil estricto:

&#x20; - `backdrop-filter: blur` SOLO en la barra flotante inferior (8px-12px).

&#x20; - Animar únicamente `transform` y `opacity`.

&#x20; - Temas exclusivamente con variables CSS en `:root` usando atributo `data-theme`.

&#x20; - Sin `setInterval` corriendo en segundo plano ni librerías pesadas innecesarias.

