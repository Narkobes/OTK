// ===========================================
// template-editor.js — Редактор шаблонов (Админ)
// ===========================================

import { getTemplateById, saveTemplate, getTemplates } from '../store.js';
import { generateId, escapeHtml, CHECK_TYPES } from '../utils.js';
import { getCurrentUser, getUserDepartment, isSuperuser } from '../auth.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../router.js';

let currentTemplate = null;

export function render(params) {
  const user = getCurrentUser();
  const isEdit = params && params.id;

  if (isEdit) {
    currentTemplate = JSON.parse(JSON.stringify(getTemplateById(params.id)));
    if (!currentTemplate) {
      showToast('Шаблон не найден', 'error');
      navigate('/templates');
      return '';
    }
  } else {
    currentTemplate = {
      name: '',
      articleId: '',
      productType: '',
      supplier: '',
      description: '',
      createdBy: user ? user.userId : '',
      folderId: (params && params.folderId) || null,
      department: getUserDepartment() || 'otk',
      sections: []
    };
  }

  return `
    <div class="page-header">
      <h1 class="page-header__title">${isEdit ? 'Редактирование шаблона' : 'Новый шаблон'}</h1>
      <div class="page-header__actions no-print">
        <button class="btn btn--outline" id="btn-preview">Предпросмотр</button>
      </div>
    </div>

    <div class="card">
      <div class="card__body">
        <div class="form-row">
          <div class="form-group" style="flex:2">
            <label class="form-group__label form-group__label--required">Название шаблона</label>
            <input class="form-input" id="tpl-name" value="${escapeHtml(currentTemplate.name)}" placeholder="Например: Кран шаровой DN50 PN40">
          </div>
          <div class="form-group">
            <label class="form-group__label">Артикул / ID</label>
            <input class="form-input" id="tpl-article-id" value="${escapeHtml(currentTemplate.articleId || '')}" placeholder="КШ-50-40">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-group__label form-group__label--required">Тип изделия</label>
            <input class="form-input" id="tpl-product-type" list="product-types-list" value="${escapeHtml(currentTemplate.productType)}" placeholder="Например: Кран шаровой">
            <datalist id="product-types-list">
              ${[...new Set(getTemplates().map(t => t.productType).filter(Boolean))].map(pt => `<option value="${escapeHtml(pt)}">`).join('')}
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-group__label">Поставщик</label>
            <input class="form-input" id="tpl-supplier" list="suppliers-list" value="${escapeHtml(currentTemplate.supplier || '')}" placeholder="ООО Арматурный завод">
            <datalist id="suppliers-list">
              ${[...new Set(getTemplates().map(t => t.supplier).filter(Boolean))].map(s => `<option value="${escapeHtml(s)}">`).join('')}
            </datalist>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group" style="flex:2">
            <label class="form-group__label">Описание</label>
            <textarea class="form-input" id="tpl-description" rows="2" placeholder="Краткое описание назначения шаблона">${escapeHtml(currentTemplate.description || '')}</textarea>
          </div>
          ${isSuperuser() ? `<div class="form-group">
            <label class="form-group__label">Отдел</label>
            <select class="form-input" id="tpl-department">
              <option value="otk"${currentTemplate.department === 'otk' ? ' selected' : ''}>ОТК</option>
              <option value="ved"${currentTemplate.department === 'ved' ? ' selected' : ''}>ВЭД</option>
            </select>
          </div>` : ''}
        </div>
      </div>
    </div>

    <div id="sections-container">
      ${currentTemplate.sections.map((sec, si) => renderSection(sec, si)).join('')}
    </div>

    <div class="section-add" id="section-add-area">
      ${CHECK_TYPES.filter(ct => ct.id !== 'ppi').map(ct => `
        <button class="section-add__btn" data-check-type="${ct.id}">
          ${ct.icon} + ${ct.name}
        </button>
      `).join('')}
    </div>

    <div style="display:flex; gap:12px; margin-top:24px;" class="no-print">
      <button class="btn btn--primary btn--lg" id="btn-save">Сохранить</button>
      <button class="btn btn--success btn--lg" id="btn-save-close">Сохранить и закрыть</button>
      <a href="#/templates" class="btn btn--outline btn--lg">Отмена</a>
    </div>

    <!-- Preview modal placeholder -->
    <div id="preview-overlay" style="display:none;"></div>
  `;
}

