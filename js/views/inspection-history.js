// ===========================================
// inspection-history.js — Журнал проверок
// ===========================================

import { getInspections, getInspectionById, getUsers } from '../store.js';
import { formatDateTime, escapeHtml, downloadFile } from '../utils.js';
import { getCurrentUser, getUserDepartment } from '../auth.js';
import { showToast } from '../components/toast.js';

let currentPage = 1;
const PER_PAGE = 20;

export function render() {
  return `
    <div class="page-header">
      <h1 class="page-header__title">Журнал проверок</h1>
      <div class="page-header__actions no-print">
        <button class="btn btn--outline btn--sm" id="btn-export-detail">&#128202; Детальный экспорт</button>
        <button class="btn btn--outline btn--sm" id="btn-export-csv">&#128190; Экспорт CSV</button>
      </div>
    </div>

    <div class="filters-bar" id="filters-bar">
      <div class="form-group" style="margin:0; min-width:140px;">
        <input class="form-input form-input--sm" type="date" id="filter-date-from" placeholder="Дата с">
      </div>
      <div class="form-group" style="margin:0; min-width:140px;">
        <input class="form-input form-input--sm" type="date" id="filter-date-to" placeholder="Дата по">
      </div>
      <div class="form-group" style="margin:0;">
        <input class="form-input form-input--sm" id="filter-product-type" placeholder="Тип изделия">
      </div>
      <div class="form-group" style="margin:0;">
        <select class="form-input form-input--sm" id="filter-result">
          <option value="all">Все результаты</option>
          <option value="pass">ГОДЕН</option>
          <option value="fail">БРАК</option>
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <input class="form-input form-input--sm" id="filter-serial" placeholder="Серийный №">
      </div>
      <button class="btn btn--primary btn--sm" id="btn-filter">Найти</button>
      <button class="btn btn--ghost btn--sm" id="btn-reset-filters">Сбросить</button>
    </div>

    <div id="compare-bar" style="display:none; padding:8px 12px; background:var(--color-info-bg); border-radius:var(--border-radius-sm); margin-bottom:8px; align-items:center; gap:8px;">
      <span id="compare-count" style="font-size:0.85rem; font-weight:500;"></span>
      <button class="btn btn--primary btn--sm" id="btn-compare">&#128260; Сравнить</button>
      <button class="btn btn--ghost btn--sm" id="btn-compare-clear">Сбросить</button>
    </div>

    <div id="history-table-container"></div>
    <div id="compare-container"></div>
  `;
}

function renderTable(inspections) {
  if (inspections.length === 0) {
    return `
      <div class="empty-state">
        <div class="empty-state__icon">&#128203;</div>
        <div class="empty-state__text">Проверок не найдено</div>
      </div>
    `;
  }

  const totalPages = Math.ceil(inspections.length / PER_PAGE);
  const paged = inspections.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);

  const rows = paged.map(i => {
    const resultClass = i.overallResult === 'pass' ? 'tr--pass' : i.overallResult === 'fail' ? 'tr--fail' : '';
    const resultBadge = i.overallResult === 'pass'
      ? '<span class="badge badge--pass">ГОДЕН</span>'
      : i.overallResult === 'fail'
        ? '<span class="badge badge--fail">БРАК</span>'
        : '<span class="badge badge--neutral">В процессе</span>';

    return `
      <tr class="${resultClass} tr--clickable" data-href="#/results/${i.id}">
        <td onclick="event.stopPropagation()"><input type="checkbox" class="compare-check" data-compare-id="${i.id}"></td>
        <td>${formatDateTime(i.completedAt || i.startedAt)}</td>
        <td>${escapeHtml(i.templateName || '—')}</td>
        <td>${escapeHtml(i.productInfo?.productType || '—')}</td>
        <td>${escapeHtml(i.productInfo?.serialNumber && !i.productInfo.serialNumber.includes('undefined') ? i.productInfo.serialNumber : '—')}</td>
        <td>${escapeHtml(i.productInfo?.contractNumber || '—')}</td>
        <td>${escapeHtml(i.productInfo?.supplier || '—')}</td>
        <td>${escapeHtml(i.inspectorName || '—')}</td>
        <td>${resultBadge}</td>
      </tr>
    `;
  }).join('');

  let pagination = '';
  if (totalPages > 1) {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      pages.push(`<button class="pagination__btn ${p === currentPage ? 'pagination__btn--active' : ''}" data-page="${p}">${p}</button>`);
    }
    pagination = `<div class="pagination">${pages.join('')}</div>`;
  }

  return `
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th style="width:28px;"></th>
            <th>Дата</th>
            <th>Шаблон</th>
            <th>Тип изделия</th>
            <th>Серийный №</th>
            <th>Контракт</th>
            <th>Поставщик</th>
            <th>Инспектор</th>
            <th>Результат</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div style="margin-top:8px; font-size:0.85rem; color:var(--color-text-secondary);">
      Показано ${paged.length} из ${inspections.length}
    </div>
    ${pagination}
  `;
}

