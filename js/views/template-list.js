// ===========================================
// template-list.js — Шаблоны с папками и D&D
// ===========================================

import {
  getTemplates, deleteTemplate, duplicateTemplate, saveTemplate,
  getFolders, getFolderById, saveFolder, deleteFolder, getFolderPath,
  getCustomFilterPresets, saveCustomFilterPreset, deleteCustomFilterPreset,
  getTemplateParameterNames
} from '../store.js';
import { formatDate, getCheckTypeName, escapeHtml, debounce, CHECK_TYPES } from '../utils.js';
import { showConfirm, showPrompt } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../router.js';
import { isSuperuser, getUserDepartment } from '../auth.js';

// ===== Module state =====
let currentFolderId = null;  // null = root
let expandedFolders = new Set();
let dragItem = null;  // { type: 'template'|'folder', id }
let ctxMenu = null;

// ===== Filter state =====
let filterState = {
  search: '',
  articleId: '',
  productType: '',
  supplier: '',
  checkType: '',
  active: '',
  paramFilters: []
};
let showParamFilters = false;

// ==================== render ====================
export function render() {
  const _isSuperuser = isSuperuser();
  return `
    <div class="page-header">
      <h1 class="page-header__title">Шаблоны проверок</h1>
      <div class="page-header__actions">
        <a class="btn btn--primary" data-action-create-tpl>+ Создать шаблон</a>
        <button class="btn btn--outline" id="btn-import-csv">&#128194; Импорт CSV</button>
        <input type="file" id="import-csv-input" accept=".csv,.txt" style="display:none;">
      </div>
    </div>
    <div class="template-browser" id="template-browser">
      <div class="template-browser__sidebar" id="tpl-sidebar">
        <div class="template-browser__sidebar-header">
          <span>Папки</span>
          <button class="btn btn--outline btn--sm" id="btn-add-folder" title="Новая папка">+ Папка</button>
        </div>
        <div class="template-browser__tree" id="folder-tree-container"></div>
      </div>
      <div class="template-browser__resizer" id="tpl-resizer"></div>
      <div class="template-browser__content" id="tpl-content">
        <div class="template-browser__toolbar" id="tpl-toolbar"></div>
        <div id="tpl-filters-container"></div>
        <div class="template-browser__list" id="tpl-list-container"></div>
      </div>
      <div class="template-browser__resizer template-browser__resizer--right" id="tpl-resizer-right"></div>
    </div>
  `;
}

// ==================== init ====================
export function init() {
  // Expand folders that contain the current selection
  if (currentFolderId) {
    const path = getFolderPath(currentFolderId);
    path.forEach(f => expandedFolders.add(f.id));
  }

  renderTree();
  renderContent();
  setupGlobalListeners();

  // "Create template" button in page header (outside #template-browser)
  document.querySelectorAll('[data-action-create-tpl]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const hash = currentFolderId ? `/templates/new?folderId=${currentFolderId}` : '/templates/new';
      navigate(hash);
    });
  });

  // CSV Import
  document.getElementById('btn-import-csv')?.addEventListener('click', () => {
    document.getElementById('import-csv-input')?.click();
  });
  document.getElementById('import-csv-input')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target.result;
        const lines = text.split('\n').map(l => l.trim()).filter(l => l);
        if (lines.length < 2) { showToast('CSV пуст или нет данных', 'error'); return; }
        // Parse header
        const headers = lines[0].split(';').map(h => h.replace(/"/g, '').trim().toLowerCase());
        const nameIdx = headers.findIndex(h => h.includes('назван') || h === 'name');
        const typeIdx = headers.findIndex(h => h.includes('тип') || h === 'producttype');
        const artIdx = headers.findIndex(h => h.includes('артикул') || h === 'articleid');
        const suppIdx = headers.findIndex(h => h.includes('поставщик') || h === 'supplier');
        if (nameIdx === -1) { showToast('Столбец "Название" не найден', 'error'); return; }

        const dept = getUserDepartment() || 'otk';
        let imported = 0;
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(';').map(c => c.replace(/"/g, '').trim());
          const name = cols[nameIdx];
          if (!name) continue;
          saveTemplate({
            name,
            productType: typeIdx >= 0 ? cols[typeIdx] || '' : '',
            articleId: artIdx >= 0 ? cols[artIdx] || '' : '',
            supplier: suppIdx >= 0 ? cols[suppIdx] || '' : '',
            department: dept,
            folderId: currentFolderId,
            sections: [],
            active: true
          });
          imported++;
        }
        showToast(`Импортировано: ${imported} шаблонов`, 'success');
        renderContent();
      } catch (err) {
        showToast('Ошибка парсинга CSV', 'error');
      }
    };
    reader.readAsText(file);
  });

  // Sidebar resizer
  initSidebarResizer();
}

