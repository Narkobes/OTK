// ===========================================
// audit-log.js — Журнал действий (аудит-лог)
// ===========================================

import { getAuditLog, getUsers } from '../store.js';
import { escapeHtml, formatDateTime } from '../utils.js';

let currentPage = 1;
const PER_PAGE = 25;

const ACTION_LABELS = {
  order_created: 'Создание партии',
  order_updated: 'Обновление партии',
  priority_changed: 'Смена приоритета',
  inspection_completed: 'Проверка завершена',
  comment_added: 'Комментарий',
  inspector_assigned: 'Назначение инспектора'
};

export function render() {
  const users = getUsers();
  const userOptions = users.map(u =>
    `<option value="${u.id}">${escapeHtml(u.fullName)}</option>`
  ).join('');

  const actionOptions = Object.entries(ACTION_LABELS).map(([k, v]) =>
    `<option value="${k}">${v}</option>`
  ).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Журнал действий</h1>
    </div>

    <div class="filters-bar">
      <div class="form-group" style="margin:0;">
        <select class="form-input form-input--sm" id="af-action">
          <option value="">Все действия</option>
          ${actionOptions}
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <select class="form-input form-input--sm" id="af-user">
          <option value="">Все пользователи</option>
          ${userOptions}
        </select>
      </div>
      <div class="form-group" style="margin:0; min-width:130px;">
        <input class="form-input form-input--sm" type="date" id="af-date-from">
      </div>
      <div class="form-group" style="margin:0; min-width:130px;">
        <input class="form-input form-input--sm" type="date" id="af-date-to">
      </div>
      <button class="btn btn--primary btn--sm" id="btn-af-filter">Найти</button>
      <button class="btn btn--ghost btn--sm" id="btn-af-reset">Сбросить</button>
    </div>

    <div id="audit-table-container"></div>
  `;
}

function getFilters() {
  return {
    action: document.getElementById('af-action')?.value || '',
    userId: document.getElementById('af-user')?.value || '',
    dateFrom: document.getElementById('af-date-from')?.value || '',
    dateTo: document.getElementById('af-date-to')?.value || ''
  };
}

function refresh() {
  const f = getFilters();
  const filters = {};
  if (f.action) filters.action = f.action;
  if (f.userId) filters.userId = f.userId;
  if (f.dateFrom) filters.dateFrom = f.dateFrom;
  if (f.dateTo) filters.dateTo = f.dateTo + 'T23:59:59';

  const entries = getAuditLog(filters);

  const container = document.getElementById('audit-table-container');
  if (!container) return;

  if (entries.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">&#128203;</div>
        <div class="empty-state__text">Нет записей</div>
      </div>
    `;
    return;
  }

  const totalPages = Math.ceil(entries.length / PER_PAGE);
  const paged = entries.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);

  const rows = paged.map(e => `
    <tr>
      <td>${formatDateTime(e.timestamp)}</td>
      <td>${escapeHtml(e.userName || '—')}</td>
      <td><span class="badge badge--neutral">${ACTION_LABELS[e.action] || e.action}</span></td>
      <td>${escapeHtml(e.entityType || '')} ${escapeHtml(e.entityId && e.entityId !== 'undefined' ? e.entityId.slice(-8) : '—')}</td>
      <td style="max-width:300px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(e.details || '')}</td>
    </tr>
  `).join('');

  let pagination = '';
  if (totalPages > 1) {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      pages.push(`<button class="pagination__btn ${p === currentPage ? 'pagination__btn--active' : ''}" data-page="${p}">${p}</button>`);
    }
    pagination = `<div class="pagination">${pages.join('')}</div>`;
  }

  container.innerHTML = `
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Дата</th>
            <th>Пользователь</th>
            <th>Действие</th>
            <th>Объект</th>
            <th>Детали</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div style="margin-top:8px; font-size:0.85rem; color:var(--color-text-secondary);">
      Показано ${paged.length} из ${entries.length}
    </div>
    ${pagination}
  `;

  container.querySelectorAll('.pagination__btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentPage = parseInt(btn.dataset.page);
      refresh();
    });
  });
}

export function init() {
  currentPage = 1;
  refresh();

  document.getElementById('btn-af-filter')?.addEventListener('click', () => { currentPage = 1; refresh(); });
  document.getElementById('btn-af-reset')?.addEventListener('click', () => {
    document.getElementById('af-action').value = '';
    document.getElementById('af-user').value = '';
    document.getElementById('af-date-from').value = '';
    document.getElementById('af-date-to').value = '';
    currentPage = 1;
    refresh();
  });
}
