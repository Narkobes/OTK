// ===========================================
// inspection-form.js — СЛЕПАЯ форма проверки
// ===========================================

import { getTemplateById, saveInspection, getInspectionById, getInspections, getOrderById, saveOrder, addAuditEntry } from '../store.js';
import { getCurrentUser, getUserDepartment } from '../auth.js';
import { escapeHtml, generateId, getCheckTypeName, compareValue, calculateSectionResult, calculateOverallResult } from '../utils.js';
import { navigate } from '../router.js';
import { showToast } from '../components/toast.js';
import { showConfirm } from '../components/modal.js';

let inspection = null;
let orderContext = null;
let currentReinspectMode = null; // 'full' | 'selective' | null
let _autosaveTimer = null;
let _initAC = null; // AbortController for document-level listeners

export function render(params) {
  const user = getCurrentUser();
  if (!user) return '';

  const templateId = params.templateId;

  // Check order context
  const orderCtxStr = sessionStorage.getItem('otk_order_context');
  orderContext = orderCtxStr ? JSON.parse(orderCtxStr) : null;

  // Check reinspect mode
  const reinspectStr = sessionStorage.getItem('otk_reinspect');
  let reinspectMode = null;
  if (reinspectStr) {
    sessionStorage.removeItem('otk_reinspect');
    reinspectMode = JSON.parse(reinspectStr);
    currentReinspectMode = reinspectMode.mode;
  } else {
    currentReinspectMode = null;
    // Guard: if module already holds a valid in-progress inspection for this template, reuse it (prevents duplicate from stacked handlers)
    if (inspection && inspection.templateId === templateId && inspection.status === 'in_progress') {
      return renderForm();
    }
  }

  // Check if resuming an existing inspection (from orderContext or sessionStorage)
  const resumeId = orderContext?.resumeInspectionId || sessionStorage.getItem('otk_resume_inspection');
  if (resumeId && !reinspectMode) {
    sessionStorage.removeItem('otk_resume_inspection');
    const existing = getInspectionById(resumeId);
    if (existing && existing.status === 'in_progress') {
      inspection = JSON.parse(JSON.stringify(existing));
      return renderForm();
    }
  }
  if (!resumeId) sessionStorage.removeItem('otk_resume_inspection');

  const template = getTemplateById(templateId);
  if (!template) {
    showToast('Шаблон не найден', 'error');
    navigate(orderContext ? `/orders/${orderContext.orderId}` : '/inspect');
    return '';
  }

  // Get product info — from order context or from session
  let productInfo = {};
  if (orderContext) {
    const order = getOrderById(orderContext.orderId);
    const item = order?.items.find(it => it.id === orderContext.itemId);
    const unit = item?.units.find(u => u.id === orderContext.unitId);
    if (order && item && unit) {
      productInfo = {
        serialNumber: `${item.nomenclatureId || item.description || 'N/A'} #${unit.unitNumber || '?'}`,
        supplier: order.supplier,
        contractNumber: order.contractNumber,
        manufacturer: '',
        batchNumber: '',
        dn: '',
        pn: ''
      };
    }
  } else {
    const productInfoStr = sessionStorage.getItem('otk_start_product');
    productInfo = productInfoStr ? JSON.parse(productInfoStr) : {};
    sessionStorage.removeItem('otk_start_product');
  }
  productInfo.productType = template.productType;

  // Determine department from order or template
  let inspDepartment = template.department || 'otk';
  if (orderContext) {
    const order = getOrderById(orderContext.orderId);
    if (order) inspDepartment = order.department || 'otk';
  }

  // Create new inspection — snapshot template data
  inspection = {
    templateId: template.id,
    templateName: template.name,
    templateVersion: template.version,
    department: inspDepartment,
    status: 'in_progress',
    productInfo,
    inspectorId: user.userId,
    inspectorName: user.fullName,
    startedAt: new Date().toISOString(),
    completedAt: null,
    overallResult: null,
    sections: template.sections.map(sec => ({
      id: sec.id,
      checkType: sec.checkType,
      title: sec.title,
      sectionResult: null,
      measurements: sec.parameters.map(p => ({
        parameterId: p.id,
        name: p.name,
        unit: p.unit,
        inputType: p.inputType,
        options: p.options || [],
        actualValue: null,
        // Hidden data — stored for comparison later, NOT rendered
        nominal: p.nominal,
        tolerancePlus: p.tolerancePlus,
        toleranceMinus: p.toleranceMinus,
        acceptableValues: p.acceptableValues || [],
        required: p.required,
        result: null,
        deviation: null
      }))
    })),
    notes: ''
  };

  // Pre-fill from previous inspection if reinspecting
  if (reinspectMode) {
    const prevInspection = getInspectionById(reinspectMode.previousInspectionId);
    inspection.previousInspectionId = reinspectMode.previousInspectionId;
    if (prevInspection) {
      const prevMeasurements = prevInspection.sections.flatMap(s => s.measurements);
      for (const sec of inspection.sections) {
        for (const m of sec.measurements) {
          const prev = prevMeasurements.find(pm => pm.parameterId === m.parameterId);
          if (prev) {
            m.actualValue = prev.actualValue;
            m.photos = prev.photos ? JSON.parse(JSON.stringify(prev.photos)) : [];
          }
          if (reinspectMode.mode === 'selective') {
            m.locked = true;
          }
        }
      }
    }
  }

  // Save as in-progress
  inspection = saveInspection(inspection);

  return renderForm();
}

