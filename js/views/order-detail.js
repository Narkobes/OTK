// ===========================================
// order-detail.js — Просмотр заказа / Работа инспектора
// ===========================================

import { getOrderById, saveOrder, getUsers, getUserById, addAuditEntry, getOrderInspectorIds, getInspectorSections, getInspectionById } from '../store.js';
import { escapeHtml, formatDate, formatDateTime, daysUntilDeadline, generateId, CHECK_TYPES, getCheckTypeName } from '../utils.js';
import { isAdmin, isSales, isInspector, isVed, isSuperuser, getCurrentUser } from '../auth.js';
import { navigate, handleRoute } from '../router.js';
import { showToast } from '../components/toast.js';
import { drawQR } from '../utils/qr.js';

export function render(params) {
  const order = getOrderById(params.id);
  if (!order) {
    showToast('Партия не найдена', 'error');
    navigate('/orders');
    return '<div></div>';
  }

  const totalUnits = order.items.reduce((sum, it) => sum + (it.units?.length || 0), 0);
  const doneUnits = order.items.reduce((sum, it) =>
    sum + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
  const progress = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;

  const sales = isSales();
  const admin = isAdmin();
  const inspector = isInspector();
  const ved = isVed();
  const su = isSuperuser();
  const adminLike = admin || ved || su; // admin, ved, superuser can manage orders
  const user = getCurrentUser();

  const statusLabels = {
    pending: '<span class="badge badge--warning">ОЖИДАЕТ</span>',
    in_progress: '<span class="badge badge--info">В РАБОТЕ</span>',
    completed: '<span class="badge badge--pass">ЗАВЕРШЁН</span>'
  };

  const priorityLabels = {
    urgent: '<span class="badge badge--priority-urgent"><span class="priority-dot priority-dot--urgent"></span>СРОЧНЫЙ</span>',
    high: '<span class="badge badge--priority-high"><span class="priority-dot priority-dot--high"></span>ВЫСОКИЙ</span>',
    normal: ''
  };

  const unitStatusLabels = {
    pending: '<span class="badge badge--warning">ОЖИДАЕТ</span>',
    in_progress: '<span class="badge badge--info">В РАБОТЕ</span>',
    completed: '<span class="badge badge--pass">ПРОВЕРЕН</span>'
  };

  const resultBadge = (result) => {
    if (result === 'pass') return '<span class="badge badge--pass">ГОДЕН</span>';
    if (result === 'fail') return '<span class="badge badge--fail">БРАК</span>';
    return '';
  };

  // Deadline info
  const days = daysUntilDeadline(order.deadline);
  let deadlineDisplay = '—';
  if (order.deadline) {
    if (order.status === 'completed') {
      deadlineDisplay = formatDate(order.deadline);
    } else if (days !== null && days < 0) {
      deadlineDisplay = `${formatDate(order.deadline)} <span class="badge badge--fail">ПРОСРОЧЕН (${Math.abs(days)} дн.)</span>`;
    } else if (days !== null && days <= 3) {
      deadlineDisplay = `<span class="text--warning">${formatDate(order.deadline)} (осталось ${days} дн.)</span>`;
    } else if (days !== null) {
      deadlineDisplay = `${formatDate(order.deadline)} (осталось ${days} дн.)`;
    }
  }

  // Inspector info
  const assignedIds = getOrderInspectorIds(order);
  const inspectors = getUsers().filter(u => u.role === 'inspector' && u.active);
  const sa = order.sectionAssignments || {};
  const shortNames = { geometry: 'Геом', hydro: 'Гидро', visual: 'Визуал', functional: 'Функц', ppi: 'ППИ' };

  let inspectorControl;
  if (adminLike) {
    const headerCells = CHECK_TYPES.map(ct => `<th title="${ct.name}">${shortNames[ct.id] || ct.id}</th>`).join('');
    const rows = inspectors.map(u => {
      const hasAll = assignedIds.includes(u.id) && Object.keys(sa).length === 0 && assignedIds.length > 0;
      const cells = CHECK_TYPES.map(ct => {
        const assigned = sa[ct.id]?.includes(u.id) || false;
        return `<td><input type="checkbox" class="section-assign-cb" data-check-type="${ct.id}" data-inspector-id="${u.id}" ${assigned || hasAll ? 'checked' : ''} ${hasAll ? 'disabled' : ''}></td>`;
      }).join('');
      return `<tr><td>${escapeHtml(u.fullName)}</td>${cells}<td><input type="checkbox" class="section-assign-all" data-inspector-id="${u.id}" ${hasAll ? 'checked' : ''}></td></tr>`;
    }).join('');
    inspectorControl = `<table class="section-assign-matrix" id="order-inspector-list" data-order-id="${order.id}">
      <thead><tr><th>Инспектор</th>${headerCells}<th>Все</th></tr></thead>
      <tbody>${rows}</tbody></table>`;
  } else if (inspector) {
    const user = getCurrentUser();
    const mySections = getInspectorSections(order, user.userId);
    const sectionNames = mySections ? mySections.map(ct => getCheckTypeName(ct)).join(', ') : 'Все разделы';
    inspectorControl = `<div><strong>Ваши разделы:</strong> ${sectionNames}</div>`;
  } else {
    const assignedNames = assignedIds.map(id => getUserById(id)).filter(Boolean);
    inspectorControl = `<div>${assignedNames.length > 0 ? assignedNames.map(u => escapeHtml(u.fullName)).join(', ') : '—'}</div>`;
  }

  // Сортировка позиций по приоритету: urgent → high → normal
  const pw = { urgent: 0, high: 1, normal: 2 };
  const sortedItems = [...order.items].sort((a, b) => {
    const pa = pw[a.priority] ?? 2;
    const pb = pw[b.priority] ?? 2;
    return pa - pb;
  });

  const itemCards = sortedItems.map((item, itemIdx) => {
    const itemDone = item.units?.filter(u => u.status === 'completed').length || 0;
    const itemTotal = item.units?.length || 0;
    const itemPriority = item.priority || 'normal';

    const unitRows = (item.units || []).map(unit => {
      let actionBtn = '';
      // Section badges for in_progress inspections
      let sectionBadges = '';
      if (unit.inspectionId) {
        const insp = getInspectionById(unit.inspectionId);
        if (insp) {
          sectionBadges = insp.sections.map(sec => {
            const done = sec.sectionResult !== null;
            const shortName = (shortNames[sec.checkType] || sec.title).substring(0, 6);
            return done
              ? `<span class="section-badge section-badge--done">${shortName} ✓</span>`
              : `<span class="section-badge section-badge--pending">${shortName}</span>`;
          }).join(' ');
        }
      }

      if (unit.status === 'completed' && unit.inspectionId) {
        actionBtn = `
          <button class="btn btn--ghost btn--sm" data-action="view-result" data-inspection-id="${unit.inspectionId}">Результат</button>
          ${inspector ? `<button class="btn btn--outline btn--sm" data-action="reinspect"
            data-order-id="${order.id}" data-item-id="${item.id}" data-unit-id="${unit.id}"
            data-template-id="${item.templateId}" data-inspection-id="${unit.inspectionId}"
            data-mode="full">&#8635; Перепроверить</button>` : ''}
        `;
      } else if (inspector) {
        actionBtn = `<button class="btn btn--primary btn--sm" data-action="inspect" data-order-id="${order.id}" data-item-id="${item.id}" data-unit-id="${unit.id}" data-template-id="${item.templateId}" ${unit.inspectionId ? `data-resume-inspection="${unit.inspectionId}"` : ''}>Проверить</button>`;
      }

      const qrBtn = `<button class="btn btn--ghost btn--sm" data-action="show-qr" data-order-id="${order.id}" data-unit-id="${unit.id}" data-unit-num="${unit.unitNumber}" data-item-name="${escapeHtml(item.nomenclatureName)}" ${unit.inspectionId ? `data-inspection-id="${unit.inspectionId}"` : ''} title="QR-код">&#9635;</button>`;

      return `
        <tr>
          <td style="text-align:center;">${unit.unitNumber}</td>
          <td>${unitStatusLabels[unit.status] || unit.status} ${resultBadge(unit.result)} ${sectionBadges}</td>
          <td>${actionBtn} ${qrBtn}</td>
        </tr>
      `;
    }).join('');

    // Dropdown приоритета для sales/admin/ved
    const priorityControl = (sales || adminLike)
      ? `<select class="form-input form-input--sm item-priority-select" data-item-id="${item.id}" data-item-idx="${order.items.indexOf(item)}" data-order-id="${order.id}" style="width:130px; margin-left:8px;">
           <option value="normal" ${itemPriority === 'normal' ? 'selected' : ''}>Обычный</option>
           <option value="high" ${itemPriority === 'high' ? 'selected' : ''}>Высокий</option>
           <option value="urgent" ${itemPriority === 'urgent' ? 'selected' : ''}>Срочный</option>
         </select>`
      : (priorityLabels[itemPriority] || '');

    // Sales/superuser видят только заголовок позиции + приоритет (без таблицы единиц)
    const unitsTable = (sales || su) ? '' : `
        <div class="card__body" style="padding:0;">
          <table class="table" style="margin:0;">
            <thead>
              <tr>
                <th style="width:60px; text-align:center;">#</th>
                <th>Статус</th>
                <th style="width:220px;">Действие</th>
              </tr>
            </thead>
            <tbody>${unitRows}</tbody>
          </table>
        </div>`;

    return `
      <div class="card" style="margin-top:16px; ${itemPriority === 'urgent' ? 'border-left:3px solid var(--color-fail); background:var(--color-fail-bg);' : itemPriority === 'high' ? 'border-left:3px solid var(--color-warning); background:var(--color-warning-bg);' : ''}">
        <div class="card__header">
          <h3 class="card__title" style="font-size:1em;">
            Позиция ${itemIdx + 1}: ${escapeHtml(item.nomenclatureId)} &mdash; ${escapeHtml(item.nomenclatureName)}
            ${!(sales || adminLike) ? (priorityLabels[itemPriority] || '') : ''}
          </h3>
          <span style="font-size:0.85em; opacity:0.7; display:flex; align-items:center; gap:8px;">
            ${escapeHtml(item.templateName)} | ${itemTotal} шт. (${itemDone} проверено)
            ${priorityControl}
          </span>
        </div>
        ${unitsTable}
      </div>
    `;
  }).join('');

  // Dropdown приоритета заказа для sales/admin/ved
  const orderPriorityControl = (sales || adminLike)
    ? `<select class="form-input form-input--sm" id="order-priority-select" data-order-id="${order.id}" style="width:130px; margin-top:4px;">
         <option value="normal" ${(order.priority || 'normal') === 'normal' ? 'selected' : ''}>Обычный</option>
         <option value="high" ${order.priority === 'high' ? 'selected' : ''}>Высокий</option>
         <option value="urgent" ${order.priority === 'urgent' ? 'selected' : ''}>Срочный</option>
       </select>`
    : `<div>${priorityLabels[order.priority] || ''}</div>`;

  // Comments section
  const comments = (order.comments || []).slice().reverse();
  const roleBadge = (role) => {
    if (role === 'admin') return '<span class="badge badge--info" style="font-size:0.7em;">Админ</span>';
    if (role === 'sales') return '<span class="badge badge--warning" style="font-size:0.7em;">Продажи</span>';
    if (role === 'ved') return '<span class="badge badge--neutral" style="font-size:0.7em; background:#F3E8FF; color:#7C3AED;">ВЭД</span>';
    if (role === 'superuser') return '<span class="badge badge--neutral" style="font-size:0.7em; background:#E0F2FE; color:#0369A1;">СУ</span>';
    return '<span class="badge badge--neutral" style="font-size:0.7em;">Инспектор</span>';
  };

  const commentsHtml = comments.map(c => `
    <div class="comment-item">
      <div class="comment-meta">
        <strong>${escapeHtml(c.userName)}</strong> ${roleBadge(c.userRole)}
        <span class="comment-date">${formatDateTime(c.createdAt)}</span>
      </div>
      <div class="comment-text">${escapeHtml(c.text)}</div>
    </div>
  `).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Партия: ${escapeHtml(order.contractNumber)}</h1>
      <div class="page-header__actions">
        <button class="btn btn--outline" id="btn-back-orders">&larr; К списку</button>
      </div>
    </div>

    <div class="card">
      <div class="card__body">
        <div class="form-row" style="gap:32px; flex-wrap:wrap;">
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Поставщик</div>
            <div style="font-weight:bold;">${escapeHtml(order.supplier)}</div>
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Контракт</div>
            <div style="font-weight:bold;">${escapeHtml(order.contractNumber)}</div>
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Дата создания</div>
            <div>${formatDate(order.createdAt)}</div>
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Статус</div>
            <div>${statusLabels[order.status] || order.status}</div>
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Приоритет партии</div>
            ${orderPriorityControl}
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Срок</div>
            <div>${deadlineDisplay}</div>
          </div>
          <div>
            <div style="font-size:0.8em; opacity:0.6; margin-bottom:4px;">Инспектор</div>
            ${inspectorControl}
          </div>
        </div>
        <div style="margin-top:16px;">
          <div style="font-size:0.8em; text-transform:uppercase; letter-spacing:0.5px; opacity:0.6; margin-bottom:6px;">Прогресс: ${doneUnits} из ${totalUnits} единиц (${progress}%)</div>
          <div class="progress-bar" style="height:10px;">
            <div class="progress-bar__fill ${progress === 100 ? 'progress-bar__fill--pass' : ''}" style="width:${progress}%;"></div>
          </div>
        </div>
      </div>
    </div>

    ${itemCards}

    <div class="card" style="margin-top:24px;">
      <div class="card__header">
        <h3 class="card__title">Комментарии (${comments.length})</h3>
      </div>
      <div class="card__body">
        <div class="comment-form" style="margin-bottom:16px;">
          <textarea class="form-input" id="comment-text" rows="2" placeholder="Написать комментарий..."></textarea>
          <button class="btn btn--primary btn--sm" id="btn-add-comment" style="margin-top:8px;">Отправить</button>
        </div>
        <div class="comment-thread" id="comment-thread">
          ${comments.length === 0 ? '<div style="opacity:0.5; font-size:0.9em;">Нет комментариев</div>' : commentsHtml}
        </div>
      </div>
    </div>
  `;
}

let _orderDetailClickHandler = null;

export function init(params) {
  const user = getCurrentUser();

  document.getElementById('btn-back-orders')?.addEventListener('click', () => {
    navigate('/orders');
  });

  // Приоритет заказа — dropdown для sales/admin
  document.getElementById('order-priority-select')?.addEventListener('change', (e) => {
    const orderId = e.target.dataset.orderId;
    const order = getOrderById(orderId);
    if (!order) return;
    const oldPriority = order.priority;
    order.priority = e.target.value;
    saveOrder(order);
    addAuditEntry({
      userId: user.userId, userName: user.fullName,
      action: 'priority_changed', entityType: 'order', entityId: orderId,
      details: `Приоритет партии: ${oldPriority} → ${e.target.value}`
    });
    showToast('Приоритет партии обновлён', 'success');
  });

  // Назначение инспекторов — admin (checkbox list)
  document.querySelectorAll('#order-inspector-list input[type="checkbox"]')?.forEach(cb => {
    cb.addEventListener('change', () => {
      const listEl = document.getElementById('order-inspector-list');
      if (!listEl) return;
      const orderId = listEl.dataset.orderId;
      const order = getOrderById(orderId);
      if (!order) return;
      const selected = [...document.querySelectorAll('#order-inspector-list input:checked')].map(c => c.value);
      order.assignedInspectorIds = selected;
      saveOrder(order);
      const names = selected.map(id => {
        const u = getUserById(id);
        return u ? u.fullName : id;
      });
      addAuditEntry({
        userId: user.userId, userName: user.fullName,
        action: 'inspector_assigned', entityType: 'order', entityId: orderId,
        details: `Инспекторы: ${names.length > 0 ? names.join(', ') : 'сняты'}`
      });
      showToast('Инспекторы обновлены', 'success');
    });
  });

  // Приоритет позиций — dropdown для sales/admin
  document.querySelectorAll('.item-priority-select').forEach(sel => {
    sel.addEventListener('change', (e) => {
      const orderId = e.target.dataset.orderId;
      const itemId = e.target.dataset.itemId;
      const itemIdx = parseInt(e.target.dataset.itemIdx, 10);
      const order = getOrderById(orderId);
      if (!order) return;
      const item = (itemId && itemId !== 'undefined')
        ? order.items.find(it => it.id === itemId)
        : order.items[itemIdx];
      if (!item) return;
      const oldPriority = item.priority;
      item.priority = e.target.value;
      saveOrder(order);
      addAuditEntry({
        userId: user.userId, userName: user.fullName,
        action: 'priority_changed', entityType: 'item', entityId: item.id || itemId,
        details: `Приоритет позиции ${item.nomenclatureId}: ${oldPriority} → ${e.target.value}`
      });
      showToast('Приоритет позиции обновлён', 'success');
      handleRoute();
    });
  });

  // Комментарий — добавление
  document.getElementById('btn-add-comment')?.addEventListener('click', () => {
    const textarea = document.getElementById('comment-text');
    const text = textarea?.value.trim();
    if (!text) { showToast('Введите текст комментария', 'error'); return; }

    const order = getOrderById(params.id);
    if (!order) return;

    if (!order.comments) order.comments = [];
    const comment = {
      id: generateId('cmt'),
      userId: user.userId,
      userName: user.fullName,
      userRole: user.role,
      text,
      createdAt: new Date().toISOString()
    };
    order.comments.push(comment);
    saveOrder(order);

    addAuditEntry({
      userId: user.userId, userName: user.fullName,
      action: 'comment_added', entityType: 'order', entityId: order.id,
      details: text.slice(0, 80)
    });

    showToast('Комментарий добавлен', 'success');

    // Refresh comment thread
    textarea.value = '';
    const thread = document.getElementById('comment-thread');
    if (thread) {
      const roleBadge = (role) => {
        if (role === 'admin') return '<span class="badge badge--info" style="font-size:0.7em;">Админ</span>';
        if (role === 'sales') return '<span class="badge badge--warning" style="font-size:0.7em;">Продажи</span>';
        if (role === 'ved') return '<span class="badge badge--neutral" style="font-size:0.7em; background:#F3E8FF; color:#7C3AED;">ВЭД</span>';
        if (role === 'superuser') return '<span class="badge badge--neutral" style="font-size:0.7em; background:#E0F2FE; color:#0369A1;">СУ</span>';
        return '<span class="badge badge--neutral" style="font-size:0.7em;">Инспектор</span>';
      };
      const allComments = order.comments.slice().reverse();
      thread.innerHTML = allComments.map(c => `
        <div class="comment-item">
          <div class="comment-meta">
            <strong>${escapeHtml(c.userName)}</strong> ${roleBadge(c.userRole)}
            <span class="comment-date">${formatDateTime(c.createdAt)}</span>
          </div>
          <div class="comment-text">${escapeHtml(c.text)}</div>
        </div>
      `).join('');
    }
  });

  // Remove previous handler to prevent stacking
  if (_orderDetailClickHandler) {
    document.removeEventListener('click', _orderDetailClickHandler);
  }

  _orderDetailClickHandler = function(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;

    if (action === 'inspect') {
      const order = getOrderById(btn.dataset.orderId);
      const currentUser = getCurrentUser();
      let allowedCheckTypes = null;
      if (order && currentUser) {
        allowedCheckTypes = getInspectorSections(order, currentUser.userId);
      }
      const ctx = {
        orderId: btn.dataset.orderId,
        itemId: btn.dataset.itemId,
        unitId: btn.dataset.unitId,
        allowedCheckTypes: allowedCheckTypes,
        resumeInspectionId: btn.dataset.resumeInspection || null
      };
      sessionStorage.setItem('otk_order_context', JSON.stringify(ctx));
      navigate(`/inspect/${btn.dataset.templateId}`);
    } else if (action === 'reinspect') {
      const ctx = {
        orderId: btn.dataset.orderId,
        itemId: btn.dataset.itemId,
        unitId: btn.dataset.unitId
      };
      sessionStorage.setItem('otk_order_context', JSON.stringify(ctx));
      sessionStorage.setItem('otk_reinspect', JSON.stringify({
        previousInspectionId: btn.dataset.inspectionId,
        mode: btn.dataset.mode
      }));
      navigate(`/inspect/${btn.dataset.templateId}`);
    } else if (action === 'view-result') {
      navigate(`/results/${btn.dataset.inspectionId}`);
    } else if (action === 'show-qr') {
      showQRModal(btn);
    }
  };

  document.addEventListener('click', _orderDetailClickHandler);

  // Matrix change handler for inline section assignment editing (admin only)
  const matrix = document.querySelector('.section-assign-matrix');
  if (matrix) {
    const orderId = matrix.dataset.orderId;
    matrix.addEventListener('change', (e) => {
      const order = getOrderById(orderId);
      if (!order) return;

      // Handle "Все" (all) checkbox
      if (e.target.classList.contains('section-assign-all')) {
        const uid = e.target.dataset.inspectorId;
        const checked = e.target.checked;
        matrix.querySelectorAll(`.section-assign-cb[data-inspector-id="${uid}"]`).forEach(cb => {
          cb.checked = checked;
        });
      }

      // Handle individual section checkbox — uncheck "Все" if needed
      if (e.target.classList.contains('section-assign-cb')) {
        const uid = e.target.dataset.inspectorId;
        const allCb = matrix.querySelector(`.section-assign-all[data-inspector-id="${uid}"]`);
        if (allCb && !e.target.checked) {
          allCb.checked = false;
        }
      }

      // Collect and save section assignments
      const sectionAssignments = {};
      const allInspectorIds = new Set();
      matrix.querySelectorAll('.section-assign-cb:checked').forEach(cb => {
        const ct = cb.dataset.checkType;
        const uid = cb.dataset.inspectorId;
        if (!sectionAssignments[ct]) sectionAssignments[ct] = [];
        if (!sectionAssignments[ct].includes(uid)) sectionAssignments[ct].push(uid);
        allInspectorIds.add(uid);
      });
      matrix.querySelectorAll('.section-assign-all:checked').forEach(cb => {
        const uid = cb.dataset.inspectorId;
        allInspectorIds.add(uid);
        CHECK_TYPES.forEach(ct => {
          if (!sectionAssignments[ct.id]) sectionAssignments[ct.id] = [];
          if (!sectionAssignments[ct.id].includes(uid)) sectionAssignments[ct.id].push(uid);
        });
      });

      order.sectionAssignments = sectionAssignments;
      order.assignedInspectorIds = [...allInspectorIds];
      saveOrder(order);
    });
  }
}

function showQRModal(btn) {
  const orderId = btn.dataset.orderId;
  const unitId = btn.dataset.unitId;
  const unitNum = btn.dataset.unitNum;
  const itemName = btn.dataset.itemName;
  const inspectionId = btn.dataset.inspectionId || '';

  // QR encodes a link to the inspection result or order+unit
  const qrText = inspectionId
    ? `#/results/${inspectionId}`
    : `#/orders/${orderId}`;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div class="modal" style="max-width:360px; text-align:center;">
      <div class="modal__header">
        <h3>QR-код: ${itemName} #${unitNum}</h3>
      </div>
      <div class="modal__body" style="display:flex; flex-direction:column; align-items:center; gap:12px;">
        <canvas id="unit-qr-canvas" width="200" height="200" style="width:200px; height:200px; background:#fff;"></canvas>
        <div style="font-size:0.8em; opacity:0.6; word-break:break-all;">${escapeHtml(qrText)}</div>
      </div>
      <div class="modal__footer">
        <button class="btn btn--ghost" id="qr-close">Закрыть</button>
        <button class="btn btn--primary" id="qr-print">&#128424; Печать</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // Draw QR code
  const canvas = document.getElementById('unit-qr-canvas');
  if (canvas) {
    try {
      drawQR(canvas, qrText, 400);
    } catch (e) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 200, 200);
      ctx.fillStyle = '#000';
      ctx.font = '14px monospace';
      ctx.fillText('QR error', 60, 100);
    }
  }

  document.getElementById('qr-close')?.addEventListener('click', () => overlay.remove());
  document.getElementById('qr-print')?.addEventListener('click', () => {
    const printWin = window.open('', '_blank', 'width=400,height=500');
    if (printWin) {
      const imgData = canvas.toDataURL('image/png');
      printWin.document.write(`
        <html><head><title>QR — ${itemName} #${unitNum}</title>
        <style>body{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:monospace;}</style>
        </head><body>
          <h3>${itemName} #${unitNum}</h3>
          <img src="${imgData}" style="width:250px;height:250px;">
          <p style="font-size:10px;color:#666;">${qrText}</p>
        </body></html>
      `);
      printWin.document.close();
      printWin.focus();
      printWin.print();
    }
  });
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
}