function renderSection(section, sectionIndex) {
  const ct = CHECK_TYPES.find(c => c.id === section.checkType);
  const color = ct ? ct.color : '#999';
  const icon = ct ? ct.icon : '?';
  const params = section.parameters || [];

  const paramRows = params.map((p, pi) => renderParamRow(p, sectionIndex, pi)).join('');

  return `
    <div class="card" data-section-index="${sectionIndex}" style="border-left: 4px solid ${color};">
      <div class="card__header">
        <h3 class="card__title">
          <span>${icon}</span>
          <span>${escapeHtml(section.title)}</span>
          <span class="badge badge--info" style="margin-left:8px;">${params.length} параметров</span>
        </h3>
        <div style="display:flex; gap:8px; align-items:center;">
          <button class="btn btn--ghost btn--sm" data-action="toggle-section" data-section="${sectionIndex}">&#9660;</button>
          <button class="btn btn--ghost btn--sm" data-action="remove-section" data-section="${sectionIndex}" style="color:var(--color-fail);">&#128465;</button>
        </div>
      </div>
      <div class="card__body" id="section-body-${sectionIndex}">
        <table class="param-table">
          <thead>
            <tr>
              <th style="width:25%">Параметр</th>
              <th style="width:8%">Ед.изм.</th>
              <th style="width:10%">Тип</th>
              <th style="width:12%">Номинал</th>
              <th style="width:8%">+&#916;</th>
              <th style="width:8%">-&#916;</th>
              <th style="width:15%">Доп. значения</th>
              <th style="width:6%">Обяз.</th>
              <th style="width:8%"></th>
            </tr>
          </thead>
          <tbody id="params-tbody-${sectionIndex}">
            ${paramRows}
          </tbody>
        </table>
        <div style="padding:8px; text-align:center;">
          <button class="btn btn--ghost btn--sm" data-action="add-param" data-section="${sectionIndex}">+ Добавить параметр</button>
        </div>
      </div>
    </div>
  `;
}

function renderParamRow(param, sectionIndex, paramIndex) {
  const isNumber = param.inputType === 'number';
  const isSelect = param.inputType === 'select';
  const isBool = param.inputType === 'boolean';

  return `
    <tr data-section="${sectionIndex}" data-param="${paramIndex}">
      <td><input class="form-input form-input--sm" data-field="name" value="${escapeHtml(param.name)}"></td>
      <td><input class="form-input form-input--sm" data-field="unit" value="${escapeHtml(param.unit || '')}" style="width:60px;"></td>
      <td>
        <select class="form-input form-input--sm" data-field="inputType">
          <option value="number" ${param.inputType === 'number' ? 'selected' : ''}>Число</option>
          <option value="boolean" ${param.inputType === 'boolean' ? 'selected' : ''}>Да/Нет</option>
          <option value="select" ${param.inputType === 'select' ? 'selected' : ''}>Список</option>
          <option value="text" ${param.inputType === 'text' ? 'selected' : ''}>Текст</option>
        </select>
      </td>
      <td>
        ${isNumber ? `<input class="form-input form-input--sm" data-field="nominal" type="number" step="any" value="${param.nominal ?? ''}">` : ''}
        ${isBool ? `
          <select class="form-input form-input--sm" data-field="nominal">
            <option value="true" ${param.nominal === true ? 'selected' : ''}>Да</option>
            <option value="false" ${param.nominal === false ? 'selected' : ''}>Нет</option>
          </select>
        ` : ''}
        ${isSelect ? '<span style="font-size:0.8rem;color:var(--color-text-secondary);">см. доп.</span>' : ''}
        ${param.inputType === 'text' ? '<span style="font-size:0.8rem;color:var(--color-text-secondary);">—</span>' : ''}
      </td>
      <td>${isNumber ? `<input class="form-input form-input--sm" data-field="tolerancePlus" type="number" step="any" value="${param.tolerancePlus ?? ''}" style="width:60px;">` : '—'}</td>
      <td>${isNumber ? `<input class="form-input form-input--sm" data-field="toleranceMinus" type="number" step="any" value="${param.toleranceMinus ?? ''}" style="width:60px;">` : '—'}</td>
      <td>
        ${isSelect ? `<input class="form-input form-input--sm" data-field="options" value="${escapeHtml((param.options || []).join(', '))}" placeholder="через запятую" title="Варианты через запятую">` : ''}
        ${isSelect ? `<input class="form-input form-input--sm" data-field="acceptableValues" value="${escapeHtml((param.acceptableValues || []).join(', '))}" placeholder="допустимые" title="Допустимые значения (ГОДЕН)" style="margin-top:2px;font-size:0.75rem;">` : '—'}
      </td>
      <td style="text-align:center;">
        <input type="checkbox" class="form-toggle__input" data-field="required" ${param.required ? 'checked' : ''}>
      </td>
      <td>
        <div class="param-table__actions">
          <button class="param-table__btn param-table__btn--danger" data-action="remove-param" data-section="${sectionIndex}" data-param="${paramIndex}" title="Удалить">&#128465;</button>
        </div>
      </td>
    </tr>
  `;
}

