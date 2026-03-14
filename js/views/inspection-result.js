// ===========================================
// inspection-result.js — Результат проверки
// ===========================================

import { getInspectionById, getOrders, saveInspection } from '../store.js';
import { escapeHtml, formatDateTime, generateId, downloadFile } from '../utils.js';
import { isAdmin, isInspector, getCurrentUser } from '../auth.js';
import { navigate } from '../router.js';
import { showToast } from '../components/toast.js';

export function render(params) {
  const inspection = getInspectionById(params.id);
  if (!inspection) {
    showToast('Проверка не найдена', 'error');
    navigate('/history');
    return '';
  }

  const pi = inspection.productInfo || {};
  const isPass = inspection.overallResult === 'pass';

  const sections = inspection.sections.map(sec => {
    const secPass = sec.sectionResult === 'pass';
    const rows = sec.measurements.map(m => {
      const rowClass = m.result === 'pass' ? 'tr--pass' : m.result === 'fail' ? 'tr--fail' : '';

      let nominalDisplay = '—';
      if (m.inputType === 'number') {
        nominalDisplay = m.nominal != null ? m.nominal : '—';
      } else if (m.inputType === 'boolean') {
        nominalDisplay = m.nominal === true ? 'Да' : m.nominal === false ? 'Нет' : '—';
      } else if (m.inputType === 'select') {
        nominalDisplay = (m.acceptableValues || []).join(', ') || '—';
      }

      let actualDisplay = '—';
      if (m.inputType === 'boolean') {
        actualDisplay = m.actualValue === true || m.actualValue === 'true' ? 'Да' : 'Нет';
      } else {
        actualDisplay = m.actualValue != null ? m.actualValue : '—';
      }

      let tolDisplay = '—';
      if (m.inputType === 'number' && (m.tolerancePlus != null || m.toleranceMinus != null)) {
        tolDisplay = `+${m.tolerancePlus || 0} / -${m.toleranceMinus || 0}`;
      }

      const devDisplay = m.deviation != null ? (m.deviation >= 0 ? `+${m.deviation}` : m.deviation) : '—';

      const resultBadge = m.result === 'pass'
        ? '<span class="badge badge--pass">ГОДЕН</span>'
        : m.result === 'fail'
          ? '<span class="badge badge--fail">БРАК</span>'
          : '<span class="badge badge--neutral">ИНФО</span>';

      const photoThumbs = (m.photos || []).map(ph =>
        `<div class="photo-thumb-wrap">
          <img class="photo-thumb" src="${ph.dataUrl}" alt="Фото" data-photo-url="${ph.dataUrl}" data-photo-caption="${escapeHtml(ph.caption || '')}" style="cursor:pointer;">
          ${ph.caption ? `<div class="photo-thumb-caption">${escapeHtml(ph.caption)}</div>` : ''}
        </div>`
      ).join('');

      return `
        <tr class="${rowClass}">
          <td>${escapeHtml(m.name)}${photoThumbs ? `<div class="photo-grid" style="margin-top:4px;">${photoThumbs}</div>` : ''}</td>
          <td>${escapeHtml(m.unit || '')}</td>
          <td>${nominalDisplay}</td>
          <td>${tolDisplay}</td>
          <td><strong>${actualDisplay}</strong></td>
          <td>${devDisplay}</td>
          <td>${resultBadge}</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="card" style="border-left:4px solid ${secPass ? 'var(--color-pass)' : 'var(--color-fail)'};">
        <div class="card__header">
          <h3 class="card__title">
            ${escapeHtml(sec.title)}
            ${secPass
              ? '<span class="badge badge--pass" style="margin-left:8px;">ГОДЕН</span>'
              : '<span class="badge badge--fail" style="margin-left:8px;">БРАК</span>'}
          </h3>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Параметр</th>
                <th>Ед.</th>
                <th>Номинал</th>
                <th>Допуск</th>
                <th>Факт</th>
                <th>Отклон.</th>
                <th>Результат</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Результат проверки</h1>
      <div class="page-header__actions no-print">
        <button class="btn btn--outline" onclick="window.print()">&#128424; Печать / PDF</button>
        <button class="btn btn--outline" id="btn-export-result-csv">&#128190; CSV</button>
        <a href="#/history" class="btn btn--ghost">К журналу</a>
      </div>
    </div>

    <div class="product-info">
      <div class="product-info__item">
        <div class="product-info__label">Номер проверки</div>
        <div class="product-info__value">${inspection.id}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Дата</div>
        <div class="product-info__value">${formatDateTime(inspection.completedAt || inspection.startedAt)}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Инспектор</div>
        <div class="product-info__value">${escapeHtml(inspection.inspectorName)}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Шаблон</div>
        <div class="product-info__value">${escapeHtml(inspection.templateName)}</div>
      </div>
      <div class="product-info__item">
        <div class="product-info__label">Тип изделия</div>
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
      <div class="product-info__item">
        <div class="product-info__label">Производитель</div>
        <div class="product-info__value">${escapeHtml(pi.manufacturer || '—')}</div>
      </div>
    </div>

    <div style="text-align:center; margin:24px 0;">
      <div class="result-badge result-badge--${isPass ? 'pass' : 'fail'}">
        ${isPass ? '&#10003; ГОДЕН' : '&#10007; БРАК'}
      </div>
    </div>

    ${sections}

    ${inspection.notes ? `
      <div class="card">
        <div class="card__header"><h3 class="card__title">Примечания</h3></div>
        <div class="card__body"><p>${escapeHtml(inspection.notes)}</p></div>
      </div>
    ` : ''}

    <!-- Комментарии -->
    <div class="card" id="comments-card">
      <div class="card__header"><h3 class="card__title">&#128172; Комментарии</h3></div>
      <div class="card__body">
        <div id="comments-list">${renderComments(inspection.comments || [])}</div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <input class="form-input" id="comment-input" placeholder="Добавить комментарий..." style="flex:1;">
          <button class="btn btn--primary btn--sm" id="btn-add-comment">Отправить</button>
        </div>
      </div>
    </div>

    ${inspection.previousInspectionId ? `
      <div style="margin-top:12px; font-size:0.85rem; opacity:0.7;">
        Перепроверка — предыдущая проверка:
        <a href="#/results/${inspection.previousInspectionId}" style="color:var(--color-primary);">${inspection.previousInspectionId}</a>
      </div>
    ` : ''}

    ${isInspector() ? `
      <div style="display:flex; gap:12px; margin-top:24px; flex-wrap:wrap;" class="no-print">
        <button class="btn btn--outline btn--lg" id="btn-reinspect-full">&#8635; Перепроверить всё</button>
        <button class="btn btn--outline btn--lg" id="btn-reinspect-selective">&#9745; Перепроверить выборочно</button>
      </div>
    ` : ''}

    <div class="report-signatures" style="display:none;">
      <div class="report-signature">Инспектор ОТК: _________________ / ${escapeHtml(inspection.inspectorName)} /</div>
      <div class="report-signature">Ведущий инженер: _________________ / _________________ /</div>
    </div>
  `;
}

function renderComments(comments) {
  if (!comments || comments.length === 0) {
    return '<div style="color:var(--color-text-secondary); font-size:0.85rem;">Комментариев пока нет</div>';
  }
  return comments.map(c => `
    <div style="padding:8px 0; border-bottom:1px solid var(--color-border-light);">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="font-size:0.85rem;">${escapeHtml(c.userName)}</strong>
        <span style="font-size:0.75rem; color:var(--color-text-secondary);">${formatDateTime(c.createdAt)}</span>
      </div>
      <div style="font-size:0.9rem; margin-top:4px;">${escapeHtml(c.text)}</div>
    </div>
  `).join('');
}

function findOrderContextByInspection(inspectionId) {
  const orders = getOrders();
  for (const order of orders) {
    for (const item of order.items) {
      for (const unit of (item.units || [])) {
        if (unit.inspectionId === inspectionId) {
          return { orderId: order.id, itemId: item.id, unitId: unit.id, templateId: item.templateId };
        }
      }
    }
  }
  return null;
}

export function init(params) {
  const inspectionId = params.id;

  // Reinspect buttons
  const setupReinspect = (mode) => {
    const ctx = findOrderContextByInspection(inspectionId);
    if (!ctx) {
      showToast('Не удалось найти партию для этой проверки', 'error');
      return;
    }
    sessionStorage.setItem('otk_order_context', JSON.stringify({
      orderId: ctx.orderId,
      itemId: ctx.itemId,
      unitId: ctx.unitId
    }));
    sessionStorage.setItem('otk_reinspect', JSON.stringify({
      previousInspectionId: inspectionId,
      mode
    }));
    navigate(`/inspect/${ctx.templateId}`);
  };

  document.getElementById('btn-reinspect-full')?.addEventListener('click', () => setupReinspect('full'));
  document.getElementById('btn-reinspect-selective')?.addEventListener('click', () => setupReinspect('selective'));

  // Комментарии
  const commentInput = document.getElementById('comment-input');
  document.getElementById('btn-add-comment')?.addEventListener('click', () => {
    const text = (commentInput?.value || '').trim();
    if (!text) return;
    const user = getCurrentUser();
    const insp = getInspectionById(inspectionId);
    if (!insp) return;
    if (!insp.comments) insp.comments = [];
    insp.comments.push({
      id: generateId('cmt'),
      userId: user.userId,
      userName: user.fullName,
      text,
      createdAt: new Date().toISOString()
    });
    saveInspection(insp);
    commentInput.value = '';
    const list = document.getElementById('comments-list');
    if (list) list.innerHTML = renderComments(insp.comments);
    showToast('Комментарий добавлен', 'success');
  });
  commentInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('btn-add-comment')?.click();
  });

  // CSV export of single inspection
  document.getElementById('btn-export-result-csv')?.addEventListener('click', () => {
    const insp = getInspectionById(inspectionId);
    if (!insp) return;
    const headers = ['Секция', 'Параметр', 'Ед.', 'Номинал', 'Допуск+', 'Допуск-', 'Факт', 'Отклонение', 'Результат'];
    const rows = [];
    (insp.sections || []).forEach(sec => {
      (sec.measurements || []).forEach(m => {
        rows.push([
          sec.title || '', m.name || '', m.unit || '',
          m.nominal != null ? m.nominal : '', m.tolerancePlus ?? '', m.toleranceMinus ?? '',
          m.actualValue != null ? m.actualValue : '', m.deviation ?? '',
          m.result === 'pass' ? 'ГОДЕН' : m.result === 'fail' ? 'БРАК' : 'ИНФО'
        ]);
      });
    });
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    downloadFile('\uFEFF' + csv, `inspection_${insp.id}.csv`, 'text/csv;charset=utf-8');
    showToast('CSV экспортирован', 'success');
  });

  // Photo modal on thumbnail click
  document.addEventListener('click', (e) => {
    const thumb = e.target.closest('[data-photo-url]');
    if (!thumb) return;
    const url = thumb.dataset.photoUrl;
    const caption = thumb.dataset.photoCaption || '';
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.innerHTML = `
      <div style="max-width:90vw; max-height:90vh; position:relative;">
        <img class="photo-modal-img" src="${url}" alt="Фото">
        ${caption ? `<div class="photo-caption">${escapeHtml(caption)}</div>` : ''}
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', () => overlay.remove());
  });
}
