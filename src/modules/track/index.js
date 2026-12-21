// Módulo exclusivo de administrador: Track (seguimiento de usuarios, niveles, rachas y actividad).
// Carga bajo demanda desde ctx.repo.listAllUsers() sin listeners permanentes pesados.
import './track.css';
import { formatLastSeen, todayYmd } from '../../core/dateUtils.js';
import { consolidateProfiles, formatCompactNumber, normalizeUserRow } from './profiles.js';

const COIN_ICON = `
<svg class="track-coin-icon" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
  <circle cx="8" cy="8" r="6"/>
  <circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none"/>
</svg>`;

// La cuadrícula del perfil siempre tiene 9 espacios (3x3); los no usados quedan como slots vacíos.
const GRID_SLOTS = 9;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

// Cuadrito negro: arriba una etiqueta/ícono chiquito y abajo el valor.
function metricCell({ top, topHtml = false, topClass = '', value, label }) {
  const cell = el('div', 'track-cell');
  cell.setAttribute('role', 'group');
  cell.setAttribute('aria-label', label);
  cell.title = label;

  const topEl = el('span', `track-cell-top${topClass ? ` ${topClass}` : ''}`);
  topEl.setAttribute('aria-hidden', 'true');
  if (topHtml) topEl.innerHTML = top;
  else topEl.textContent = top;

  cell.append(topEl, el('strong', 'track-cell-val', value));
  return cell;
}

function emptyCell() {
  const cell = el('div', 'track-cell is-empty');
  cell.setAttribute('aria-hidden', 'true');
  return cell;
}

function renderGrid(u) {
  const grid = el('div', 'track-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `Métricas de @${u.username}`);

  const cells = [
    metricCell({ top: 'Nivel', value: String(u.level), label: `Nivel ${u.level}` }),
    metricCell({ top: 'XP', value: formatCompactNumber(u.xp), label: `${u.xp} XP` }),
    metricCell({
      top: COIN_ICON,
      topHtml: true,
      value: formatCompactNumber(u.coins),
      label: `${u.coins} monedas`,
    }),
    metricCell({
      top: '🔥',
      topClass: 'track-cell-fire',
      value: String(u.streakCurrent),
      label: `Racha: día ${u.streakCurrent}`,
    }),
  ];
  while (cells.length < GRID_SLOTS) cells.push(emptyCell());

  grid.append(...cells);
  return grid;
}

let cleanup = [];

export default {
  id: 'track',
  meta: { title: 'Track', icon: 'track' },

  mount(container, ctx) {
    if (!ctx.user?.isAdmin) {
      container.innerHTML = `
        <h1>Track</h1>
        <p class="card text-muted">Acceso restringido a administración.</p>`;
      cleanup = [];
      return;
    }

    let users = [];
    let loading = false;
    let errorMsg = '';
    let active = true;

    container.innerHTML = `
      <div class="track-head-bar">
        <div class="track-title-wrap">
          <h1>Track</h1>
          <span class="track-admin-pill">Admin</span>
        </div>
        <button type="button" class="btn btn-sm track-refresh-btn" data-role="refresh">Actualizar</button>
      </div>
      <section class="track-summary" aria-label="Resumen global" data-role="summary"></section>
      <p class="track-error" data-role="error" role="alert" hidden></p>
      <ul class="track-list" data-role="list"></ul>`;

    const refreshBtn = container.querySelector('[data-role="refresh"]');
    const summaryEl = container.querySelector('[data-role="summary"]');
    const errorEl = container.querySelector('[data-role="error"]');
    const listEl = container.querySelector('[data-role="list"]');

    function renderSummary() {
      const total = users.length;
      const activeToday = users.filter((u) => u.activeToday).length;
      const topStreak = users.reduce((max, u) => Math.max(max, u.streakBest, u.streakCurrent), 0);

      const stats = [
        { label: 'Usuarios', value: String(total) },
        { label: 'Activos hoy', value: String(activeToday) },
        { label: 'Racha máx.', value: `${topStreak}d` },
      ];

      summaryEl.replaceChildren(
        ...stats.map((s) => {
          const box = el('div', 'track-stat');
          box.append(
            el('strong', 'track-stat-value', s.value),
            el('span', 'track-stat-label text-muted', s.label),
          );
          return box;
        }),
      );
    }

    function renderCard(u) {
      const li = el('li', `card track-card${u.activeToday ? ' is-today' : ''}`);

      const top = el('div', 'track-card-top');
      const ident = el('div', 'track-ident');
      const nameRow = el('div', 'track-name-row');
      nameRow.append(el('strong', 'track-username', `@${u.username}`));
      if (u.isAdmin) nameRow.append(el('span', 'track-badge-admin', 'Admin'));
      ident.append(nameRow);
      if (u.email) ident.append(el('span', 'track-email text-muted', u.email));

      const status = el('div', 'track-status-col');
      if (u.activeToday) {
        const dotPill = el('span', 'track-today-pill', 'Hoy');
        status.append(dotPill);
      }
      top.append(ident, status);

      const foot = el('div', 'track-card-foot text-muted');
      foot.append(
        el('span', '', `Última conexión: ${formatLastSeen(u.lastSeenAt)}`),
        el('span', '', `${u.enabledCount} ${u.enabledCount === 1 ? 'módulo' : 'módulos'}`),
      );
      // Solo si hubo cuentas (uids) distintas de la misma persona unidas en esta ficha.
      if (u.accounts > 1) foot.append(el('span', '', `${u.accounts} cuentas unidas`));

      li.append(top, renderGrid(u), foot);
      return li;
    }

    function render() {
      refreshBtn.disabled = loading;
      refreshBtn.textContent = loading ? 'Cargando…' : 'Actualizar';

      renderSummary();

      errorEl.textContent = errorMsg;
      errorEl.hidden = !errorMsg;

      if (loading && !users.length) {
        listEl.replaceChildren(el('li', 'track-empty text-muted', 'Cargando usuarios…'));
        return;
      }

      if (!users.length) {
        listEl.replaceChildren(
          el(
            'li',
            'track-empty text-muted',
            errorMsg ? 'Sin datos disponibles.' : 'No hay usuarios registrados.',
          ),
        );
        return;
      }

      listEl.replaceChildren(...users.map(renderCard));
    }

    async function loadUsers() {
      if (loading) return;
      loading = true;
      errorMsg = '';
      render();
      try {
        const docs = await ctx.repo.listAllUsers();
        if (!active) return;
        const today = todayYmd();
        // Una sola ficha por perfil (uid), nunca una por sesión/dispositivo.
        users = consolidateProfiles(
          (Array.isArray(docs) ? docs : []).map((d) => normalizeUserRow(d, today)),
        ).sort(
          (a, b) =>
            b.lastSeenAt - a.lastSeenAt ||
            b.level - a.level ||
            b.xp - a.xp ||
            a.username.localeCompare(b.username),
        );
      } catch (err) {
        if (!active) return;
        console.error('[track] error al listar usuarios:', err);
        const isPerm =
          err?.code === 'permission-denied' ||
          String(err?.message ?? '').toLowerCase().includes('permission');
        errorMsg = isPerm
          ? 'Permiso denegado en Firestore: habilita lectura (list) de /users para isAdmin().'
          : 'No se pudieron cargar los usuarios. Intenta de nuevo.';
      } finally {
        if (active) {
          loading = false;
          render();
        }
      }
    }

    const onRefresh = () => {
      loadUsers();
    };
    refreshBtn.addEventListener('click', onRefresh);

    loadUsers();

    cleanup = [
      () => {
        active = false;
      },
      () => refreshBtn.removeEventListener('click', onRefresh),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
