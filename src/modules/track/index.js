// Módulo exclusivo de administrador: Track (seguimiento de usuarios, niveles, rachas y actividad).
// Carga bajo demanda desde ctx.repo.listAllUsers() sin listeners permanentes pesados.
import './track.css';
import { formatLastSeen, normalizeDueDate, todayYmd, toLocalYmd } from '../../core/dateUtils.js';
import { levelFromXp, XP_PER_LEVEL } from '../../core/progression.js';

const COIN_ICON = `
<svg class="track-coin-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
  <circle cx="8" cy="8" r="6"/>
  <circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none"/>
</svg>`;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function normalizeUserRow(raw, today) {
  const xp = Math.max(0, Math.floor(Number(raw?.xp) || 0));
  const coins = Math.max(0, Math.floor(Number(raw?.coins) || 0));
  const computedLevel = levelFromXp(xp);
  const storedLevel = Math.max(1, Math.floor(Number(raw?.level) || 1));
  const level = Math.max(computedLevel, xp === 0 ? storedLevel : computedLevel);
  const streakCurrent = Math.max(0, Math.floor(Number(raw?.streakCurrent) || 0));
  const streakBest = Math.max(streakCurrent, Math.floor(Number(raw?.streakBest) || 0));
  const lastActiveDate = normalizeDueDate(raw?.lastActiveDate);
  const lastSeenAt =
    typeof raw?.lastSeenAt === 'number' && Number.isFinite(raw.lastSeenAt)
      ? raw.lastSeenAt
      : typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : 0;
  const activeToday =
    lastActiveDate === today || (lastSeenAt > 0 && toLocalYmd(new Date(lastSeenAt)) === today);
  const enabledCount = Array.isArray(raw?.enabledModules) ? raw.enabledModules.length : 3;

  return {
    uid: raw?.uid || raw?.id || '',
    username: String(raw?.username || raw?.displayName || 'sin_usuario').trim(),
    email: String(raw?.email || '').trim(),
    isAdmin: raw?.role === 'admin',
    xp,
    xpInLevel: xp % XP_PER_LEVEL,
    level,
    coins,
    streakCurrent,
    streakBest,
    lastSeenAt,
    activeToday,
    enabledCount,
  };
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

      const metrics = el('div', 'track-metrics');

      const prog = el('div', 'track-metric');
      prog.append(
        el('span', 'track-metric-label text-muted', 'Nivel · XP'),
        el('strong', 'track-metric-val', `Nv ${u.level} · ${u.xpInLevel}/${XP_PER_LEVEL}`),
      );

      const coins = el('div', 'track-metric');
      const coinsVal = el('strong', 'track-metric-val track-coins-val');
      coinsVal.innerHTML = `${COIN_ICON}<span></span>`;
      coinsVal.querySelector('span').textContent = String(u.coins);
      coins.append(el('span', 'track-metric-label text-muted', 'Monedas'), coinsVal);

      const streak = el('div', 'track-metric');
      const daysLabel = u.streakCurrent === 1 ? '1 día' : `${u.streakCurrent} días`;
      streak.append(
        el('span', 'track-metric-label text-muted', `Racha · Máx ${u.streakBest}`),
        el('strong', 'track-metric-val', `🔥 ${daysLabel}`),
      );

      metrics.append(prog, coins, streak);

      const foot = el('div', 'track-card-foot text-muted');
      foot.append(
        el('span', '', `Última conexión: ${formatLastSeen(u.lastSeenAt)}`),
        el('span', '', `${u.enabledCount} ${u.enabledCount === 1 ? 'módulo' : 'módulos'}`),
      );

      li.append(top, metrics, foot);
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
        users = (Array.isArray(docs) ? docs : [])
          .map((d) => normalizeUserRow(d, today))
          .sort(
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