function getFilters() {
  return {
    dateFrom: document.getElementById('filter-date-from')?.value || null,
    dateTo: document.getElementById('filter-date-to')?.value ? document.getElementById('filter-date-to').value + 'T23:59:59' : null,
    productType: document.getElementById('filter-product-type')?.value || null,
    result: document.getElementById('filter-result')?.value || 'all',
    serialNumber: document.getElementById('filter-serial')?.value || null
  };
}

function refresh() {
  const filters = getFilters();
  const dept = getUserDepartment();
  if (dept) filters.department = dept;
  const inspections = getInspections(filters);
  const container = document.getElementById('history-table-container');
  if (container) container.innerHTML = renderTable(inspections);
  bindTableEvents();
}

function bindTableEvents() {
  document.querySelectorAll('tr[data-href]').forEach(tr => {
    tr.addEventListener('click', () => { window.location.hash = tr.dataset.href; });
  });

  document.querySelectorAll('.pagination__btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentPage = parseInt(btn.dataset.page);
      refresh();
    });
  });

  // Compare checkboxes
  document.querySelectorAll('.compare-check').forEach(cb => {
    cb.addEventListener('change', updateCompareBar);
  });
}

function updateCompareBar() {
  const checked = document.querySelectorAll('.compare-check:checked');
  const bar = document.getElementById('compare-bar');
  const countEl = document.getElementById('compare-count');
  if (bar && countEl) {
    if (checked.length > 0) {
      bar.style.display = 'flex';
      countEl.textContent = `Выбрано для сравнения: ${checked.length}`;
    } else {
      bar.style.display = 'none';
    }
  }
}