function collectData() {
  currentTemplate.name = document.getElementById('tpl-name').value.trim();
  currentTemplate.articleId = document.getElementById('tpl-article-id').value.trim();
  currentTemplate.productType = document.getElementById('tpl-product-type').value.trim();
  currentTemplate.supplier = document.getElementById('tpl-supplier').value.trim();
  currentTemplate.description = document.getElementById('tpl-description').value.trim();
  const deptSelect = document.getElementById('tpl-department');
  if (deptSelect) currentTemplate.department = deptSelect.value;

  // Collect params from DOM
  currentTemplate.sections.forEach((section, si) => {
    const tbody = document.getElementById(`params-tbody-${si}`);
    if (!tbody) return;
    const rows = tbody.querySelectorAll('tr');
    rows.forEach((tr, pi) => {
      if (!section.parameters[pi]) return;
      const p = section.parameters[pi];

      const nameInput = tr.querySelector('[data-field="name"]');
      if (nameInput) p.name = nameInput.value.trim();

      const unitInput = tr.querySelector('[data-field="unit"]');
      if (unitInput) p.unit = unitInput.value.trim();

      const typeSelect = tr.querySelector('[data-field="inputType"]');
      if (typeSelect) p.inputType = typeSelect.value;

      const nominalInput = tr.querySelector('[data-field="nominal"]');
      if (nominalInput) {
        if (p.inputType === 'boolean') {
          p.nominal = nominalInput.value === 'true';
        } else if (p.inputType === 'number') {
          p.nominal = nominalInput.value !== '' ? parseFloat(nominalInput.value) : null;
        }
      }

      const tolPlus = tr.querySelector('[data-field="tolerancePlus"]');
      if (tolPlus) p.tolerancePlus = tolPlus.value !== '' ? parseFloat(tolPlus.value) : null;

      const tolMinus = tr.querySelector('[data-field="toleranceMinus"]');
      if (tolMinus) p.toleranceMinus = tolMinus.value !== '' ? parseFloat(tolMinus.value) : null;

      const optionsInput = tr.querySelector('[data-field="options"]');
      if (optionsInput) p.options = optionsInput.value.split(',').map(s => s.trim()).filter(Boolean);

      const accInput = tr.querySelector('[data-field="acceptableValues"]');
      if (accInput) p.acceptableValues = accInput.value.split(',').map(s => s.trim()).filter(Boolean);

      const reqInput = tr.querySelector('[data-field="required"]');
      if (reqInput) p.required = reqInput.checked;
    });
  });
}

function validate() {
  if (!currentTemplate.name) { showToast('Введите название шаблона', 'error'); return false; }
  if (!currentTemplate.productType) { showToast('Введите тип изделия', 'error'); return false; }
  if (currentTemplate.sections.length === 0) { showToast('Добавьте хотя бы один раздел', 'error'); return false; }
  for (const sec of currentTemplate.sections) {
    if (sec.parameters.length === 0) { showToast(`Раздел "${sec.title}" не содержит параметров`, 'error'); return false; }
    for (const p of sec.parameters) {
      if (!p.name) { showToast('Все параметры должны иметь название', 'error'); return false; }
    }
  }
  return true;
}

function rerender() {
  const container = document.getElementById('sections-container');
  if (container) {
    container.innerHTML = currentTemplate.sections.map((sec, si) => renderSection(sec, si)).join('');
  }
}

