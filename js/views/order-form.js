// ===========================================
// order-form.js — Создание / редактирование заказа (Админ)
// ===========================================

import { getTemplates, getOrders, getOrderById, saveOrder, getUsers, addAuditEntry, getOrderInspectorIds } from '../store.js';
import { escapeHtml, generateId, debounce, CHECK_TYPES } from '../utils.js';
import { getCurrentUser, isAdmin, isVed, isAdminLike, isSuperuser, getUserDepartment } from '../auth.js';
import { navigate } from '../router.js';
import { showToast } from '../components/toast.js';

let items = [];
let editingOrder = null;
let cachedTemplates = [];

export function render(params) {
  const _isAdmin = isAdmin();
  const _isVed = isVed();
  const _isAdminLike = isAdminLike();

  if (!_isAdminLike) {
    return '<div class="empty-state"><div class="empty-state__text">Недостаточно прав для создания партии</div></div>';
  }

  cachedTemplates = getTemplates({ active: true });

  const orders = getOrders();
  editingOrder = params?.id ? getOrderById(params.id) : null;

  if (params?.id && !editingOrder) {
    showToast('Партия не найдена', 'error');
    navigate('/orders');
    return '<div></div>';
  }

  if (editingOrder && editingOrder.status !== 'draft') {
    items = editingOrder.items.map(it => ({ ...it }));
  } else {
    items = editingOrder ? editingOrder.items.map(it => ({ ...it })) : [];
  }

  const uniqueSuppliers = [...new Set(orders.map(o => o.supplier).filter(Boolean))];
  const uniqueContracts = [...new Set(orders.map(o => o.contractNumber).filter(Boolean))];
  const supplierDatalist = uniqueSuppliers.map(s => `<option value="${escapeHtml(s)}">`).join('');
  const contractDatalist = uniqueContracts.map(c => `<option value="${escapeHtml(c)}">`).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">${editingOrder ? (_isVed ? 'Редактирование партии ППИ' : 'Редактирование партии') : (_isVed ? 'Новая партия ППИ' : 'Новая партия')}</h1>
    </div>

    <div class="card">
      <div class="card__header">
        <h3 class="card__title">Данные партии</h3>
      </div>
      <div class="card__body">
        <div class="form-row">
          <div class="form-group">
            <label class="form-group__label form-group__label--required">Поставщик</label>
            <input class="form-input" id="order-supplier" list="order-suppliers-list"
              value="${escapeHtml(editingOrder?.supplier || '')}" placeholder="Название компании">
            <datalist id="order-suppliers-list">${supplierDatalist}</datalist>
          </div>
          <div class="form-group">
            <label class="form-group__label form-group__label--required">Номер контракта</label>
            <input class="form-input" id="order-contract" list="order-contracts-list"
              value="${escapeHtml(editingOrder?.contractNumber || '')}" placeholder="К-2026-0045">
            <datalist id="order-contracts-list">${contractDatalist}</datalist>
          </div>
          <div class="form-group">
            <label class="form-group__label">Приоритет</label>
            <select class="form-input" id="order-priority">
              <option value="normal" ${editingOrder?.priority === 'normal' || !editingOrder?.priority ? 'selected' : ''}>Обычный</option>
              <option value="high" ${editingOrder?.priority === 'high' ? 'selected' : ''}>Высокий</option>
              <option value="urgent" ${editingOrder?.priority === 'urgent' ? 'selected' : ''}>Срочный</option>
            </select>
          </div>
        </div>
        <div class="form-row" style="margin-top:12px;">
          ${isSuperuser() ? `<div class="form-group">
            <label class="form-group__label">Отдел</label>
            <select class="form-input" id="order-department">
              <option value="otk"${(editingOrder?.department || 'otk') === 'otk' ? ' selected' : ''}>ОТК</option>
              <option value="ved"${editingOrder?.department === 'ved' ? ' selected' : ''}>ВЭД</option>
            </select>
          </div>` : ''}
          <div class="form-group">
            <label class="form-group__label">Срок выполнения</label>
            <input class="form-input" type="date" id="order-deadline"
              value="${editingOrder?.deadline || ''}">
          </div>
          ${_isAdminLike ? `<div class="form-group">
            <label class="form-group__label">Назначение инспекторов по разделам</label>
            ${renderSectionAssignmentMatrix(editingOrder)}
          </div>` : ''}
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card__header">
        <h3 class="card__title">Позиции номенклатуры</h3>
        <button class="btn btn--primary btn--sm" id="btn-add-item">+ Добавить позицию</button>
      </div>
      <div class="card__body">
        <div id="order-items-container">
          ${items.length === 0 ? '<div class="empty-state"><div class="empty-state__text">Добавьте позиции номенклатуры</div></div>' : ''}
        </div>
      </div>
    </div>

    <div style="margin-top:24px; display:flex; gap:12px;">
      <button class="btn btn--success btn--lg" id="btn-submit-order">&#10003; ${_isVed ? 'Отправить на проверку ППИ' : 'Отправить на проверку'}</button>
      <button class="btn btn--outline" id="btn-cancel-order">Отмена</button>
    </div>
  `;
}

// ==================== Searchable Template Picker ====================

function buildSearchIndex(templates) {
  return templates.map(t => {
    // Collect all param info for deep search
    const paramTexts = [];
    (t.sections || []).forEach(s => {
      (s.parameters || []).forEach(p => {
        if (p.name) paramTexts.push(p.name.toLowerCase());
        if (p.nominal != null) paramTexts.push(String(p.nominal));
        if (p.unit) paramTexts.push(p.unit.toLowerCase());
      });
    });
    return {
      ...t,
      _searchText: [
        t.name, t.articleId || '', t.productType, t.supplier || '', t.description || '',
        ...paramTexts
      ].join(' ').toLowerCase()
    };
  });
}

function filterTemplates(query, indexedTemplates) {
  if (!query.trim()) return indexedTemplates;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return indexedTemplates.filter(t =>
    terms.every(term => t._searchText.includes(term))
  );
}

function getTemplateSubtitle(t) {
  // Extract key params like DN, PN for display
  const keyParams = [];
  (t.sections || []).forEach(s => {
    (s.parameters || []).forEach(p => {
      if (p.nominal != null && p.name) {
        const short = p.name.replace(/\(.*\)/, '').trim();
        keyParams.push(`${short}: ${p.nominal}${p.unit ? ' ' + p.unit : ''}`);
      }
    });
  });
  const parts = [];
  if (t.articleId) parts.push(t.articleId);
  parts.push(t.productType);
  if (t.supplier) parts.push(t.supplier);
  if (keyParams.length > 0) parts.push(keyParams.slice(0, 3).join(', '));
  return parts.filter(Boolean).join(' · ');
}

function renderTemplatePicker(idx, selectedId) {
  const selected = selectedId ? cachedTemplates.find(t => t.id === selectedId) : null;
  const displayText = selected ? selected.name : '';

  return `
    <div class="tpl-picker" data-picker-idx="${idx}">
      <input class="form-input form-input--sm tpl-picker__input" data-idx="${idx}"
             placeholder="Поиск шаблона..." value="${escapeHtml(displayText)}"
             autocomplete="off">
      <input type="hidden" class="tpl-picker__value" data-idx="${idx}" value="${selectedId || ''}">
      <div class="tpl-picker__dropdown tpl-picker__dropdown--hidden" data-idx="${idx}"></div>
    </div>
  `;
}

function showPickerDropdown(idx) {
  const picker = document.querySelector(`.tpl-picker[data-picker-idx="${idx}"]`);
  if (!picker) return;

  const input = picker.querySelector('.tpl-picker__input');
  const dropdown = picker.querySelector('.tpl-picker__dropdown');
  if (!dropdown || !input) return;

  const query = input.value;
  const indexed = buildSearchIndex(cachedTemplates);
  const filtered = filterTemplates(query, indexed);

  if (filtered.length === 0) {
    dropdown.innerHTML = '<div class="tpl-picker__empty">Ничего не найдено</div>';
  } else {
    dropdown.innerHTML = filtered.map(t => `
      <div class="tpl-picker__option" data-tpl-id="${t.id}" data-idx="${idx}">
        <div class="tpl-picker__option-name">${escapeHtml(t.name)}</div>
        <div class="tpl-picker__option-sub">${escapeHtml(getTemplateSubtitle(t))}</div>
      </div>
    `).join('');
  }

  dropdown.classList.remove('tpl-picker__dropdown--hidden');

  // Bind click on options
  dropdown.querySelectorAll('.tpl-picker__option').forEach(opt => {
    opt.addEventListener('mousedown', (e) => {
      e.preventDefault(); // prevent blur before click registers
      const tplId = opt.dataset.tplId;
      selectTemplate(idx, tplId);
    });
  });
}

function hidePickerDropdown(idx) {
  const dropdown = document.querySelector(`.tpl-picker__dropdown[data-idx="${idx}"]`);
  if (dropdown) dropdown.classList.add('tpl-picker__dropdown--hidden');
}

function deriveNomenclatureName(tpl) {
  // "Кран шаровой DN50 PN40 — Полная проверка" → "Кран шаровой DN50 PN40"
  const name = tpl.name || '';
  const dashIdx = name.indexOf(' — ');
  return dashIdx > 0 ? name.slice(0, dashIdx) : name;
}

function selectTemplate(idx, tplId) {
  const tpl = cachedTemplates.find(t => t.id === tplId);
  if (!tpl || !items[idx]) return;

  items[idx].templateId = tplId;
  items[idx].templateName = tpl.name;
  items[idx].productType = tpl.productType;
  // Автозаполнение артикула и наименования
  if (tpl.articleId) items[idx].nomenclatureId = tpl.articleId;
  items[idx].nomenclatureName = deriveNomenclatureName(tpl);

  // Обновить шаблонный picker
  const picker = document.querySelector(`.tpl-picker[data-picker-idx="${idx}"]`);
  if (picker) {
    const input = picker.querySelector('.tpl-picker__input');
    const hidden = picker.querySelector('.tpl-picker__value');
    if (input) input.value = tpl.name;
    if (hidden) hidden.value = tplId;
  }

  // Обновить поля артикула и наименования в DOM
  const artInput = document.querySelector(`.item-nomenclature-id[data-idx="${idx}"]`);
  const nameInput = document.querySelector(`.item-nomenclature-name[data-idx="${idx}"]`);
  if (artInput && tpl.articleId) artInput.value = tpl.articleId;
  if (nameInput) nameInput.value = deriveNomenclatureName(tpl);

  hidePickerDropdown(idx);
  hideFieldDropdown(idx, 'art');
  hideFieldDropdown(idx, 'name');
}

// ==================== Field Search Dropdowns (Article / Name) ====================

function showFieldDropdown(idx, field) {
  // field: 'art' | 'name'
  const selector = field === 'art' ? `.item-nomenclature-id[data-idx="${idx}"]` : `.item-nomenclature-name[data-idx="${idx}"]`;
  const input = document.querySelector(selector);
  if (!input) return;

  const query = input.value.toLowerCase().trim();
  const indexed = buildSearchIndex(cachedTemplates);

  let filtered;
  if (!query) {
    filtered = indexed;
  } else if (field === 'art') {
    // Поиск по артикулу
    filtered = indexed.filter(t => (t.articleId || '').toLowerCase().includes(query));
  } else {
    // Поиск по наименованию / productType / имени шаблона
    filtered = indexed.filter(t =>
      t.name.toLowerCase().includes(query) ||
      (t.productType || '').toLowerCase().includes(query)
    );
  }

  // Получаем или создаём dropdown
  let dropdown = input.parentElement.querySelector(`.field-dropdown[data-field="${field}"]`);
  if (!dropdown) {
    dropdown = document.createElement('div');
    dropdown.className = 'tpl-picker__dropdown field-dropdown';
    dropdown.dataset.field = field;
    dropdown.dataset.idx = idx;
    input.parentElement.style.position = 'relative';
    input.parentElement.appendChild(dropdown);
  }

  if (filtered.length === 0) {
    dropdown.innerHTML = '<div class="tpl-picker__empty">Ничего не найдено</div>';
  } else {
    dropdown.innerHTML = filtered.map(t => `
      <div class="tpl-picker__option" data-tpl-id="${t.id}" data-idx="${idx}">
        <div class="tpl-picker__option-name">${escapeHtml(field === 'art' ? (t.articleId || '—') : deriveNomenclatureName(t))}</div>
        <div class="tpl-picker__option-sub">${escapeHtml(field === 'art' ? t.name : (t.articleId || '') + ' · ' + (t.productType || ''))}</div>
      </div>
    `).join('');
  }

  dropdown.classList.remove('tpl-picker__dropdown--hidden');

  dropdown.querySelectorAll('.tpl-picker__option').forEach(opt => {
    opt.addEventListener('mousedown', (e) => {
      e.preventDefault();
      selectTemplate(parseInt(opt.dataset.idx), opt.dataset.tplId);
    });
  });
}

function hideFieldDropdown(idx, field) {
  const dropdowns = document.querySelectorAll(`.field-dropdown[data-field="${field}"][data-idx="${idx}"]`);
  dropdowns.forEach(d => d.classList.add('tpl-picker__dropdown--hidden'));
}

// ==================== Item Rendering ====================

function renderItems() {
  const container = document.getElementById('order-items-container');
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state__text">Добавьте позиции номенклатуры</div></div>';
    return;
  }

  container.innerHTML = `
    <table class="table">
      <thead>
        <tr>
          <th style="width:40px;">#</th>
          <th>Шаблон проверки</th>
          <th>Артикул</th>
          <th>Наименование</th>
          <th style="width:90px;">Кол-во</th>
          <th style="width:120px;">Приоритет</th>
          <th style="width:60px;"></th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item, idx) => `
          <tr data-idx="${idx}">
            <td>${idx + 1}</td>
            <td style="position:relative;">
              ${renderTemplatePicker(idx, item.templateId)}
            </td>
            <td style="position:relative;">
              <input class="form-input form-input--sm item-nomenclature-id" data-idx="${idx}"
                value="${escapeHtml(item.nomenclatureId || '')}" placeholder="Поиск по артикулу..." autocomplete="off">
            </td>
            <td style="position:relative;">
              <input class="form-input form-input--sm item-nomenclature-name" data-idx="${idx}"
                value="${escapeHtml(item.nomenclatureName || '')}" placeholder="Поиск по наименованию..." autocomplete="off">
            </td>
            <td>
              <input class="form-input form-input--sm item-quantity" data-idx="${idx}" type="number" min="1"
                value="${item.quantity || ''}" placeholder="1">
            </td>
            <td>
              <select class="form-input form-input--sm item-priority" data-idx="${idx}">
                <option value="normal" ${(item.priority || 'normal') === 'normal' ? 'selected' : ''}>Обычный</option>
                <option value="high" ${item.priority === 'high' ? 'selected' : ''}>Высокий</option>
                <option value="urgent" ${item.priority === 'urgent' ? 'selected' : ''}>Срочный</option>
              </select>
            </td>
            <td>
              <button class="btn btn--ghost btn--sm item-remove" data-idx="${idx}" style="color:var(--color-fail);">&#128465;</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  // Bind template picker events
  const debouncedFilter = debounce((idx) => showPickerDropdown(idx), 200);

  container.querySelectorAll('.tpl-picker__input').forEach(input => {
    const idx = parseInt(input.dataset.idx);

    input.addEventListener('focus', () => {
      showPickerDropdown(idx);
    });

    input.addEventListener('input', () => {
      // Clear selection when user types
      const hidden = document.querySelector(`.tpl-picker__value[data-idx="${idx}"]`);
      if (hidden) hidden.value = '';
      if (items[idx]) {
        items[idx].templateId = '';
        items[idx].templateName = '';
        items[idx].productType = '';
      }
      debouncedFilter(idx);
    });

    input.addEventListener('blur', () => {
      // Short delay to allow click on dropdown option
      setTimeout(() => {
        hidePickerDropdown(idx);
        // If no selection, restore previous or clear
        const hidden = document.querySelector(`.tpl-picker__value[data-idx="${idx}"]`);
        if (hidden && !hidden.value && items[idx]) {
          input.value = '';
        }
      }, 150);
    });
  });

  // Bind article field — search + input
  const debouncedArt = debounce((idx) => showFieldDropdown(idx, 'art'), 200);
  container.querySelectorAll('.item-nomenclature-id').forEach(inp => {
    const idx = parseInt(inp.dataset.idx);
    inp.addEventListener('focus', () => showFieldDropdown(idx, 'art'));
    inp.addEventListener('input', (e) => {
      items[idx].nomenclatureId = e.target.value.trim();
      debouncedArt(idx);
    });
    inp.addEventListener('blur', () => {
      setTimeout(() => hideFieldDropdown(idx, 'art'), 150);
    });
  });

  // Bind name field — search + input
  const debouncedName = debounce((idx) => showFieldDropdown(idx, 'name'), 200);
  container.querySelectorAll('.item-nomenclature-name').forEach(inp => {
    const idx = parseInt(inp.dataset.idx);
    inp.addEventListener('focus', () => showFieldDropdown(idx, 'name'));
    inp.addEventListener('input', (e) => {
      items[idx].nomenclatureName = e.target.value.trim();
      debouncedName(idx);
    });
    inp.addEventListener('blur', () => {
      setTimeout(() => hideFieldDropdown(idx, 'name'), 150);
    });
  });

  container.querySelectorAll('.item-quantity').forEach(inp => {
    inp.addEventListener('input', (e) => {
      items[parseInt(e.target.dataset.idx)].quantity = parseInt(e.target.value) || 0;
    });
  });

  container.querySelectorAll('.item-priority').forEach(sel => {
    sel.addEventListener('change', (e) => {
      items[parseInt(e.target.dataset.idx)].priority = e.target.value;
    });
  });

  container.querySelectorAll('.item-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.closest('[data-idx]').dataset.idx);
      items.splice(idx, 1);
      renderItems();
    });
  });
}

function collectItemValues() {
  // Template values are already in items via picker selection
  const container = document.getElementById('order-items-container');
  if (!container) return;

  container.querySelectorAll('.tpl-picker__value').forEach(hidden => {
    const idx = parseInt(hidden.dataset.idx);
    if (items[idx]) {
      const tplId = hidden.value;
      items[idx].templateId = tplId;
      if (tplId) {
        const tpl = cachedTemplates.find(t => t.id === tplId);
        items[idx].templateName = tpl?.name || '';
        items[idx].productType = tpl?.productType || '';
      }
    }
  });
  container.querySelectorAll('.item-nomenclature-id').forEach(inp => {
    const idx = parseInt(inp.dataset.idx);
    if (items[idx]) items[idx].nomenclatureId = inp.value.trim();
  });
  container.querySelectorAll('.item-nomenclature-name').forEach(inp => {
    const idx = parseInt(inp.dataset.idx);
    if (items[idx]) items[idx].nomenclatureName = inp.value.trim();
  });
  container.querySelectorAll('.item-quantity').forEach(inp => {
    const idx = parseInt(inp.dataset.idx);
    if (items[idx]) items[idx].quantity = parseInt(inp.value) || 0;
  });
  container.querySelectorAll('.item-priority').forEach(sel => {
    const idx = parseInt(sel.dataset.idx);
    if (items[idx]) items[idx].priority = sel.value || 'normal';
  });
}

export function init(params) {
  renderItems();

  document.getElementById('btn-add-item')?.addEventListener('click', () => {
    items.push({
      id: generateId('item'),
      templateId: '',
      templateName: '',
      productType: '',
      nomenclatureId: '',
      nomenclatureName: '',
      quantity: 1,
      priority: 'normal'
    });
    renderItems();
  });

  document.getElementById('btn-cancel-order')?.addEventListener('click', () => {
    navigate('/orders');
  });

  document.getElementById('btn-submit-order')?.addEventListener('click', () => {
    // Collect latest values from DOM before validation
    collectItemValues();

    const supplier = document.getElementById('order-supplier').value.trim();
    const contractNumber = document.getElementById('order-contract').value.trim();

    if (!supplier) { showToast('Укажите поставщика', 'error'); return; }
    if (!contractNumber) { showToast('Укажите номер контракта', 'error'); return; }
    if (items.length === 0) { showToast('Добавьте хотя бы одну позицию', 'error'); return; }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.templateId) { showToast(`Позиция ${i + 1}: выберите шаблон проверки`, 'error'); return; }
      if (!it.nomenclatureId) { showToast(`Позиция ${i + 1}: укажите артикул`, 'error'); return; }
      if (!it.nomenclatureName) { showToast(`Позиция ${i + 1}: укажите наименование`, 'error'); return; }
      if (!it.quantity || it.quantity < 1) { showToast(`Позиция ${i + 1}: количество должно быть > 0`, 'error'); return; }
    }

    const currentUser = getCurrentUser();

    // Generate units for each item, preserving existing units when editing
    const orderItems = items.map(it => {
      // items is a shallow copy of editingOrder.items, so it.units has existing units
      const existingUnits = it.units || [];
      const qty = it.quantity;

      // Preserve existing units, add new ones if quantity increased
      let units;
      if (existingUnits.length > 0) {
        units = existingUnits.slice(0, qty); // keep up to new quantity
        // If quantity increased, add new units
        for (let i = existingUnits.length; i < qty; i++) {
          units.push({
            id: generateId('unit'),
            unitNumber: i + 1,
            inspectionId: null,
            status: 'pending',
            result: null
          });
        }
        // Re-number units
        units.forEach((u, i) => { u.unitNumber = i + 1; });
      } else {
        // New item — generate all units
        units = Array.from({ length: qty }, (_, i) => ({
          id: generateId('unit'),
          unitNumber: i + 1,
          inspectionId: null,
          status: 'pending',
          result: null
        }));
      }

      return {
        id: it.id,
        templateId: it.templateId,
        templateName: it.templateName,
        productType: it.productType,
        nomenclatureId: it.nomenclatureId,
        nomenclatureName: it.nomenclatureName,
        quantity: qty,
        priority: it.priority || 'normal',
        units
      };
    });

    const priority = document.getElementById('order-priority').value || 'normal';
    const deadline = document.getElementById('order-deadline').value || null;
    // Collect section assignments from matrix
    const sectionAssignments = {};
    const allInspectorIds = new Set();
    document.querySelectorAll('.section-assign-cb:checked').forEach(cb => {
      const ct = cb.dataset.checkType;
      const uid = cb.dataset.inspectorId;
      if (!sectionAssignments[ct]) sectionAssignments[ct] = [];
      if (!sectionAssignments[ct].includes(uid)) sectionAssignments[ct].push(uid);
      allInspectorIds.add(uid);
    });
    // "Все" checkboxes — add inspector to all check types
    document.querySelectorAll('.section-assign-all:checked').forEach(cb => {
      const uid = cb.dataset.inspectorId;
      allInspectorIds.add(uid);
    });

    const order = editingOrder ? { ...editingOrder } : {};
    order.supplier = supplier;
    order.contractNumber = contractNumber;
    order.priority = priority;
    order.deadline = deadline;
    order.sectionAssignments = sectionAssignments;
    order.assignedInspectorIds = [...allInspectorIds];
    order.createdBy = currentUser.userId;
    order.createdByName = currentUser.fullName;
    const deptSelect = document.getElementById('order-department');
    order.department = deptSelect ? deptSelect.value : (getUserDepartment() || 'otk');
    order.status = 'pending';
    order.items = orderItems;
    if (!order.comments) order.comments = [];

    const saved = saveOrder(order);

    addAuditEntry({
      userId: currentUser.userId,
      userName: currentUser.fullName,
      action: editingOrder ? 'order_updated' : 'order_created',
      entityType: 'order',
      entityId: saved.id,
      details: `${supplier} / ${contractNumber}`
    });

    const ppiLabel = isVed() ? ' ППИ' : '';
    showToast(editingOrder ? `Партия${ppiLabel} обновлена` : `Партия${ppiLabel} отправлена на проверку`, 'success');
    navigate('/orders');
  });

  // "Все" checkbox toggles all section checkboxes for that inspector
  document.querySelectorAll('.section-assign-all').forEach(allCb => {
    allCb.addEventListener('change', () => {
      const uid = allCb.dataset.inspectorId;
      const row = allCb.closest('tr');
      row.querySelectorAll('.section-assign-cb').forEach(cb => {
        cb.checked = allCb.checked;
        cb.disabled = allCb.checked;
      });
    });
  });
}

function renderSectionAssignmentMatrix(order) {
  const inspectors = getUsers().filter(u => u.role === 'inspector' && u.active);
  if (inspectors.length === 0) return '<div class="text--secondary">Нет активных инспекторов</div>';

  const sa = order?.sectionAssignments || {};
  const assignedIds = order ? getOrderInspectorIds(order) : [];
  const shortNames = { geometry: 'Геом', hydro: 'Гидро', visual: 'Визуал', functional: 'Функц', ppi: 'ППИ' };

  const headerCells = CHECK_TYPES.map(ct =>
    `<th title="${ct.name}">${shortNames[ct.id] || ct.id}</th>`
  ).join('');

  const rows = inspectors.map(u => {
    const hasAll = assignedIds.includes(u.id) && Object.keys(sa).length === 0 && assignedIds.length > 0;
    const sectionCells = CHECK_TYPES.map(ct => {
      const assigned = sa[ct.id]?.includes(u.id) || false;
      return `<td><input type="checkbox" class="section-assign-cb" data-check-type="${ct.id}" data-inspector-id="${u.id}" ${assigned || hasAll ? 'checked' : ''} ${hasAll ? 'disabled' : ''}></td>`;
    }).join('');

    return `<tr>
      <td>${escapeHtml(u.fullName)}</td>
      ${sectionCells}
      <td><input type="checkbox" class="section-assign-all" data-inspector-id="${u.id}" ${hasAll ? 'checked' : ''} title="Все разделы"></td>
    </tr>`;
  }).join('');

  return `<table class="section-assign-matrix" id="order-inspector-list">
    <thead><tr><th>Инспектор</th>${headerCells}<th>Все</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}