function renderForm() {
  const pi = inspection.productInfo || {};
  const allowedCheckTypes = orderContext?.allowedCheckTypes || null; // null = all sections

  // Determine which section indices are allowed
  const allowedSectionIndices = new Set();
  inspection.sections.forEach((sec, si) => {
    if (!allowedCheckTypes || allowedCheckTypes.includes(sec.checkType)) {
      allowedSectionIndices.add(si);
    }
  });

  const mySections = inspection.sections.filter((_, si) => allowedSectionIndices.has(si));
  const totalParams = mySections.reduce((sum, s) => sum + s.measurements.length, 0);
  const filledParams = mySections.reduce((sum, s) =>
    sum + s.measurements.filter(m => m.actualValue !== null && m.actualValue !== '').length, 0);

  const sections = inspection.sections.map((sec, si) => {
    if (!allowedSectionIndices.has(si)) {
      // Show read-only collapsed section for other inspectors' sections
      const otherStatus = sec.inspectorId ? `<span class="badge badge--success" style="font-size:0.7em; margin-left:8px;">✓ ${escapeHtml(sec.inspectorName || '')}</span>` : '<span class="badge badge--neutral" style="font-size:0.7em; margin-left:8px;">Другой инспектор</span>';
      return `
        <div class="card" style="opacity:0.5;">
          <div class="card__header">
            <h3 class="card__title">${escapeHtml(sec.title)} ${otherStatus}</h3>
          </div>
        </div>
      `;
    }
    const params = sec.measurements.map((m, mi) => renderBlindParam(m, si, mi)).join('');
    return `
      <div class="card">
        <div class="card__header" data-action="toggle" data-section="${si}">
          <h3 class="card__title">${escapeHtml(sec.title)}</h3>
          <span class="card__toggle" id="toggle-icon-${si}">&#9660;</span>
        </div>
        <div class="card__body" id="section-body-${si}" style="padding:0;">
          ${params}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Проверка</h1>
    </div>

    <div class="product-info">
      <div class="product-info__item">
        <div class="product-info__label">Шаблон</div>
        <div class="product-info__value">${escapeHtml(inspection.templateName)}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Тип</div>
        <div class="product-info__value">${escapeHtml(pi.productType || '—')}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Серийный №</div>
        <div class="product-info__value">${escapeHtml(pi.serialNumber || '—')}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Партия</div>
        <div class="product-info__value">${escapeHtml(pi.batchNumber || '—')}</div>
      </div>
      ${pi.contractNumber ? `<div class="product-info__item">
        <div class="product-info__label">Контракт</div>
        <div class="product-info__value">${escapeHtml(pi.contractNumber)}</div>
      </div>` : ''}
      ${pi.supplier ? `<div class="product-info__item">
        <div class="product-info__label">Поставщик</div>
        <div class="product-info__value">${escapeHtml(pi.supplier)}</div>
      </div>` : ''}
    </div>

    ${currentReinspectMode === 'full' ? `
      <div class="reinspect-banner">
        &#8635; <strong>Перепроверка всех параметров.</strong> Предыдущие значения предзаполнены — проверьте и скорректируйте.
      </div>
    ` : currentReinspectMode === 'selective' ? `
      <div class="reinspect-banner">
        &#9745; <strong>Выборочная перепроверка.</strong> Нажмите &#128275; чтобы разблокировать параметры для повторного ввода.
      </div>
    ` : ''}

    <div style="display:flex; justify-content:space-between; align-items:center;">
      <div class="progress-text" id="progress-text">Заполнено: ${filledParams} из ${totalParams}</div>
      <div id="autosave-indicator" style="font-size:0.75rem; color:var(--color-text-muted); opacity:0.5; transition:opacity 0.3s;"></div>
    </div>
    <div class="progress">
      <div class="progress__bar" id="progress-bar" style="width:${totalParams > 0 ? Math.round(filledParams/totalParams*100) : 0}%"></div>
    </div>

    ${sections}

    <div class="card">
      <div class="card__body">
        <div class="form-group">
          <label class="form-group__label">Примечания</label>
          <textarea class="form-input" id="inspection-notes" rows="3" placeholder="Общие замечания по проверке">${escapeHtml(inspection.notes || '')}</textarea>
          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
            ${DEFECT_TEMPLATES.slice(0, 6).map(d => `<button type="button" class="btn btn--ghost btn--sm defect-note-btn" data-defect="${escapeHtml(d)}" style="font-size:0.75rem; padding:2px 8px;">${escapeHtml(d)}</button>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div style="display:flex; gap:12px; margin-top:16px; flex-wrap:wrap;" class="no-print">
      <button class="btn btn--outline btn--lg" id="btn-save-draft">Сохранить черновик</button>
      <button class="btn btn--success btn--lg" id="btn-complete">&#10003; ${allowedCheckTypes ? 'Завершить мои разделы' : 'Завершить проверку'}</button>
      <a href="#${orderContext ? `/orders/${orderContext.orderId}` : '/inspect'}" class="btn btn--ghost" id="btn-cancel-inspection">Отмена</a>
    </div>
  `;
}

function renderBlindParam(m, si, mi) {
  // Locked state for selective reinspection
  if (m.locked) {
    let lockedDisplay = '—';
    if (m.inputType === 'boolean') {
      lockedDisplay = m.actualValue === true || m.actualValue === 'true' ? 'Да' : m.actualValue === false || m.actualValue === 'false' ? 'Нет' : '—';
    } else if (m.actualValue != null && m.actualValue !== '') {
      lockedDisplay = escapeHtml(String(m.actualValue));
    }

    return `
      <div class="inspect-param inspect-param--locked" id="param-${si}-${mi}">
        <div class="inspect-param__label">${escapeHtml(m.name)}</div>
        <div class="inspect-param__unit">${escapeHtml(m.unit || '')}</div>
        <div class="inspect-param__input">
          <div class="inspect-param__locked-value">&#128274; ${lockedDisplay}</div>
        </div>
        <div class="inspect-param__required">${m.required ? '*' : ''}</div>
        <button class="inspect-param__unlock" data-action="unlock" data-section="${si}" data-param="${mi}" title="Разблокировать для повторного ввода">&#128275;</button>
      </div>
    `;
  }

  let input = '';

  if (m.inputType === 'number') {
    // NO min/max/placeholder with nominal — this is the BLIND form
    input = `<input class="form-input" type="number" step="any"
      data-section="${si}" data-param="${mi}" data-field="actualValue"
      value="${m.actualValue !== null && m.actualValue !== '' ? m.actualValue : ''}">`;
  } else if (m.inputType === 'boolean') {
    const yesActive = m.actualValue === true || m.actualValue === 'true' ? ' bool-toggle__option--active-yes' : '';
    const noActive = m.actualValue === false || m.actualValue === 'false' ? ' bool-toggle__option--active-no' : '';
    input = `
      <div class="bool-toggle">
        <button class="bool-toggle__option${yesActive}" data-section="${si}" data-param="${mi}" data-bool="true">Да</button>
        <button class="bool-toggle__option${noActive}" data-section="${si}" data-param="${mi}" data-bool="false">Нет</button>
      </div>
    `;
  } else if (m.inputType === 'select') {
    const opts = (m.options || []).map(o =>
      `<option value="${escapeHtml(o)}" ${m.actualValue === o ? 'selected' : ''}>${escapeHtml(o)}</option>`
    ).join('');
    input = `<select class="form-input" data-section="${si}" data-param="${mi}" data-field="actualValue">
      <option value="">— Выберите —</option>
      ${opts}
    </select>`;
  } else {
    input = `<input class="form-input" type="text"
      data-section="${si}" data-param="${mi}" data-field="actualValue"
      value="${escapeHtml(m.actualValue || '')}">`;
  }

  // Photo thumbnails
  const photos = m.photos || [];
  const thumbs = photos.map((ph, pi) => `
    <div class="photo-thumb-wrap">
      <img class="photo-thumb" src="${ph.dataUrl}" alt="Фото" data-action="view-photo" data-section="${si}" data-param="${mi}" data-photo="${pi}">
      ${ph.caption ? `<div class="photo-thumb-caption">${escapeHtml(ph.caption)}</div>` : ''}
      <button class="photo-remove" data-action="remove-photo" data-section="${si}" data-param="${mi}" data-photo="${pi}">&times;</button>
    </div>
  `).join('');

  const photoBtn = photos.length < 3 ? `
    <button class="photo-capture-btn" data-action="add-photo" data-section="${si}" data-param="${mi}" title="Добавить фото">&#128247;</button>
  ` : '';

  return `
    <div class="inspect-param" id="param-${si}-${mi}">
      <div class="inspect-param__label">${escapeHtml(m.name)}</div>
      <div class="inspect-param__unit">${escapeHtml(m.unit || '')}</div>
      <div class="inspect-param__input">${input}</div>
      <div class="inspect-param__required">${m.required ? '*' : ''}</div>
      <div class="inspect-param__photos">
        ${photoBtn}
        <div class="photo-grid">${thumbs}</div>
      </div>
    </div>
  `;
}

function collectValues() {
  // Collect from number/text/select inputs
  document.querySelectorAll('[data-field="actualValue"]').forEach(el => {
    const si = parseInt(el.dataset.section);
    const mi = parseInt(el.dataset.param);
    const m = inspection.sections[si]?.measurements[mi];
    if (!m) return;

    if (m.inputType === 'number') {
      m.actualValue = el.value !== '' ? parseFloat(el.value) : null;
    } else {
      m.actualValue = el.value || null;
    }
  });

  // Notes
  const notesEl = document.getElementById('inspection-notes');
  if (notesEl) inspection.notes = notesEl.value;
}

function updateProgress() {
  const allowedCheckTypes = orderContext?.allowedCheckTypes || null;
  const mySections = allowedCheckTypes
    ? inspection.sections.filter(s => allowedCheckTypes.includes(s.checkType))
    : inspection.sections;
  const totalParams = mySections.reduce((sum, s) => sum + s.measurements.length, 0);
  const filledParams = mySections.reduce((sum, s) =>
    sum + s.measurements.filter(m => m.actualValue !== null && m.actualValue !== '').length, 0);

  const pText = document.getElementById('progress-text');
  const pBar = document.getElementById('progress-bar');
  if (pText) pText.textContent = `Заполнено: ${filledParams} из ${totalParams}`;
  if (pBar) pBar.style.width = `${totalParams > 0 ? Math.round(filledParams/totalParams*100) : 0}%`;
}

export function init() {
  // Cleanup previous document-level listeners
  if (_initAC) _initAC.abort();
  _initAC = new AbortController();
  const _sig = { signal: _initAC.signal };

  // Remove stale photo inputs
  document.querySelectorAll('input[data-photo-input]').forEach(el => el.remove());

  // Boolean toggles
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-bool]');
    if (!btn) return;

    const si = parseInt(btn.dataset.section);
    const mi = parseInt(btn.dataset.param);
    const val = btn.dataset.bool === 'true';

    if (!inspection.sections[si]?.measurements[mi]) return;
    inspection.sections[si].measurements[mi].actualValue = val;

    // Update toggle UI
    const parent = btn.parentElement;
    parent.querySelectorAll('.bool-toggle__option').forEach(b => {
      b.classList.remove('bool-toggle__option--active-yes', 'bool-toggle__option--active-no', 'bool-toggle__option--active');
    });
    btn.classList.add(val ? 'bool-toggle__option--active-yes' : 'bool-toggle__option--active-no');
    updateProgress();
  }, _sig);

  // Unlock handler for selective reinspection
  document.addEventListener('click', (e) => {
    const unlockBtn = e.target.closest('[data-action="unlock"]');
    if (!unlockBtn) return;
    const si = parseInt(unlockBtn.dataset.section);
    const mi = parseInt(unlockBtn.dataset.param);
    const m = inspection.sections[si]?.measurements[mi];
    if (m) {
      m.locked = false;
      m.actualValue = null; // Reset for fresh entry
      // Re-render this parameter in place
      const paramEl = document.getElementById(`param-${si}-${mi}`);
      if (paramEl) {
        const newHtml = renderBlindParam(m, si, mi);
        const temp = document.createElement('div');
        temp.innerHTML = newHtml;
        paramEl.replaceWith(temp.firstElementChild);
      }
      updateProgress();
    }
  }, _sig);

  // Input changes + autosave
  function scheduleAutosave() {
    if (_autosaveTimer) clearTimeout(_autosaveTimer);
    _autosaveTimer = setTimeout(() => {
      collectValues();
      saveInspection(inspection);
      const indicator = document.getElementById('autosave-indicator');
      if (indicator) {
        indicator.textContent = 'Автосохранено ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        indicator.style.opacity = '1';
        setTimeout(() => { if (indicator) indicator.style.opacity = '0.5'; }, 2000);
      }
    }, 5000); // автосохранение через 5 сек после последнего ввода
  }

  document.addEventListener('input', (e) => {
    if (e.target.dataset.field === 'actualValue') {
      collectValues();
      updateProgress();
      scheduleAutosave();
    }
  }, _sig);

  document.addEventListener('change', (e) => {
    if (e.target.dataset.field === 'actualValue') {
      collectValues();
      updateProgress();
      scheduleAutosave();
    }
  }, _sig);

  // Hidden file input for photos
  const photoInput = document.createElement('input');
  photoInput.type = 'file';
  photoInput.accept = 'image/*';
  photoInput.setAttribute('capture', 'environment');
  photoInput.setAttribute('data-photo-input', '1');
  photoInput.style.display = 'none';
  document.body.appendChild(photoInput);
  _initAC.signal.addEventListener('abort', () => photoInput.remove());

  let photoTarget = null; // {si, mi}

  // Photo: add
  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-action="add-photo"]');
    if (addBtn) {
      photoTarget = { si: parseInt(addBtn.dataset.section), mi: parseInt(addBtn.dataset.param) };
      photoInput.value = '';
      photoInput.click();
      return;
    }
    // Photo: remove
    const rmBtn = e.target.closest('[data-action="remove-photo"]');
    if (rmBtn) {
      const si = parseInt(rmBtn.dataset.section);
      const mi = parseInt(rmBtn.dataset.param);
      const pi = parseInt(rmBtn.dataset.photo);
      const m = inspection.sections[si]?.measurements[mi];
      if (m && m.photos) {
        m.photos.splice(pi, 1);
        refreshParamPhotos(si, mi);
      }
      return;
    }
    // Photo: view in modal
    const viewBtn = e.target.closest('[data-action="view-photo"]');
    if (viewBtn) {
      const si = parseInt(viewBtn.dataset.section);
      const mi = parseInt(viewBtn.dataset.param);
      const pi = parseInt(viewBtn.dataset.photo);
      const ph = inspection.sections[si]?.measurements[mi]?.photos?.[pi];
      if (ph) showPhotoModal(ph.dataUrl, ph.caption);
    }
  }, _sig);

  photoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file || !photoTarget) return;
    const savedTarget = { ...photoTarget };
    compressImage(file, 800, 0.7, (dataUrl) => {
      const m = inspection.sections[savedTarget.si]?.measurements[savedTarget.mi];
      if (!m) return;
      if (!m.photos) m.photos = [];
      if (m.photos.length >= 3) return;
      // Show caption prompt
      showCaptionModal(dataUrl, (caption) => {
        m.photos.push({ id: generateId('ph'), dataUrl, caption: caption || '', takenAt: new Date().toISOString() });
        refreshParamPhotos(savedTarget.si, savedTarget.mi);
      });
    });
  });

  // Defect template buttons for notes
  document.querySelectorAll('.defect-note-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const notes = document.getElementById('inspection-notes');
      if (!notes) return;
      const current = notes.value.trim();
      notes.value = current ? current + ', ' + btn.dataset.defect : btn.dataset.defect;
      notes.focus();
    });
  });

  // Section toggle
  document.querySelectorAll('[data-action="toggle"]').forEach(el => {
    el.addEventListener('click', () => {
      const si = el.dataset.section;
      const body = document.getElementById(`section-body-${si}`);
      const icon = document.getElementById(`toggle-icon-${si}`);
      if (body) body.classList.toggle('card__body--collapsed');
      if (icon) icon.classList.toggle('card__toggle--collapsed');
    });
  });

  // Save draft
  document.getElementById('btn-save-draft')?.addEventListener('click', () => {
    collectValues();
    saveInspection(inspection);
    // Update order unit status
    if (orderContext) {
      updateOrderUnit(inspection.id, 'in_progress', null);
    }
    showToast('Черновик сохранён', 'success');
  });

  // Cancel — clear order context
  document.getElementById('btn-cancel-inspection')?.addEventListener('click', () => {
    sessionStorage.removeItem('otk_order_context');
  });

  // Complete inspection
  document.getElementById('btn-complete')?.addEventListener('click', () => {
    collectValues();

    const allowedCheckTypes = orderContext?.allowedCheckTypes || null;
    const allowedSectionIndices = new Set();
    inspection.sections.forEach((sec, si) => {
      if (!allowedCheckTypes || allowedCheckTypes.includes(sec.checkType)) {
        allowedSectionIndices.add(si);
      }
    });

    // Validate required fields only for allowed sections
    for (let si = 0; si < inspection.sections.length; si++) {
      if (!allowedSectionIndices.has(si)) continue;
      const sec = inspection.sections[si];
      for (const m of sec.measurements) {
        if (m.required && (m.actualValue === null || m.actualValue === '') && !m.locked) {
          showToast(`Заполните обязательное поле: "${m.name}"`, 'error');
          return;
        }
      }
    }

    const confirmTitle = allowedCheckTypes ? 'Завершение разделов' : 'Завершение проверки';
    const confirmText = allowedCheckTypes ? 'Завершить ваши разделы проверки?' : 'Завершить проверку и увидеть результат?';

    showConfirm(confirmTitle, confirmText, () => {
      const currentUser = getCurrentUser();

      // Run comparison on allowed sections, mark them with inspector info
      for (let si = 0; si < inspection.sections.length; si++) {
        const sec = inspection.sections[si];
        if (!allowedSectionIndices.has(si)) continue;

        for (const m of sec.measurements) {
          const result = compareValue(m.actualValue, {
            inputType: m.inputType,
            nominal: m.nominal,
            tolerancePlus: m.tolerancePlus,
            toleranceMinus: m.toleranceMinus,
            acceptableValues: m.acceptableValues
          });
          m.result = result.result;
          m.deviation = result.deviation;
        }
        sec.sectionResult = calculateSectionResult(sec.measurements);
        // Per-section inspector tracking
        sec.inspectorId = currentUser.userId;
        sec.inspectorName = currentUser.fullName;
        sec.completedAt = new Date().toISOString();
      }

      // Check if ALL sections are now completed
      const allSectionsCompleted = inspection.sections.every(s => s.completedAt);

      if (allSectionsCompleted) {
        // All sections done — finalize the full inspection
        inspection.overallResult = calculateOverallResult(inspection.sections);
        inspection.status = 'completed';
        inspection.completedAt = new Date().toISOString();
      }
      // else: stay in_progress — other inspectors haven't filled their sections yet

      // Mark previous inspection as superseded (replaced by this reinspection)
      if (inspection.previousInspectionId) {
        const prev = getInspectionById(inspection.previousInspectionId);
        if (prev) {
          prev.superseded = true;
          prev.supersededBy = inspection.id;
          saveInspection(prev);
        }
      }

      saveInspection(inspection);

      addAuditEntry({
        userId: currentUser.userId, userName: currentUser.fullName,
        action: allSectionsCompleted ? 'inspection_completed' : 'inspection_sections_completed',
        entityType: 'inspection', entityId: inspection.id,
        details: allSectionsCompleted
          ? `${inspection.templateName} — ${inspection.overallResult === 'pass' ? 'ГОДЕН' : 'БРАК'}`
          : `${inspection.templateName} — разделы: ${allowedCheckTypes.map(ct => { const t = { geometry: 'Геометрия', hydro: 'Гидроиспытания', visual: 'Визуальный', functional: 'Функциональный', ppi: 'ППИ' }; return t[ct] || ct; }).join(', ')}`
      });

      // Update order unit
      if (orderContext) {
        if (allSectionsCompleted) {
          updateOrderUnit(inspection.id, 'completed', inspection.overallResult);
        } else {
          updateOrderUnit(inspection.id, 'in_progress', null);
        }
        sessionStorage.removeItem('otk_order_context');
        showToast(allSectionsCompleted ? 'Проверка завершена' : 'Ваши разделы завершены', 'success');
        navigate(`/orders/${orderContext.orderId}`);
      } else {
        showToast('Проверка завершена', 'success');
        navigate(`/results/${inspection.id}`);
      }
    });
  });
}

function compressImage(file, maxWidth, quality, callback) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width;
      let h = img.height;
      if (w > maxWidth) { h = (maxWidth / w) * h; w = maxWidth; }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function refreshParamPhotos(si, mi) {
  const m = inspection.sections[si]?.measurements[mi];
  if (!m) return;
  const photos = m.photos || [];
  // Find the param element
  const paramEls = document.querySelectorAll('.inspect-param');
  let idx = 0;
  for (const sec of inspection.sections) {
    for (let j = 0; j < sec.measurements.length; j++) {
      if (sec === inspection.sections[si] && j === mi) {
        const el = paramEls[idx];
        if (!el) return;
        const photosDiv = el.querySelector('.inspect-param__photos');
        if (!photosDiv) return;
        const thumbs = photos.map((ph, pi) => `
          <div class="photo-thumb-wrap">
            <img class="photo-thumb" src="${ph.dataUrl}" alt="Фото" data-action="view-photo" data-section="${si}" data-param="${mi}" data-photo="${pi}">
            <button class="photo-remove" data-action="remove-photo" data-section="${si}" data-param="${mi}" data-photo="${pi}">&times;</button>
          </div>
        `).join('');
        const photoBtn = photos.length < 3 ? `
          <button class="photo-capture-btn" data-action="add-photo" data-section="${si}" data-param="${mi}" title="Добавить фото">&#128247;</button>
        ` : '';
        photosDiv.innerHTML = `${photoBtn}<div class="photo-grid">${thumbs}</div>`;
        return;
      }
      idx++;
    }
  }
}

function showPhotoModal(dataUrl, caption) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div style="max-width:90vw; max-height:90vh; position:relative;">
      <img class="photo-modal-img" src="${dataUrl}" alt="Фото">
      ${caption ? `<div class="photo-caption">${escapeHtml(caption)}</div>` : ''}
      <button class="btn btn--ghost" style="position:absolute; top:0; right:0; color:#fff; font-size:1.5rem;" id="close-photo-modal">&times;</button>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.id === 'close-photo-modal') {
      overlay.remove();
    }
  });
}

const DEFECT_TEMPLATES = [
  'Царапина на поверхности',
  'Скол / выбоина',
  'Коррозия / ржавчина',
  'Дефект покрытия',
  'Несоответствие размеров',
  'Отклонение геометрии',
  'Дефект сварного шва',
  'Течь при испытании',
  'Повреждение упаковки',
  'Отсутствует маркировка',
  'Некомплектность',
  'Дефект резьбы'
];

function renderDefectButtons(targetInputId) {
  return `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
    ${DEFECT_TEMPLATES.map(d => `<button type="button" class="btn btn--ghost btn--sm defect-tpl-btn" data-defect="${escapeHtml(d)}" data-target="${targetInputId}" style="font-size:0.75rem; padding:2px 8px;">${escapeHtml(d)}</button>`).join('')}
  </div>`;
}

function showCaptionModal(dataUrl, callback) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div class="modal" style="max-width:500px;">
      <div class="modal__header">
        <h3>Добавить фото</h3>
      </div>
      <div class="modal__body">
        <img src="${dataUrl}" alt="Фото" style="max-width:100%; max-height:300px; margin-bottom:12px; border:1px solid var(--color-border);">
        <div class="form-group">
          <label class="form-group__label">Описание (необязательно)</label>
          <input class="form-input" id="photo-caption-input" placeholder="Описание дефекта, замечание..." maxlength="200">
          <div style="margin-top:4px; font-size:0.75rem; color:var(--color-text-secondary);">Быстрые шаблоны:</div>
          ${renderDefectButtons('photo-caption-input')}
        </div>
      </div>
      <div class="modal__footer">
        <button class="btn btn--ghost" id="caption-cancel">Без описания</button>
        <button class="btn btn--primary" id="caption-save">Сохранить</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const input = overlay.querySelector('#photo-caption-input');
  input.focus();

  // Defect template buttons
  overlay.querySelectorAll('.defect-tpl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const current = input.value.trim();
      input.value = current ? current + ', ' + btn.dataset.defect : btn.dataset.defect;
      input.focus();
    });
  });

  overlay.querySelector('#caption-save').addEventListener('click', () => {
    const caption = input.value.trim();
    overlay.remove();
    callback(caption);
  });
  overlay.querySelector('#caption-cancel').addEventListener('click', () => {
    overlay.remove();
    callback('');
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      overlay.remove();
      callback(input.value.trim());
    }
  });
}

function updateOrderUnit(inspectionId, status, result) {
  if (!orderContext) return;
  const order = getOrderById(orderContext.orderId);
  if (!order) return;

  const item = order.items.find(it => it.id === orderContext.itemId);
  if (!item) return;

  const unit = item.units.find(u => u.id === orderContext.unitId);
  if (!unit) return;

  unit.inspectionId = inspectionId;
  unit.status = status;
  unit.result = result;

  // Update order status
  const allUnits = order.items.flatMap(it => it.units || []);
  const allCompleted = allUnits.every(u => u.status === 'completed');
  const anyStarted = allUnits.some(u => u.status !== 'pending');

  if (allCompleted) {
    order.status = 'completed';
  } else if (anyStarted) {
    order.status = 'in_progress';
  }

  saveOrder(order);
}