function renderCompare(ids) {
  const inspections = ids.map(id => getInspectionById(id)).filter(Boolean);
  if (inspections.length < 2) { showToast('Выберите минимум 2 проверки', 'error'); return; }

  // Collect all parameter names
  const allParams = new Set();
  inspections.forEach(ins => {
    (ins.sections || []).forEach(sec => {
      (sec.measurements || []).forEach(m => allParams.add(m.name));
    });
  });

  const headerCols = inspections.map(ins =>
    `<th style="min-width:120px;">${escapeHtml(ins.productInfo?.serialNumber || ins.templateName || ins.id)}<br><small>${formatDateTime(ins.completedAt)}</small></th>`
  ).join('');

  const rows = Array.from(allParams).map(paramName => {
    const cells = inspections.map(ins => {
      const m = (ins.sections || []).flatMap(s => s.measurements).find(m => m.name === paramName);
      if (!m) return '<td>—</td>';
      const cls = m.result === 'pass' ? 'style="color:var(--color-pass);"' : m.result === 'fail' ? 'style="color:var(--color-fail); font-weight:bold;"' : '';
      return `<td ${cls}>${m.actualValue != null ? m.actualValue : '—'}</td>`;
    }).join('');
    return `<tr><td><strong>${escapeHtml(paramName)}</strong></td>${cells}</tr>`;
  }).join('');

  const container = document.getElementById('compare-container');
  if (container) {
    container.innerHTML = `
      <div class="card" style="margin-top:16px;">
        <div class="card__header"><h3 class="card__title">&#128260; Сравнение проверок</h3></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Параметр</th>${headerCols}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }
}

export function init() {
  currentPage = 1;
  refresh();

  document.getElementById('btn-filter')?.addEventListener('click', () => { currentPage = 1; refresh(); });
  document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
    document.getElementById('filter-date-from').value = '';
    document.getElementById('filter-date-to').value = '';
    document.getElementById('filter-product-type').value = '';
    document.getElementById('filter-result').value = 'all';
    document.getElementById('filter-serial').value = '';
    currentPage = 1;
    refresh();
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const filters = getFilters();
    const dept = getUserDepartment();
    if (dept) filters.department = dept;
    const inspections = getInspections(filters);
    exportCSV(inspections);
  });

  // Compare
  document.getElementById('btn-compare')?.addEventListener('click', () => {
    const ids = Array.from(document.querySelectorAll('.compare-check:checked')).map(cb => cb.dataset.compareId);
    renderCompare(ids);
  });
  document.getElementById('btn-compare-clear')?.addEventListener('click', () => {
    document.querySelectorAll('.compare-check').forEach(cb => { cb.checked = false; });
    updateCompareBar();
    const cc = document.getElementById('compare-container');
    if (cc) cc.innerHTML = '';
  });

  document.getElementById('btn-export-detail')?.addEventListener('click', () => {
    const filters = getFilters();
    const dept = getUserDepartment();
    if (dept) filters.department = dept;
    const inspections = getInspections(filters);
    exportDetailCSV(inspections);
  });
}

function exportCSV(inspections) {
  const headers = ['Дата', 'Шаблон', 'Тип изделия', 'Серийный номер', 'Контракт', 'Поставщик', 'Инспектор', 'Результат'];
  const rows = inspections.map(i => [
    formatDateTime(i.completedAt || i.startedAt),
    i.templateName || '',
    i.productInfo?.productType || '',
    i.productInfo?.serialNumber || '',
    i.productInfo?.contractNumber || '',
    i.productInfo?.supplier || '',
    i.inspectorName || '',
    i.overallResult === 'pass' ? 'ГОДЕН' : i.overallResult === 'fail' ? 'БРАК' : 'В процессе'
  ]);

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\n');

  downloadFile('\uFEFF' + csvContent, 'journal_otk.csv', 'text/csv;charset=utf-8');
}

function exportDetailCSV(inspections) {
  const headers = [
    'Дата', 'Инспектор', 'Тип изделия', 'Серийный №', 'Поставщик', 'Контракт',
    'Секция', 'Параметр', 'Ед.', 'Номинал', 'Допуск+', 'Допуск-', 'Факт', 'Отклонение', 'Результат'
  ];

  const rows = [];
  for (const ins of inspections) {
    for (const sec of (ins.sections || [])) {
      for (const m of (sec.measurements || [])) {
        rows.push([
          formatDateTime(ins.completedAt || ins.startedAt),
          ins.inspectorName || '',
          ins.productInfo?.productType || '',
          ins.productInfo?.serialNumber || '',
          ins.productInfo?.supplier || '',
          ins.productInfo?.contractNumber || '',
          sec.title || '',
          m.name || '',
          m.unit || '',
          m.nominal != null ? m.nominal : '',
          m.tolerancePlus != null ? m.tolerancePlus : '',
          m.toleranceMinus != null ? m.toleranceMinus : '',
          m.actualValue != null ? m.actualValue : '',
          m.deviation != null ? m.deviation : '',
          m.result === 'pass' ? 'ГОДЕН' : m.result === 'fail' ? 'БРАК' : 'ИНФО'
        ]);
      }
    }
  }

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\n');

  downloadFile('\uFEFF' + csvContent, 'otk_detail_export.csv', 'text/csv;charset=utf-8');
}
