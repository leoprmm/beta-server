// Módulo exclusivo de administrador: Track (seguimiento de usuarios, niveles, rachas y actividad).
// Carga bajo demanda desde ctx.repo.listAllUsers() sin listeners permanentes pesados.
import './track.css';
import { formatLastSeen, todayYmd } from '../../core/dateUtils.js';
import { consolidateProfiles, formatCompactNumber, normalizeUserRow } from './profiles.js';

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
    const resetConfirmId = { id: null, timer: null };
    const duplicateCleanup = { confirming: false, timer: null };

    container.innerHTML = `
      <div class="track-head-bar">
        <div class="track-title-wrap">
          <h1>Track</h1>
          <span class="track-admin-pill">Admin</span>
        </div>
        <div class="track-head-actions">
          <button type="button" class="btn btn-sm track-cleanup-btn" data-role="cleanup-duplicates" hidden></button>
          <button type="button" class="btn btn-sm track-refresh-btn" data-role="refresh">Actualizar</button>
        </div>
      </div>
      <section class="track-summary" aria-label="Resumen global" data-role="summary"></section>
      <p class="track-error" data-role="error" role="alert" hidden></p>
      <ul class="track-list" data-role="list"></ul>`;

    const refreshBtn = container.querySelector('[data-role="refresh"]');
    const cleanupDuplicatesBtn = container.querySelector('[data-role="cleanup-duplicates"]');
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
      if (u.accounts > 1) {
        foot.append(el('span', '', `${u.accounts} cuentas unidas`));
        const cleanupBtn = el('button', 'btn btn-sm track-reset-btn', 'Limpiar duplicado');
        cleanupBtn.type = 'button';
        cleanupBtn.dataset.cleanupPrimary = u.uid;
        foot.append(cleanupBtn);
      }
      const actions = el('div', 'track-card-actions');
      const resetBtn = el(
        'button',
        'btn btn-sm track-reset-btn',
        resetConfirmId.id === u.uid ? `¿Resetear a @${u.username} como nuevo? Toca de nuevo` : 'Resetear usuario',
      );
      resetBtn.type = 'button';
      resetBtn.dataset.resetUid = u.uid;
      resetBtn.dataset.username = u.username;
      actions.append(resetBtn);
      li.append(top, renderGrid(u), foot, actions);
      return li;
    }

    function render() {
      refreshBtn.disabled = loading;
      refreshBtn.textContent = loading ? 'Cargando…' : 'Actualizar';

      const duplicateCount = users.reduce(
        (sum, user) => sum + Math.max(0, (user.accounts ?? 1) - 1),
        0,
      );
      cleanupDuplicatesBtn.hidden = duplicateCount === 0;
      cleanupDuplicatesBtn.textContent = duplicateCleanup.confirming
        ? `¿Limpiar ${duplicateCount} duplicado(s)? Toca de nuevo`
        : `Limpiar ${duplicateCount} duplicado(s)`;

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
          ctx.user?.uid,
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
    const onCleanupDuplicates = async () => {
      if (duplicateCleanup.confirming) {
        duplicateCleanup.confirming = false;
        if (duplicateCleanup.timer) clearTimeout(duplicateCleanup.timer);
        duplicateCleanup.timer = null;
        cleanupDuplicatesBtn.disabled = true;
        cleanupDuplicatesBtn.textContent = 'Limpiando…';
        try {
          const orphanUids = new Set();
          for (const user of users) {
            for (const uid of user.uids ?? []) {
              if (uid !== user.uid) orphanUids.add(uid);
            }
          }
          for (const uid of orphanUids) {
            await ctx.repo.removeUser(uid);
          }
          await loadUsers();
          cleanupDuplicatesBtn.disabled = false;
        } catch (err) {
          console.error('[track] error al limpiar duplicados:', err);
          cleanupDuplicatesBtn.textContent = 'No se pudo limpiar';
          cleanupDuplicatesBtn.disabled = false;
        }
        return;
      }
      duplicateCleanup.confirming = true;
      if (duplicateCleanup.timer) clearTimeout(duplicateCleanup.timer);
      duplicateCleanup.timer = setTimeout(() => {
        duplicateCleanup.confirming = false;
        duplicateCleanup.timer = null;
        if (active) render();
      }, 5000);
      render();
    };
    cleanupDuplicatesBtn.addEventListener('click', onCleanupDuplicates);
    const onListClick = async (e) => {
      const cleanupBtn = e.target.closest('[data-cleanup-primary]');
      if (cleanupBtn) {
        const primary = cleanupBtn.dataset.cleanupPrimary;
        const group = users.find((u) => u.uid === primary);
        if (group && ctx.repo.removeUser) {
          cleanupBtn.disabled = true;
          cleanupBtn.textContent = 'Limpiando…';
          try {
            for (const uid of group.uids) {
              if (uid !== primary) await ctx.repo.removeUser(uid);
            }
            cleanupBtn.textContent = 'Duplicado limpiado ✓';
            await loadUsers();
          } catch (err) {
            console.error('[track] error al limpiar duplicado:', err);
            cleanupBtn.textContent = 'No se pudo limpiar';
            cleanupBtn.disabled = false;
          }
        }
        return;
      }
      const btn = e.target.closest('[data-reset-uid]');
      if (!btn || !ctx.repo.resetUser) return;
      const uid = btn.dataset.resetUid;
      const username = btn.dataset.username;
      if (resetConfirmId.id !== uid) {
        resetConfirmId.id = uid;
        if (resetConfirmId.timer) clearTimeout(resetConfirmId.timer);
        resetConfirmId.timer = setTimeout(() => {
          resetConfirmId.id = null;
          if (active) render();
        }, 5000);
        render();
        return;
      }
      resetConfirmId.id = null;
      if (resetConfirmId.timer) clearTimeout(resetConfirmId.timer);
      btn.disabled = true;
      btn.textContent = 'Reseteando…';
      try {
        await ctx.repo.resetUser(uid);
        btn.textContent = 'Usuario reseteado ✓';
        users = users.map((u) =>
          u.uid === uid
            ? { ...u, level: 1, xp: 0, streakCurrent: 0, streakBest: 0, enabledCount: 3 }
            : u,
        );
        render();
      } catch (err) {
        console.error('[track] error al resetear usuario:', err);
        btn.textContent = 'No se pudo resetear';
        btn.disabled = false;
      }
    };
    refreshBtn.addEventListener('click', onRefresh);
    listEl.addEventListener('click', onListClick);

    loadUsers();

    cleanup = [
      () => {
        active = false;
      },
      () => refreshBtn.removeEventListener('click', onRefresh),
      () => cleanupDuplicatesBtn.removeEventListener('click', onCleanupDuplicates),
      () => listEl.removeEventListener('click', onListClick),
      () => resetConfirmId.timer && clearTimeout(resetConfirmId.timer),
      () => duplicateCleanup.timer && clearTimeout(duplicateCleanup.timer),
    ];
  },

  unmount() {
    cleanup.forEach((off) => off());
    cleanup = [];
  },
};