export function init() {
  // Add section
  document.getElementById('section-add-area')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-check-type]');
    if (!btn) return;
    const ctId = btn.dataset.checkType;
    const ct = CHECK_TYPES.find(c => c.id === ctId);
    if (!ct) return;

    collectData();

    const newSection = {
      id: generateId('sec'),
      checkType: ctId,
      title: ct.name,
      parameters: ct.defaultParams.map((dp, i) => ({
        id: generateId('par'),
        name: dp.name,
        unit: dp.unit || '',
        inputType: dp.inputType,
        nominal: dp.inputType === 'boolean' ? true : null,
        tolerancePlus: null,
        toleranceMinus: null,
        options: dp.options || [],
        acceptableValues: [],
        required: true,
        sortOrder: i + 1
      }))
    };

    currentTemplate.sections.push(newSection);
    rerender();
    showToast(`Раздел "${ct.name}" добавлен`, 'success');
  });

  // Delegate actions on sections container
  document.getElementById('sections-container')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    collectData();

    const action = btn.dataset.action;
    const si = parseInt(btn.dataset.section);

    if (action === 'remove-section') {
      currentTemplate.sections.splice(si, 1);
      rerender();
      showToast('Раздел удалён', 'success');
    } else if (action === 'toggle-section') {
      const body = document.getElementById(`section-body-${si}`);
      if (body) body.classList.toggle('card__body--collapsed');
    } else if (action === 'add-param') {
      currentTemplate.sections[si].parameters.push({
        id: generateId('par'),
        name: '',
        unit: '',
        inputType: 'number',
        nominal: null,
        tolerancePlus: null,
        toleranceMinus: null,
        options: [],
        acceptableValues: [],
        required: true,
        sortOrder: currentTemplate.sections[si].parameters.length + 1
      });
      rerender();
    } else if (action === 'remove-param') {
      const pi = parseInt(btn.dataset.param);
      currentTemplate.sections[si].parameters.splice(pi, 1);
      rerender();
    }
  });

  // Save
  document.getElementById('btn-save')?.addEventListener('click', () => {
    collectData();
    if (!validate()) return;
    saveTemplate(currentTemplate);
    showToast('Шаблон сохранён', 'success');
  });

  // Save & close
  document.getElementById('btn-save-close')?.addEventListener('click', () => {
    collectData();
    if (!validate()) return;
    saveTemplate(currentTemplate);
    showToast('Шаблон сохранён', 'success');
    navigate('/templates');
  });

  // Preview
  document.getElementById('btn-preview')?.addEventListener('click', () => {
    collectData();
    showPreview();
  });
}

function showPreview() {
  const overlay = document.getElementById('preview-overlay');
  if (!overlay) return;

  const sections = currentTemplate.sections.map(sec => {
    const params = sec.parameters.map(p => {
      let input = '';
      if (p.inputType === 'number') input = '<input class="form-input form-input--sm" type="number" disabled style="width:120px;">';
      else if (p.inputType === 'boolean') input = '<div class="bool-toggle"><button class="bool-toggle__option" disabled>Да</button><button class="bool-toggle__option" disabled>Нет</button></div>';
      else if (p.inputType === 'select') input = `<select class="form-input form-input--sm" disabled><option>Выберите...</option>${(p.options || []).map(o => `<option>${o}</option>`).join('')}</select>`;
      else input = '<input class="form-input form-input--sm" disabled>';

      return `
        <div class="inspect-param">
          <div class="inspect-param__label">${escapeHtml(p.name)}</div>
          <div class="inspect-param__unit">${escapeHtml(p.unit)}</div>
          <div class="inspect-param__input">${input}</div>
          <div class="inspect-param__required">${p.required ? '*' : ''}</div>
        </div>
      `;
    }).join('');

    return `
      <div class="card" style="margin-bottom:12px;">
        <div class="card__header"><h3 class="card__title">${escapeHtml(sec.title)}</h3></div>
        <div class="card__body" style="padding:0;">${params}</div>
      </div>
    `;
  }).join('');

  overlay.style.display = '';
  overlay.innerHTML = `
    <div class="modal-overlay">
      <div class="modal modal--lg">
        <div class="modal__header">
          <h3 class="modal__title">Предпросмотр — вид инспектора (без номиналов)</h3>
          <button class="modal__close" id="preview-close">&times;</button>
        </div>
        <div class="modal__body">
          <div class="product-info">
            <div class="product-info__item"><div class="product-info__label">Шаблон</div><div class="product-info__value">${escapeHtml(currentTemplate.name || 'Без названия')}</div></div>
            ${currentTemplate.articleId ? `<div class="product-info__item"><div class="product-info__label">Артикул</div><div class="product-info__value">${escapeHtml(currentTemplate.articleId)}</div></div>` : ''}
            <div class="product-info__item"><div class="product-info__label">Тип</div><div class="product-info__value">${escapeHtml(currentTemplate.productType || '—')}</div></div>
            ${currentTemplate.supplier ? `<div class="product-info__item"><div class="product-info__label">Поставщик</div><div class="product-info__value">${escapeHtml(currentTemplate.supplier)}</div></div>` : ''}
          </div>
          ${sections}
        </div>
        <div class="modal__footer">
          <button class="btn btn--outline" id="preview-close-btn">Закрыть</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('preview-close')?.addEventListener('click', () => { overlay.style.display = 'none'; overlay.innerHTML = ''; });
  document.getElementById('preview-close-btn')?.addEventListener('click', () => { overlay.style.display = 'none'; overlay.innerHTML = ''; });
  overlay.querySelector('.modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) { overlay.style.display = 'none'; overlay.innerHTML = ''; }
  });
}
