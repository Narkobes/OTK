// ===========================================
// order-list.js — Список заказов
// ===========================================

import { getOrders, deleteOrder, saveOrder, getUsers, getOrderInspectorIds } from '../store.js';
import { escapeHtml, formatDate, daysUntilDeadline, downloadFile } from '../utils.js';
import { getCurrentUser, isAdmin, isInspector, isSales, isVed, isSuperuser, getUserDepartment, isAdminLike } from '../auth.js';
import { navigate } from '../router.js';
import { showConfirm, showModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

let _selectedIds = new Set();

export function render() {
  const admin = isAdmin();
  const sales = isSales();
  const ved = isVed();
  const su = isSuperuser();

  return `
    <div class="page-header">
      <h1 class="page-header__title">${ved ? 'Партии ППИ на контроль' : 'Партии на контроль'}</h1>
      <div class="page-header__actions">
        <button class="btn btn--outline btn--sm" id="btn-export-orders-csv">&#128190; Экспорт CSV</button>
        ${(admin || ved || su) ? `<button class="btn btn--primary" id="btn-new-order">+ Создать ${ved ? 'партию ППИ' : 'партию'}</button>` : ''}
      </div>
    </div>

    <div class="filters-bar" id="order-filters-bar">
      <div class="form-group" style="margin:0;">
        <input class="form-input form-input--sm" id="of-supplier" placeholder="Поставщик">
      </div>
      <div class="form-group" style="margin:0;">
        <select class="form-input form-input--sm" id="of-status">
          <option value="">Все статусы</option>
          <option value="pending">Ожидает</option>
          <option value="in_progress">В работе</option>
          <option value="completed">Завершён</option>
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <select class="form-input form-input--sm" id="of-priority">
          <option value="">Все приоритеты</option>
          <option value="urgent">Срочный</option>
          <option value="high">Высокий</option>
          <option value="normal">Обычный</option>
        </select>
      </div>
      <div class="form-group" style="margin:0; min-width:130px;">
        <input class="form-input form-input--sm" type="date" id="of-date-from" placeholder="Дата с">
      </div>
      <div class="form-group" style="margin:0; min-width:130px;">
        <input class="form-input form-input--sm" type="date" id="of-date-to" placeholder="Дата по">
      </div>
      <button class="btn btn--primary btn--sm" id="btn-of-filter">Найти</button>
      <button class="btn btn--ghost btn--sm" id="btn-of-reset">Сбросить</button>
    </div>

    <div id="batch-actions-bar" style="display:none;"></div>
    <div id="orders-table-container"></div>
  `;
}

function getFilteredOrders() {
  const f = {
    supplier: document.getElementById('of-supplier')?.value || '',
    status: document.getElementById('of-status')?.value || '',
    priority: document.getElementById('of-priority')?.value || '',
    dateFrom: document.getElementById('of-date-from')?.value || '',
    dateTo: document.getElementById('of-date-to')?.value || ''
  };

  const admin = isAdmin();
  const sales = isSales();
  const ved = isVed();
  const su = isSuperuser();
  const dept = getUserDepartment();

  const filters = {};
  if (f.supplier) filters.supplier = f.supplier;
  if (f.status) filters.status = f.status;
  if (f.priority) filters.priority = f.priority;
  if (f.dateFrom) filters.dateFrom = f.dateFrom;
  if (f.dateTo) filters.dateTo = f.dateTo + 'T23:59:59';

  // Department scoping: admin sees otk, ved sees ved, superuser sees all
  if (dept) filters.department = dept;

  let orders = getOrders(filters);

  // Inspector видит только pending/in_progress
  if (!admin && !sales && !ved && !su && !f.status) {
    orders = orders.filter(o => o.status === 'pending' || o.status === 'in_progress');
  }

  return orders;
}

function renderTable(orders) {
  const admin = isAdmin();
  const ved = isVed();
  const su = isSuperuser();
  const inspector = isInspector();
  const canDelete = admin || ved || su;
  const showDept = su || inspector;

  if (orders.length === 0) {
    return `
      <div class="empty-state">
        <div class="empty-state__icon">&#128230;</div>
        <div class="empty-state__text">${admin ? 'Нет партий. Создайте первую!' : 'Нет партий на проверку.'}</div>
      </div>
    `;
  }

  const statusLabels = {
    pending: '<span class="badge badge--warning">ОЖИДАЕТ</span>',
    in_progress: '<span class="badge badge--info">В РАБОТЕ</span>',
    completed: '<span class="badge badge--pass">ЗАВЕРШЁН</span>'
  };

  const priorityBadges = {
    urgent: '<span class="badge badge--priority-urgent"><span class="priority-dot priority-dot--urgent"></span>СРОЧНЫЙ</span>',
    high: '<span class="badge badge--priority-high"><span class="priority-dot priority-dot--high"></span>ВЫСОКИЙ</span>',
    normal: ''
  };

  const rows = orders.map(o => {
    const totalUnits = o.items.reduce((sum, it) => sum + (it.units?.length || 0), 0);
    const doneUnits = o.items.reduce((sum, it) =>
      sum + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
    const progress = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
    // Effective priority: max of order priority and all item priorities
    const priWeight = { urgent: 2, high: 1, normal: 0 };
    const maxItemPri = o.items.reduce((max, it) => Math.max(max, priWeight[it.priority] || 0), 0);
    const orderPriW = priWeight[o.priority] || 0;
    const effectivePriW = Math.max(orderPriW, maxItemPri);
    const effectivePriority = effectivePriW === 2 ? 'urgent' : effectivePriW === 1 ? 'high' : 'normal';
    const priorityClass = effectivePriority === 'urgent' ? ' tr--urgent' : effectivePriority === 'high' ? ' tr--high' : ' tr--normal';

    // Deadline timeline bar
    const days = daysUntilDeadline(o.deadline);
    let deadlineCell = '—';
    if (o.deadline) {
      if (o.status === 'completed') {
        deadlineCell = `<div class="timeline-bar"><div class="timeline-bar__track"><div class="timeline-bar__fill timeline-bar__fill--done" style="width:100%;"></div></div><span class="timeline-bar__label timeline-bar__label--done">${formatDate(o.deadline)}</span></div>`;
      } else {
        const created = new Date(o.createdAt);
        const deadline = new Date(o.deadline);
        const now = new Date();
        const totalSpan = deadline - created;
        const elapsed = now - created;
        const pct = totalSpan > 0 ? Math.max(0, Math.min(100, Math.round((elapsed / totalSpan) * 100))) : 100;
        let barClass, labelClass, label;
        if (days !== null && days < 0) {
          barClass = 'overdue'; labelClass = 'overdue'; label = `${Math.abs(days)} дн. назад`;
        } else if (days !== null && days <= 3) {
          barClass = 'warn'; labelClass = 'warn'; label = `${days} дн.`;
        } else {
          barClass = 'ok'; labelClass = 'ok'; label = days !== null ? `${days} дн.` : formatDate(o.deadline);
        }
        // Priority overrides color
        if (effectivePriority === 'urgent' && barClass === 'ok') { barClass = 'overdue'; labelClass = 'overdue'; }
        else if (effectivePriority === 'high' && barClass === 'ok') { barClass = 'warn'; labelClass = 'warn'; }
        deadlineCell = `<div class="timeline-bar"><div class="timeline-bar__track"><div class="timeline-bar__fill timeline-bar__fill--${barClass}" style="width:${pct}%;"></div></div><span class="timeline-bar__label timeline-bar__label--${labelClass}">${label}</span></div>`;
      }
    }

    const isOverdue = days !== null && days < 0 && o.status !== 'completed';

    return `
      <tr class="table__row--clickable${priorityClass}${isOverdue ? ' tr--overdue' : ''}" data-action="open" data-id="${o.id}">
        ${canDelete ? `<td><input type="checkbox" class="batch-checkbox" data-batch-id="${o.id}" ${_selectedIds.has(o.id) ? 'checked' : ''}></td>` : ''}
        <td>${formatDate(o.createdAt)}</td>
        <td>${escapeHtml(o.supplier)}</td>
        <td>${escapeHtml(o.contractNumber)}</td>
        <td>
          <span>${o.items.length}</span>${(() => {
            const urg = o.items.filter(it => it.priority === 'urgent').length;
            const hi = o.items.filter(it => it.priority === 'high').length;
            return (urg ? ` <span class="badge badge--priority-urgent" style="font-size:0.72em; margin-left:2px; padding:1px 5px;" title="Срочных позиций: ${urg}"><span class="priority-dot priority-dot--urgent" style="width:8px;height:8px;margin-right:3px;"></span>${urg}</span>` : '')
              + (hi ? ` <span class="badge badge--priority-high" style="font-size:0.72em; margin-left:2px; padding:1px 5px;" title="Высокий приоритет: ${hi}"><span class="priority-dot priority-dot--high" style="width:8px;height:8px;margin-right:3px;"></span>${hi}</span>` : '');
          })()}
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="progress-bar" style="flex:1; height:8px;">
              <div class="progress-bar__fill ${progress === 100 ? 'progress-bar__fill--pass' : ''}" style="width:${progress}%;"></div>
            </div>
            <span style="font-size:0.85em; white-space:nowrap;">${doneUnits}/${totalUnits}</span>
          </div>
        </td>
        <td>${deadlineCell}</td>
        <td>${statusLabels[o.status] || o.status} ${priorityBadges[effectivePriority] || ''}${effectivePriW > orderPriW ? ' <span class="badge badge--warning" style="font-size:0.7em; padding:1px 5px;" title="Приоритет повышен из-за позиций">&#9888; позиции</span>' : ''}</td>
        ${showDept ? `<td><span class="badge badge--neutral" style="${(o.department || 'otk') === 'ved' ? 'background:#F3E8FF; color:#7C3AED;' : ''}">${(o.department || 'otk') === 'ved' ? 'ВЭД' : 'ОТК'}</span></td>` : ''}
        <td>
          <div class="table__actions">
            ${canDelete ? `<button class="btn btn--ghost btn--sm" data-action="delete" data-id="${o.id}" data-name="${escapeHtml(o.supplier + ' / ' + o.contractNumber)}" style="color:var(--color-fail);">&#128465;</button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="table-wrap">
      <table class="table" id="orders-table">
        <thead>
          <tr>
            ${canDelete ? `<th style="width:32px;"><input type="checkbox" class="batch-checkbox" id="batch-select-all"></th>` : ''}
            <th>Дата</th>
            <th>Поставщик</th>
            <th>Контракт</th>
            <th>Позиций</th>
            <th>Прогресс</th>
            <th>Срок</th>
            <th>Статус</th>
            ${showDept ? '<th>Отдел</th>' : ''}
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div style="margin-top:8px; font-size:0.85rem; color:var(--color-text-secondary);">
      Показано: ${orders.length}
    </div>
  `;
}

function refresh() {
  const orders = getFilteredOrders();
  const container = document.getElementById('orders-table-container');
  if (container) container.innerHTML = renderTable(orders);
  bindTableEvents();
}

function bindTableEvents() {
  document.getElementById('orders-table')?.addEventListener('click', (e) => {
    // Checkbox handling — don't open row
    if (e.target.classList.contains('batch-checkbox')) {
      e.stopPropagation();
      const id = e.target.dataset.batchId;
      if (id) {
        if (e.target.checked) _selectedIds.add(id); else _selectedIds.delete(id);
      }
      // Select-all
      if (e.target.id === 'batch-select-all') {
        const checked = e.target.checked;
        document.querySelectorAll('.batch-checkbox[data-batch-id]').forEach(cb => {
          cb.checked = checked;
          if (checked) _selectedIds.add(cb.dataset.batchId); else _selectedIds.delete(cb.dataset.batchId);
        });
      }
      updateBatchBar();
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'open') {
      navigate(`/orders/${id}`);
    } else if (action === 'delete') {
      e.stopPropagation();
      showConfirm('Удаление партии', `Удалить партию "${btn.dataset.name}"?`, () => {
        deleteOrder(id);
        showToast('Партия удалена', 'success');
        refresh();
      });
    }
  });
}

function updateBatchBar() {
  const bar = document.getElementById('batch-actions-bar');
  if (!bar) return;
  if (_selectedIds.size === 0) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = '';
  bar.className = 'batch-actions-bar';
  bar.innerHTML = `
    <span>Выбрано: ${_selectedIds.size}</span>
    <button class="btn btn--outline btn--sm" id="batch-priority">Приоритет</button>
    <button class="btn btn--outline btn--sm" id="batch-assign">Назначить инспектора</button>
    <button class="btn btn--outline btn--sm" id="batch-delete" style="border-color:rgba(255,255,255,0.6);">Удалить</button>
    <button class="btn btn--ghost btn--sm" id="batch-cancel" style="margin-left:auto;">Отмена</button>
  `;

  bar.querySelector('#batch-priority')?.addEventListener('click', () => {
    showModal({
      title: 'Изменить приоритет',
      body: `<select class="form-input" id="batch-pri-select">
        <option value="normal">Обычный</option>
        <option value="high">Высокий</option>
        <option value="urgent">Срочный</option>
      </select>`,
      confirmText: 'Применить',
      onConfirm: () => {
        const pri = document.getElementById('batch-pri-select')?.value;
        if (!pri) return;
        _selectedIds.forEach(id => {
          const orders = getOrders();
          const o = orders.find(x => x.id === id);
          if (o) { o.priority = pri; saveOrder(o); }
        });
        showToast(`Приоритет изменён для ${_selectedIds.size} партий`, 'success');
        _selectedIds.clear();
        refresh();
      }
    });
  });

  bar.querySelector('#batch-assign')?.addEventListener('click', () => {
    const inspectors = getUsers().filter(u => u.role === 'inspector' && u.active !== false);
    const opts = inspectors.map(u => `<option value="${u.id}">${escapeHtml(u.fullName)}</option>`).join('');
    showModal({
      title: 'Назначить инспектора',
      body: `<select class="form-input" id="batch-insp-select">${opts}</select>`,
      confirmText: 'Назначить',
      onConfirm: () => {
        const inspId = document.getElementById('batch-insp-select')?.value;
        if (!inspId) return;
        _selectedIds.forEach(id => {
          const orders = getOrders();
          const o = orders.find(x => x.id === id);
          if (o) {
            const existing = getOrderInspectorIds(o);
            if (!existing.includes(inspId)) {
              o.assignedInspectorIds = [...existing, inspId];
            }
            saveOrder(o);
          }
        });
        showToast(`Инспектор назначен для ${_selectedIds.size} партий`, 'success');
        _selectedIds.clear();
        refresh();
      }
    });
  });

  bar.querySelector('#batch-delete')?.addEventListener('click', () => {
    showConfirm('Удаление', `Удалить ${_selectedIds.size} партий?`, () => {
      _selectedIds.forEach(id => deleteOrder(id));
      showToast(`Удалено ${_selectedIds.size} партий`, 'success');
      _selectedIds.clear();
      refresh();
    });
  });

  bar.querySelector('#batch-cancel')?.addEventListener('click', () => {
    _selectedIds.clear();
    document.querySelectorAll('.batch-checkbox').forEach(cb => cb.checked = false);
    updateBatchBar();
  });
}

function exportOrdersCSV() {
  const orders = getFilteredOrders();
  const headers = ['Дата', 'Поставщик', 'Контракт', 'Позиций', 'Прогресс', 'Статус', 'Приоритет', 'Срок'];
  const statusMap = { pending: 'Ожидает', in_progress: 'В работе', completed: 'Завершён' };
  const priorityMap = { urgent: 'Срочный', high: 'Высокий', normal: 'Обычный' };

  const rows = orders.map(o => {
    const totalUnits = o.items.reduce((sum, it) => sum + (it.units?.length || 0), 0);
    const doneUnits = o.items.reduce((sum, it) =>
      sum + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
    return [
      formatDate(o.createdAt),
      o.supplier || '',
      o.contractNumber || '',
      o.items.length,
      `${doneUnits}/${totalUnits}`,
      statusMap[o.status] || o.status,
      priorityMap[o.priority] || 'Обычный',
      o.deadline ? formatDate(o.deadline) : ''
    ];
  });

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\n');

  downloadFile('\uFEFF' + csvContent, 'otk_batches.csv', 'text/csv;charset=utf-8');
  showToast('Экспорт завершён', 'success');
}

export function init() {
  refresh();

  document.getElementById('btn-new-order')?.addEventListener('click', () => {
    navigate('/orders/new');
  });

  document.getElementById('btn-of-filter')?.addEventListener('click', () => refresh());
  document.getElementById('btn-of-reset')?.addEventListener('click', () => {
    document.getElementById('of-supplier').value = '';
    document.getElementById('of-status').value = '';
    document.getElementById('of-priority').value = '';
    document.getElementById('of-date-from').value = '';
    document.getElementById('of-date-to').value = '';
    refresh();
  });

  document.getElementById('btn-export-orders-csv')?.addEventListener('click', exportOrdersCSV);
}