function initSidebarResizer() {
  const sidebar = document.getElementById('tpl-sidebar');
  const content = document.getElementById('tpl-content');
  const resizerL = document.getElementById('tpl-resizer');
  const resizerR = document.getElementById('tpl-resizer-right');
  const browser = document.querySelector('.template-browser');
  if (!sidebar || !content || !browser) return;

  function getAvailable() {
    return browser.getBoundingClientRect().width - 20; // 20 = resizers
  }

  // Left resizer
  if (resizerL) {
    let startX, startW;
    resizerL.addEventListener('mousedown', (e) => {
      e.preventDefault();
      startX = e.clientX;
      startW = sidebar.getBoundingClientRect().width;
      resizerL.classList.add('template-browser__resizer--active');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const onMove = (ev) => {
        const contentW = content.getBoundingClientRect().width;
        const maxSidebar = Math.min(500, startW + contentW - 300);
        const newW = Math.max(120, Math.min(maxSidebar, startW + (ev.clientX - startX)));
        sidebar.style.width = newW + 'px';
        sidebar.style.minWidth = newW + 'px';
      };
      const onUp = () => {
        resizerL.classList.remove('template-browser__resizer--active');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  // Right resizer — controls browser container width
  if (resizerR) {
    let startX, startW;
    resizerR.addEventListener('mousedown', (e) => {
      e.preventDefault();
      startX = e.clientX;
      startW = browser.getBoundingClientRect().width;
      resizerR.classList.add('template-browser__resizer--active');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const onMove = (ev) => {
        const sidebarW = sidebar.getBoundingClientRect().width;
        const minBrowser = sidebarW + 300 + 20;
        const newW = Math.max(minBrowser, startW + (ev.clientX - startX));
        browser.style.width = newW + 'px';
      };
      const onUp = () => {
        resizerR.classList.remove('template-browser__resizer--active');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }
}

// ==================== Folder Tree ====================

function getDeptFilter() {
  // Templates and folders are shared across all departments
  return {};
}

function renderTree() {
  const container = document.getElementById('folder-tree-container');
  if (!container) return;

  const allFolders = getFolders(undefined, getDeptFilter());
  const allTemplates = getTemplates(getDeptFilter());

  // Count templates per folder (including root)
  const countMap = {};
  allTemplates.forEach(t => {
    const fid = t.folderId || '__root__';
    countMap[fid] = (countMap[fid] || 0) + 1;
  });
  const totalCount = allTemplates.length;

  // Build tree HTML
  const rootActive = currentFolderId === null ? ' folder-item__row--active' : '';
  let html = `
    <ul class="folder-tree">
      <li class="folder-item">
        <div class="folder-item__row${rootActive}" data-folder-id="__root__"
             data-drop-folder="__root__">
          <span class="folder-item__toggle folder-item__toggle--empty">&#9654;</span>
          <span class="folder-item__icon">&#128194;</span>
          <span class="folder-item__name">Все шаблоны</span>
          <span class="folder-item__count">${totalCount}</span>
        </div>
      </li>
      ${buildTreeLevel(null, allFolders, countMap)}
    </ul>
  `;
  container.innerHTML = html;
}

function buildTreeLevel(parentId, allFolders, countMap) {
  const children = allFolders.filter(f => (f.parentId || null) === (parentId || null));
  if (children.length === 0) return '';

  return children.map(folder => {
    const hasChildren = allFolders.some(f => f.parentId === folder.id);
    const isExpanded = expandedFolders.has(folder.id);
    const isActive = currentFolderId === folder.id;
    const count = countMap[folder.id] || 0;

    const toggleClass = hasChildren
      ? (isExpanded ? ' folder-item__toggle--expanded' : '')
      : ' folder-item__toggle--empty';

    const activeClass = isActive ? ' folder-item__row--active' : '';

    const childrenHtml = hasChildren && isExpanded
      ? `<ul class="folder-tree">${buildTreeLevel(folder.id, allFolders, countMap)}</ul>`
      : '';

    return `
      <li class="folder-item">
        <div class="folder-item__row${activeClass}" data-folder-id="${folder.id}"
             data-drop-folder="${folder.id}" draggable="true" data-drag-type="folder" data-drag-id="${folder.id}">
          <span class="folder-item__toggle${toggleClass}" data-toggle-folder="${folder.id}">&#9654;</span>
          <span class="folder-item__icon">&#128193;</span>
          <span class="folder-item__name">${escapeHtml(folder.name)}</span>
          <span class="folder-item__count">${count}</span>
          <span class="folder-item__actions">
            <button class="folder-item__action-btn" data-ctx-folder="${folder.id}" title="Действия">&#8943;</button>
          </span>
        </div>
        ${childrenHtml}
      </li>
    `;
  }).join('');
}

// ==================== Content (breadcrumb + table) ====================

function renderContent() {
  renderToolbar();
  renderFilters();
  renderList();
  setupFilterListeners();
}

function renderToolbar() {
  const toolbar = document.getElementById('tpl-toolbar');
  if (!toolbar) return;

  // Breadcrumb
  const path = currentFolderId ? getFolderPath(currentFolderId) : [];
  let breadcrumbHtml = `<ul class="breadcrumb">
    <li class="breadcrumb__item">
      <a class="breadcrumb__link" data-nav-folder="__root__">Все шаблоны</a>
    </li>`;

  path.forEach((f, i) => {
    const isLast = i === path.length - 1;
    breadcrumbHtml += `
      <li class="breadcrumb__item">
        <span class="breadcrumb__sep">&#9654;</span>
        ${isLast
          ? `<span>${escapeHtml(f.name)}</span>`
          : `<a class="breadcrumb__link" data-nav-folder="${f.id}">${escapeHtml(f.name)}</a>`
        }
      </li>`;
  });
  breadcrumbHtml += '</ul>';

  toolbar.innerHTML = `
    ${breadcrumbHtml}
    <button class="btn btn--outline btn--sm" id="btn-add-folder-content" title="Новая папка здесь">+ Папка</button>
  `;
}

function hasActiveFilters() {
  return filterState.search || filterState.articleId || filterState.productType
    || filterState.supplier || filterState.checkType
    || filterState.active || filterState.paramFilters.length > 0;
}

function renderList() {
  const container = document.getElementById('tpl-list-container');
  if (!container) return;

  // Sub-folders in current folder
  const subFolders = hasActiveFilters() ? [] : getFolders(currentFolderId, getDeptFilter());

  // Build filter object with department scoping
  const filters = { ...getDeptFilter() };
  if (hasActiveFilters() && currentFolderId === null) {
    // Global search across all folders from root
  } else {
    filters.folderId = currentFolderId;
  }
  if (filterState.search) filters.search = filterState.search;
  if (filterState.articleId) filters.articleId = filterState.articleId;
  if (filterState.productType) filters.productType = filterState.productType;
  if (filterState.supplier) filters.supplier = filterState.supplier;
  if (filterState.checkType) filters.checkType = filterState.checkType;
  if (filterState.active !== '') filters.active = filterState.active === 'true';
  const validPF = filterState.paramFilters.filter(pf => pf.paramName && pf.value !== '');
  if (validPF.length > 0) filters.paramFilters = validPF;

  const templates = getTemplates(filters);

  if (subFolders.length === 0 && templates.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">&#128193;</div>
        <div class="empty-state__text">${currentFolderId ? 'Папка пуста' : 'Шаблонов пока нет'}</div>
        <a class="btn btn--primary" data-action-create-tpl>+ Создать шаблон</a>
      </div>
    `;
    return;
  }

  // Build table
  const folderRows = subFolders.map(f => {
    const tplCount = getTemplates({ folderId: f.id, ...getDeptFilter() }).length;
    return `
      <tr class="tpl-folder-row drag-row" data-folder-click="${f.id}"
          draggable="true" data-drag-type="folder" data-drag-id="${f.id}"
          data-drop-folder="${f.id}">
        <td></td>
        <td class="drag-handle" data-drag-grip="true">&#8942;&#8942;</td>
        <td><strong>&#128193; ${escapeHtml(f.name)}</strong></td>
        <td colspan="5">${tplCount} шаблон(ов)</td>
        <td></td>
        <td>
          <div class="table__actions">
            <button class="btn btn--ghost btn--sm" data-ctx-folder="${f.id}" title="Действия">&#8943;</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const _isSuperuser = isSuperuser();
  const templateRows = templates.map(t => {
    const checks = (t.sections || []).map(s =>
      `<span class="badge badge--info">${getCheckTypeName(s.checkType)}</span>`
    ).join(' ');
    const deptBadge = t.department === 'ved' ? ' <span class="badge badge--neutral" style="background:#F3E8FF;color:#7C3AED;font-size:0.65em;">ВЭД</span>' : '';

    return `
      <tr class="drag-row" draggable="true" data-drag-type="template" data-drag-id="${t.id}">
        <td><input type="checkbox" class="bulk-check" data-bulk-id="${t.id}"></td>
        <td class="drag-handle" data-drag-grip="true">&#8942;&#8942;</td>
        <td><strong>${escapeHtml(t.name)}</strong>${deptBadge}</td>
        <td>${escapeHtml(t.articleId || '')}</td>
        <td>${escapeHtml(t.productType)}</td>
        <td>${escapeHtml(t.supplier || '')}</td>
        <td>${checks}</td>
        <td>v${t.version || 1}</td>
        <td>
          ${t.active !== false
            ? '<span class="badge badge--pass">Активен</span>'
            : '<span class="badge badge--neutral">Неактивен</span>'}
        </td>
        <td>
          <div class="row-menu">
            <button class="row-menu__trigger" data-row-menu-toggle title="Действия">&#8942;</button>
            <div class="row-menu__dropdown" style="display:none;">
              <button class="row-menu__item" data-action="edit" data-id="${t.id}">&#9998; Редактировать</button>
              <button class="row-menu__item" data-action="duplicate" data-id="${t.id}">&#128203; Дублировать</button>
              <button class="row-menu__item row-menu__item--danger" data-action="delete" data-id="${t.id}" data-name="${escapeHtml(t.name)}">&#128465; Удалить</button>
            </div>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div id="bulk-actions-bar" style="display:none; padding:8px 12px; background:var(--color-primary-bg); border-radius:var(--border-radius-sm); margin-bottom:8px; align-items:center; gap:8px;">
      <span id="bulk-count" style="font-size:0.85rem; font-weight:500;"></span>
      <button class="btn btn--danger btn--sm" id="btn-bulk-delete">&#128465; Удалить выбранные</button>
      <button class="btn btn--outline btn--sm" id="btn-bulk-toggle">&#128260; Вкл/Выкл</button>
      <button class="btn btn--ghost btn--sm" id="btn-bulk-clear">Снять выбор</button>
    </div>
    <div class="table-wrap">
      <table class="table" id="templates-table">
        <colgroup>
          <col style="width:28px;">
          <col style="width:32px;">
          <col style="width:20%;">
          <col style="width:10%;">
          <col style="width:12%;">
          <col style="width:14%;">
          <col style="width:14%;">
          <col style="width:6%;">
          <col style="width:8%;">
          <col style="width:44px;">
        </colgroup>
        <thead>
          <tr>
            <th><input type="checkbox" id="bulk-check-all" title="Выбрать все"></th>
            <th></th>
            <th>Название</th>
            <th>Артикул</th>
            <th>Тип изделия</th>
            <th>Поставщик</th>
            <th>Типы проверок</th>
            <th>Версия</th>
            <th>Статус</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>${folderRows}${templateRows}</tbody>
      </table>
    </div>
  `;
}

// ==================== Filters ====================

function renderFilters() {
  const container = document.getElementById('tpl-filters-container');
  if (!container) return;

  const presets = getCustomFilterPresets();
  const allTemplates = getTemplates();
  const productTypes = [...new Set(allTemplates.map(t => t.productType).filter(Boolean))];
  const suppliers = [...new Set(allTemplates.map(t => t.supplier).filter(Boolean))];

  let html = `
    <div class="filters-bar" id="tpl-filters-bar" style="align-items:flex-end; flex-wrap:wrap;">
      <div class="form-group" style="margin:0; flex:1; min-width:140px;">
        <label class="form-group__label" style="font-size:0.7rem;">Поиск</label>
        <input class="form-input form-input--sm" id="filter-search"
               placeholder="По названию..." value="${escapeHtml(filterState.search)}">
      </div>
      <div class="form-group" style="margin:0; min-width:100px;">
        <label class="form-group__label" style="font-size:0.7rem;">Артикул</label>
        <input class="form-input form-input--sm" id="filter-article"
               placeholder="Все" value="${escapeHtml(filterState.articleId)}">
      </div>
      <div class="form-group" style="margin:0; min-width:120px;">
        <label class="form-group__label" style="font-size:0.7rem;">Тип изделия</label>
        <input class="form-input form-input--sm" id="filter-product"
               placeholder="Все" list="filter-pt-list" value="${escapeHtml(filterState.productType)}">
        <datalist id="filter-pt-list">
          ${productTypes.map(pt => `<option value="${escapeHtml(pt)}">`).join('')}
        </datalist>
      </div>
      <div class="form-group" style="margin:0; min-width:120px;">
        <label class="form-group__label" style="font-size:0.7rem;">Поставщик</label>
        <input class="form-input form-input--sm" id="filter-supplier"
               placeholder="Все" list="filter-sup-list" value="${escapeHtml(filterState.supplier)}">
        <datalist id="filter-sup-list">
          ${suppliers.map(s => `<option value="${escapeHtml(s)}">`).join('')}
        </datalist>
      </div>
      <div class="form-group" style="margin:0; min-width:120px;">
        <label class="form-group__label" style="font-size:0.7rem;">Тип проверки</label>
        <select class="form-input form-input--sm" id="filter-checktype">
          <option value="">Все</option>
          ${CHECK_TYPES.map(ct => `<option value="${ct.id}" ${filterState.checkType === ct.id ? 'selected' : ''}>${ct.name}</option>`).join('')}
        </select>
      </div>
      <div class="form-group" style="margin:0; min-width:90px;">
        <label class="form-group__label" style="font-size:0.7rem;">Статус</label>
        <select class="form-input form-input--sm" id="filter-status">
          <option value="">Все</option>
          <option value="true" ${filterState.active === 'true' ? 'selected' : ''}>Активен</option>
          <option value="false" ${filterState.active === 'false' ? 'selected' : ''}>Неактивен</option>
        </select>
      </div>
      <button class="btn btn--ghost btn--sm" id="btn-filter-reset" title="Сбросить фильтры">&#10060;</button>
      <div class="filters-bar__sep"></div>
      <button class="btn btn--outline btn--sm" id="btn-param-toggle"
              title="Фильтры по параметрам" style="white-space:nowrap;">&#9881; Параметры${filterState.paramFilters.length ? ' (' + filterState.paramFilters.length + ')' : ''}</button>
      ${presets.length > 0 ? `
        <select class="form-input form-input--sm" id="filter-preset-select" style="min-width:130px;">
          <option value="">-- Мои фильтры --</option>
          ${presets.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}
        </select>
      ` : ''}
    </div>
    <div class="filters-bar filters-bar--param ${showParamFilters ? '' : 'filters-bar--hidden'}" id="tpl-param-filters">
      <div class="param-filters__header">
        <span class="param-filters__title">Фильтры по параметрам шаблона</span>
        <button class="btn btn--outline btn--sm" id="btn-add-param-filter">+ Условие</button>
      </div>
      <div class="param-filters__rows" id="param-filter-rows">
        ${renderParamFilterRows()}
      </div>
      <div class="param-filters__presets">
        <div class="param-filters__preset-actions">
          <button class="btn btn--outline btn--sm" id="btn-save-preset">&#128190; Сохранить фильтр</button>
          ${presets.length > 0 ? `
            <button class="btn btn--ghost btn--sm" id="btn-delete-preset" style="color:var(--color-fail);">Удалить выбранный</button>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  container.innerHTML = html;
}

function buildGroupedParamOptions(selectedValue) {
  // Collect all real parameter names from templates, grouped by checkType
  const allTemplates = getTemplates();
  const byCheckType = {};  // checkTypeId → Set of param names
  const allUsedNames = new Set();

  allTemplates.forEach(t => {
    (t.sections || []).forEach(s => {
      const ctId = s.checkType || '_other';
      if (!byCheckType[ctId]) byCheckType[ctId] = new Set();
      (s.parameters || []).forEach(p => {
        if (p.name) {
          byCheckType[ctId].add(p.name);
          allUsedNames.add(p.name);
        }
      });
    });
  });

  // Also add default params from CHECK_TYPES that may not exist in templates yet
  CHECK_TYPES.forEach(ct => {
    if (!byCheckType[ct.id]) byCheckType[ct.id] = new Set();
    (ct.defaultParams || []).forEach(dp => {
      if (dp.name) byCheckType[ct.id].add(dp.name);
    });
  });

  // Build optgroups following CHECK_TYPES order
  let html = '<option value="">-- Параметр --</option>';
  const usedInGroups = new Set();

  CHECK_TYPES.forEach(ct => {
    const paramSet = byCheckType[ct.id];
    if (!paramSet || paramSet.size === 0) return;
    const sorted = Array.from(paramSet).sort();
    sorted.forEach(n => usedInGroups.add(n));
    html += `<optgroup label="${escapeHtml(ct.icon + ' ' + ct.name)}">`;
    sorted.forEach(n => {
      html += `<option value="${escapeHtml(n)}" ${selectedValue === n ? 'selected' : ''}>${escapeHtml(n)}</option>`;
    });
    html += '</optgroup>';
  });

  // "Other" group for params not in any known check type
  const otherParams = [];
  allUsedNames.forEach(n => {
    if (!usedInGroups.has(n)) otherParams.push(n);
  });
  if (byCheckType['_other']) {
    byCheckType['_other'].forEach(n => {
      if (!usedInGroups.has(n) && !otherParams.includes(n)) otherParams.push(n);
    });
  }
  if (otherParams.length > 0) {
    otherParams.sort();
    html += '<optgroup label="📋 Другие параметры">';
    otherParams.forEach(n => {
      html += `<option value="${escapeHtml(n)}" ${selectedValue === n ? 'selected' : ''}>${escapeHtml(n)}</option>`;
    });
    html += '</optgroup>';
  }

  return html;
}

function getOperatorsForParam(paramName) {
  // Find the parameter definition to determine its inputType
  let inputType = 'number'; // default
  for (const ct of CHECK_TYPES) {
    const dp = (ct.defaultParams || []).find(p => p.name === paramName);
    if (dp) { inputType = dp.inputType; break; }
  }
  // Also search actual templates for custom params
  if (inputType === 'number' && paramName) {
    const allTemplates = getTemplates();
    for (const t of allTemplates) {
      for (const s of (t.sections || [])) {
        const p = (s.parameters || []).find(p => p.name === paramName);
        if (p) { inputType = p.inputType; break; }
      }
      if (inputType !== 'number') break;
    }
  }

  if (inputType === 'boolean') {
    return [
      { value: 'eq', label: '=' }
    ];
  }
  if (inputType === 'select' || inputType === 'text') {
    return [
      { value: 'eq', label: '=' },
      { value: 'contains', label: 'содержит' }
    ];
  }
  // number
  return [
    { value: 'eq', label: '=' },
    { value: 'gte', label: '≥' },
    { value: 'lte', label: '≤' },
    { value: 'contains', label: 'содержит' }
  ];
}

function renderParamFilterRows() {
  if (filterState.paramFilters.length === 0) {
    return '<div class="param-filters__empty">Нет условий. Нажмите "+ Условие" для добавления.</div>';
  }
  return filterState.paramFilters.map((pf, idx) => {
    const operators = getOperatorsForParam(pf.paramName);
    return `
    <div class="param-filter-row" data-pf-idx="${idx}">
      <select class="form-input form-input--sm param-filter__name" data-idx="${idx}">
        ${buildGroupedParamOptions(pf.paramName)}
      </select>
      <select class="form-input form-input--sm param-filter__op" data-idx="${idx}">
        ${operators.map(op =>
          `<option value="${op.value}" ${pf.operator === op.value ? 'selected' : ''}>${escapeHtml(op.label)}</option>`
        ).join('')}
      </select>
      <input class="form-input form-input--sm param-filter__val" data-idx="${idx}"
             placeholder="Значение" value="${escapeHtml(String(pf.value || ''))}">
      <button class="btn btn--ghost btn--sm param-filter__rm" data-idx="${idx}"
              style="color:var(--color-fail);" title="Удалить условие">&times;</button>
    </div>
  `;
  }).join('');
}

function collectFilterState() {
  filterState.search = document.getElementById('filter-search')?.value || '';
  filterState.articleId = document.getElementById('filter-article')?.value || '';
  filterState.productType = document.getElementById('filter-product')?.value || '';
  filterState.supplier = document.getElementById('filter-supplier')?.value || '';
  filterState.checkType = document.getElementById('filter-checktype')?.value || '';
  filterState.active = document.getElementById('filter-status')?.value || '';

  document.querySelectorAll('.param-filter-row').forEach((row) => {
    const idx = parseInt(row.dataset.pfIdx);
    if (filterState.paramFilters[idx]) {
      filterState.paramFilters[idx].paramName = row.querySelector('.param-filter__name')?.value || '';
      filterState.paramFilters[idx].operator = row.querySelector('.param-filter__op')?.value || 'eq';
      filterState.paramFilters[idx].value = row.querySelector('.param-filter__val')?.value || '';
    }
  });
}

function applyFilters() {
  collectFilterState();
  renderList();
}

const debouncedApply = debounce(() => applyFilters(), 300);

function setupFilterListeners() {
  // Text inputs — debounced
  document.getElementById('filter-search')?.addEventListener('input', debouncedApply);
  document.getElementById('filter-article')?.addEventListener('input', debouncedApply);
  document.getElementById('filter-product')?.addEventListener('input', debouncedApply);
  document.getElementById('filter-supplier')?.addEventListener('input', debouncedApply);

  // Select changes — immediate
  document.getElementById('filter-checktype')?.addEventListener('change', applyFilters);
  document.getElementById('filter-status')?.addEventListener('change', applyFilters);

  // Reset button
  document.getElementById('btn-filter-reset')?.addEventListener('click', () => {
    filterState = { search: '', articleId: '', productType: '', supplier: '', checkType: '', active: '', paramFilters: [] };
    showParamFilters = false;
    renderFilters();
    renderList();
    setupFilterListeners();
  });

  // Toggle param filters
  document.getElementById('btn-param-toggle')?.addEventListener('click', () => {
    showParamFilters = !showParamFilters;
    const panel = document.getElementById('tpl-param-filters');
    if (panel) panel.classList.toggle('filters-bar--hidden', !showParamFilters);
  });

  // Add param filter condition
  document.getElementById('btn-add-param-filter')?.addEventListener('click', () => {
    collectFilterState();
    filterState.paramFilters.push({ paramName: '', operator: 'eq', value: '' });
    renderFilters();
    setupFilterListeners();
  });

  // Remove param filter rows
  document.querySelectorAll('.param-filter__rm').forEach(btn => {
    btn.addEventListener('click', () => {
      collectFilterState();
      const idx = parseInt(btn.dataset.idx);
      filterState.paramFilters.splice(idx, 1);
      renderFilters();
      renderList();
      setupFilterListeners();
    });
  });

  // Param filter name change → update operators + apply
  document.querySelectorAll('.param-filter__name').forEach(el => {
    el.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.idx);
      const paramName = e.target.value;
      // Update operator select for this row based on param type
      const opSelect = document.querySelector(`.param-filter__op[data-idx="${idx}"]`);
      if (opSelect) {
        const operators = getOperatorsForParam(paramName);
        opSelect.innerHTML = operators.map(op =>
          `<option value="${op.value}">${escapeHtml(op.label)}</option>`
        ).join('');
      }
      applyFilters();
    });
  });
  document.querySelectorAll('.param-filter__op').forEach(el => {
    el.addEventListener('change', applyFilters);
  });
  document.querySelectorAll('.param-filter__val').forEach(el => {
    el.addEventListener('input', debouncedApply);
  });

  // Save preset
  document.getElementById('btn-save-preset')?.addEventListener('click', () => {
    collectFilterState();
    showPrompt('Сохранить фильтр', '', (name) => {
      saveCustomFilterPreset({
        name,
        filters: JSON.parse(JSON.stringify(filterState))
      });
      showToast('Фильтр сохранён', 'success');
      renderFilters();
      setupFilterListeners();
    });
  });

  // Load preset from select
  document.getElementById('filter-preset-select')?.addEventListener('change', (e) => {
    if (!e.target.value) return;
    const preset = getCustomFilterPresets().find(p => p.id === e.target.value);
    if (!preset) return;
    filterState = JSON.parse(JSON.stringify(preset.filters));
    if (filterState.paramFilters.length > 0) showParamFilters = true;
    renderFilters();
    renderList();
    setupFilterListeners();
    showToast(`Фильтр "${preset.name}" загружен`, 'info');
  });

  // Delete preset
  document.getElementById('btn-delete-preset')?.addEventListener('click', () => {
    const selectEl = document.getElementById('filter-preset-select');
    if (!selectEl || !selectEl.value) {
      showToast('Выберите фильтр для удаления', 'error');
      return;
    }
    const preset = getCustomFilterPresets().find(p => p.id === selectEl.value);
    deleteCustomFilterPreset(selectEl.value);
    showToast(`Фильтр "${preset?.name}" удалён`, 'success');
    renderFilters();
    setupFilterListeners();
  });
}

// ==================== Event Listeners ====================

function setupGlobalListeners() {
  const browser = document.getElementById('template-browser');
  if (!browser) return;

  // --- Folder tree clicks ---
  browser.addEventListener('click', (e) => {
    // Close context menu on any click
    closeCtxMenu();

    // Toggle folder expand
    const toggleEl = e.target.closest('[data-toggle-folder]');
    if (toggleEl) {
      e.stopPropagation();
      const fid = toggleEl.dataset.toggleFolder;
      if (expandedFolders.has(fid)) expandedFolders.delete(fid);
      else expandedFolders.add(fid);
      renderTree();
      return;
    }

    // Navigate folder (tree sidebar)
    const folderRow = e.target.closest('[data-folder-id]');
    if (folderRow && !e.target.closest('[data-ctx-folder]') && !e.target.closest('[data-action]')) {
      const fid = folderRow.dataset.folderId;
      currentFolderId = fid === '__root__' ? null : fid;
      if (currentFolderId) expandedFolders.add(currentFolderId);
      renderTree();
      renderContent();
      return;
    }

    // Navigate folder (content area double-click-like single click on folder rows)
    const folderClickRow = e.target.closest('[data-folder-click]');
    if (folderClickRow && !e.target.closest('[data-ctx-folder]') && !e.target.closest('[data-drag-grip]')) {
      const fid = folderClickRow.dataset.folderClick;
      currentFolderId = fid;
      expandedFolders.add(fid);
      renderTree();
      renderContent();
      return;
    }

    // Breadcrumb navigation
    const navLink = e.target.closest('[data-nav-folder]');
    if (navLink) {
      const fid = navLink.dataset.navFolder;
      currentFolderId = fid === '__root__' ? null : fid;
      renderTree();
      renderContent();
      return;
    }

    // Context menu button
    const ctxBtn = e.target.closest('[data-ctx-folder]');
    if (ctxBtn) {
      e.stopPropagation();
      const fid = ctxBtn.dataset.ctxFolder;
      // Use the parent row's rect since the button may have been hidden
      const row = ctxBtn.closest('.folder-item__row') || ctxBtn.closest('tr');
      const rect = row ? row.getBoundingClientRect() : ctxBtn.getBoundingClientRect();
      showCtxMenu(fid, rect.right, rect.bottom);
      return;
    }

    // Create template (with current folder context)
    if (e.target.closest('[data-action-create-tpl]')) {
      const hash = currentFolderId ? `/templates/new?folderId=${currentFolderId}` : '/templates/new';
      navigate(hash);
      return;
    }

    // Template actions
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;
      handleTemplateAction(action, id, actionBtn.dataset.name);
      return;
    }

    // Add folder buttons
    if (e.target.closest('#btn-add-folder') || e.target.closest('#btn-add-folder-content')) {
      addNewFolder();
      return;
    }
  });

  // --- Bulk operations ---
  function updateBulkBar() {
    const checked = document.querySelectorAll('.bulk-check:checked');
    const bar = document.getElementById('bulk-actions-bar');
    const countEl = document.getElementById('bulk-count');
    if (bar && countEl) {
      if (checked.length > 0) {
        bar.style.display = 'flex';
        countEl.textContent = `Выбрано: ${checked.length}`;
      } else {
        bar.style.display = 'none';
      }
    }
  }

  browser.addEventListener('change', (e) => {
    if (e.target.id === 'bulk-check-all') {
      const state = e.target.checked;
      document.querySelectorAll('.bulk-check').forEach(cb => { cb.checked = state; });
    }
    if (e.target.classList.contains('bulk-check') || e.target.id === 'bulk-check-all') {
      updateBulkBar();
    }
  });

  document.getElementById('btn-bulk-delete')?.addEventListener('click', () => {
    const ids = Array.from(document.querySelectorAll('.bulk-check:checked')).map(cb => cb.dataset.bulkId);
    if (ids.length === 0) return;
    showConfirm('Массовое удаление', `Удалить ${ids.length} шаблонов?`, () => {
      ids.forEach(id => deleteTemplate(id));
      showToast(`Удалено: ${ids.length} шаблонов`, 'success');
      renderContent();
      renderTree();
    });
  });

  document.getElementById('btn-bulk-toggle')?.addEventListener('click', () => {
    const ids = Array.from(document.querySelectorAll('.bulk-check:checked')).map(cb => cb.dataset.bulkId);
    if (ids.length === 0) return;
    const templates = getTemplates();
    ids.forEach(id => {
      const t = templates.find(tpl => tpl.id === id);
      if (t) { t.active = !t.active; saveTemplate(t); }
    });
    showToast(`Переключено: ${ids.length} шаблонов`, 'success');
    renderContent();
  });

  document.getElementById('btn-bulk-clear')?.addEventListener('click', () => {
    document.querySelectorAll('.bulk-check').forEach(cb => { cb.checked = false; });
    const allCheck = document.getElementById('bulk-check-all');
    if (allCheck) allCheck.checked = false;
    updateBulkBar();
  });

  // --- Drag & Drop ---
  setupDragAndDrop(browser);

  // Close context menu on outside click
  document.addEventListener('click', () => closeCtxMenu());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCtxMenu();
  });
}

// ==================== Template Actions ====================

function handleTemplateAction(action, id, name) {
  if (action === 'edit') {
    navigate(`/templates/edit/${id}`);
  } else if (action === 'duplicate') {
    const dup = duplicateTemplate(id);
    if (dup) {
      showToast('Шаблон дублирован', 'success');
      renderContent();
      renderTree();
    }
  } else if (action === 'delete') {
    showConfirm('Удаление шаблона', `Удалить шаблон "${name}"?`, () => {
      deleteTemplate(id);
      showToast('Шаблон удалён', 'success');
      renderContent();
      renderTree();
    });
  }
}

// ==================== Folder CRUD ====================

function addNewFolder() {
  showPrompt('Новая папка', '', (name) => {
    const siblings = getFolders(currentFolderId, getDeptFilter());
    const maxSort = siblings.reduce((max, f) => Math.max(max, f.sortOrder || 0), 0);

    // Inherit department from parent folder or use current user's department
    const parentFolder = currentFolderId ? getFolderById(currentFolderId) : null;
    const dept = parentFolder?.department || getUserDepartment() || 'otk';

    saveFolder({
      name,
      parentId: currentFolderId,
      sortOrder: maxSort + 1,
      department: dept
    });

    if (currentFolderId) expandedFolders.add(currentFolderId);
    showToast('Папка создана', 'success');
    renderTree();
    renderContent();
  });
}

function renameFolder(folderId) {
  const folder = getFolderById(folderId);
  if (!folder) return;

  showPrompt('Переименовать папку', folder.name, (name) => {
    if (name === folder.name) return;
    folder.name = name;
    saveFolder(folder);
    showToast('Папка переименована', 'success');
    renderTree();
    renderContent();
  });
}

function removeFolder(folderId) {
  const folder = getFolderById(folderId);
  if (!folder) return;

  showConfirm('Удаление папки', `Удалить папку "${folder.name}"? Шаблоны и подпапки будут перемещены на уровень выше.`, () => {
    if (currentFolderId === folderId) {
      currentFolderId = folder.parentId || null;
    }
    deleteFolder(folderId);
    expandedFolders.delete(folderId);
    showToast('Папка удалена', 'success');
    renderTree();
    renderContent();
  });
}

function addSubFolder(parentId) {
  showPrompt('Новая подпапка', '', (name) => {
    const siblings = getFolders(parentId, getDeptFilter());
    const maxSort = siblings.reduce((max, f) => Math.max(max, f.sortOrder || 0), 0);

    // Inherit department from parent folder
    const parentFolder = getFolderById(parentId);
    const dept = parentFolder?.department || getUserDepartment() || 'otk';

    saveFolder({
      name,
      parentId: parentId,
      sortOrder: maxSort + 1,
      department: dept
    });

    expandedFolders.add(parentId);
    showToast('Подпапка создана', 'success');
    renderTree();
    renderContent();
  });
}

// ==================== Context Menu ====================

function showCtxMenu(folderId, x, y) {
  closeCtxMenu();

  const menu = document.createElement('div');
  menu.className = 'folder-ctx-menu';
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  menu.innerHTML = `
    <button class="folder-ctx-menu__item" data-ctx-action="rename">&#9998; Переименовать</button>
    <button class="folder-ctx-menu__item" data-ctx-action="subfolder">&#128193; Создать подпапку</button>
    <button class="folder-ctx-menu__item folder-ctx-menu__item--danger" data-ctx-action="delete">&#128465; Удалить</button>
  `;

  menu.addEventListener('click', (e) => {
    const action = e.target.closest('[data-ctx-action]')?.dataset.ctxAction;
    if (!action) return;
    closeCtxMenu();
    if (action === 'rename') renameFolder(folderId);
    else if (action === 'subfolder') addSubFolder(folderId);
    else if (action === 'delete') removeFolder(folderId);
  });

  // Prevent immediate close
  menu.addEventListener('click', (e) => e.stopPropagation());

  document.body.appendChild(menu);
  ctxMenu = menu;

  // Adjust if off-screen
  const rect = menu.getBoundingClientRect();
  if (rect.right > window.innerWidth) {
    menu.style.left = `${window.innerWidth - rect.width - 8}px`;
  }
  if (rect.bottom > window.innerHeight) {
    menu.style.top = `${y - rect.height}px`;
  }
}

function closeCtxMenu() {
  if (ctxMenu) {
    ctxMenu.remove();
    ctxMenu = null;
  }
}

// ==================== Drag & Drop ====================

function setupDragAndDrop(browser) {
  // --- Drag Start ---
  browser.addEventListener('dragstart', (e) => {
    const row = e.target.closest('[data-drag-type]');
    if (!row) return;

    // Only allow drag from grip or the row itself
    dragItem = {
      type: row.dataset.dragType,
      id: row.dataset.dragId
    };

    row.classList.add('drag-row--dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify(dragItem));
  });

  // --- Drag Over (content table rows) ---
  browser.addEventListener('dragover', (e) => {
    if (!dragItem) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    // Clear all drop indicators
    clearDropIndicators();

    // Check if over a folder drop target (tree sidebar)
    const folderTarget = e.target.closest('[data-drop-folder]');
    if (folderTarget) {
      // Don't allow dropping folder onto itself
      if (dragItem.type === 'folder' && dragItem.id === folderTarget.dataset.dropFolder) return;
      folderTarget.classList.add('folder-item__row--drop-target');
      return;
    }

    // Check if over a table row (content area)
    const row = e.target.closest('tr.drag-row');
    if (row && row.dataset.dragId !== dragItem.id) {
      const rect = row.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;

      // If it's a folder row, center zone = drop into
      if (row.dataset.dragType === 'folder') {
        const zoneSize = rect.height * 0.3;
        if (e.clientY < rect.top + zoneSize) {
          row.classList.add('drag-row--drop-above');
        } else if (e.clientY > rect.bottom - zoneSize) {
          row.classList.add('drag-row--drop-below');
        } else {
          row.classList.add('drag-row--drop-into');
        }
      } else {
        // Template row — only above/below
        if (e.clientY < midY) {
          row.classList.add('drag-row--drop-above');
        } else {
          row.classList.add('drag-row--drop-below');
        }
      }
    }
  });

  // --- Drag Leave ---
  browser.addEventListener('dragleave', (e) => {
    const target = e.target.closest('[data-drop-folder]');
    if (target) target.classList.remove('folder-item__row--drop-target');
  });

  // --- Drop ---
  browser.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!dragItem) return;

    // Drop on folder in tree sidebar
    const folderTarget = e.target.closest('[data-drop-folder]');
    if (folderTarget) {
      const targetFolderId = folderTarget.dataset.dropFolder === '__root__' ? null : folderTarget.dataset.dropFolder;
      handleDropIntoFolder(dragItem, targetFolderId);
      finishDrag();
      return;
    }

    // Drop on table row
    const row = e.target.closest('tr.drag-row');
    if (row && row.dataset.dragId !== dragItem.id) {
      const rect = row.getBoundingClientRect();

      // Determine drop position
      if (row.classList.contains('drag-row--drop-into')) {
        // Drop into folder
        const folderId = row.dataset.dragType === 'folder' ? row.dataset.dragId : null;
        if (folderId) {
          handleDropIntoFolder(dragItem, folderId);
        }
      } else {
        // Drop above/below (reorder)
        const isAbove = row.classList.contains('drag-row--drop-above');
        handleDropReorder(dragItem, row.dataset.dragType, row.dataset.dragId, isAbove);
      }
    }

    finishDrag();
  });

  // --- Drag End ---
  browser.addEventListener('dragend', () => {
    finishDrag();
  });
}

function clearDropIndicators() {
  document.querySelectorAll('.drag-row--drop-above, .drag-row--drop-below, .drag-row--drop-into').forEach(el => {
    el.classList.remove('drag-row--drop-above', 'drag-row--drop-below', 'drag-row--drop-into');
  });
  document.querySelectorAll('.folder-item__row--drop-target').forEach(el => {
    el.classList.remove('folder-item__row--drop-target');
  });
}

function finishDrag() {
  clearDropIndicators();
  document.querySelectorAll('.drag-row--dragging').forEach(el => {
    el.classList.remove('drag-row--dragging');
  });
  dragItem = null;
}

function handleDropIntoFolder(item, targetFolderId) {
  if (item.type === 'template') {
    const tpl = getTemplates().find(t => t.id === item.id);
    if (!tpl) return;
    // Don't move if already there
    if ((tpl.folderId || null) === (targetFolderId || null)) return;
    tpl.folderId = targetFolderId;
    // Assign next sortOrder in target folder
    const siblings = getTemplates({ folderId: targetFolderId });
    const maxSort = siblings.reduce((max, t) => Math.max(max, t.sortOrder || 0), 0);
    tpl.sortOrder = maxSort + 1;
    saveTemplate(tpl);
    showToast('Шаблон перемещён', 'success');
  } else if (item.type === 'folder') {
    const folder = getFolderById(item.id);
    if (!folder) return;
    // Don't move into itself or its own child
    if (targetFolderId === item.id) return;
    if (isDescendant(item.id, targetFolderId)) {
      showToast('Нельзя переместить папку внутрь самой себя', 'error');
      return;
    }
    if ((folder.parentId || null) === (targetFolderId || null)) return;
    folder.parentId = targetFolderId;
    saveFolder(folder);
    if (targetFolderId) expandedFolders.add(targetFolderId);
    showToast('Папка перемещена', 'success');
  }

  renderTree();
  renderContent();
}

function handleDropReorder(item, targetType, targetId, isAbove) {
  // Reorder within same folder context
  if (item.type === 'template' && targetType === 'template') {
    reorderTemplates(item.id, targetId, isAbove);
  } else if (item.type === 'folder' && targetType === 'folder') {
    reorderFolders(item.id, targetId, isAbove);
  } else if (item.type === 'template' && targetType === 'folder') {
    // Dropping template above/below a folder row — just reorder display, template stays in current folder
    // Nothing special needed — treat as no-op or move to same position
  }

  renderTree();
  renderContent();
}

function reorderTemplates(dragId, targetId, isAbove) {
  const templates = getTemplates({ folderId: currentFolderId });
  const dragIdx = templates.findIndex(t => t.id === dragId);
  let targetIdx = templates.findIndex(t => t.id === targetId);
  if (dragIdx < 0 || targetIdx < 0) return;

  // Remove dragged item
  const [moved] = templates.splice(dragIdx, 1);
  // Recalculate target index after removal
  targetIdx = templates.findIndex(t => t.id === targetId);
  const insertIdx = isAbove ? targetIdx : targetIdx + 1;
  templates.splice(insertIdx, 0, moved);

  // Update sortOrder for all
  templates.forEach((t, i) => {
    t.sortOrder = i + 1;
    saveTemplate(t);
  });
}

function reorderFolders(dragId, targetId, isAbove) {
  const folders = getFolders(currentFolderId, getDeptFilter());
  const dragIdx = folders.findIndex(f => f.id === dragId);
  let targetIdx = folders.findIndex(f => f.id === targetId);
  if (dragIdx < 0 || targetIdx < 0) return;

  const [moved] = folders.splice(dragIdx, 1);
  targetIdx = folders.findIndex(f => f.id === targetId);
  const insertIdx = isAbove ? targetIdx : targetIdx + 1;
  folders.splice(insertIdx, 0, moved);

  folders.forEach((f, i) => {
    f.sortOrder = i + 1;
    saveFolder(f);
  });
}

function isDescendant(ancestorId, candidateId) {
  // Check if candidateId is a descendant of ancestorId
  if (!candidateId) return false;
  let cur = candidateId;
  const visited = new Set();
  while (cur) {
    if (cur === ancestorId) return true;
    if (visited.has(cur)) break;
    visited.add(cur);
    const f = getFolderById(cur);
    cur = f?.parentId || null;
  }
  return false;
}
