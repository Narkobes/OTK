// ===========================================
// notifications.js — Система уведомлений (колокольчик)
// ===========================================

import { getOrders, getInspections, getOrderInspectorIds } from '../store.js';
import { getCurrentUser, isAdminLike } from '../auth.js';
import { daysUntilDeadline, formatDate, escapeHtml } from '../utils.js';

const DISMISSED_KEY = 'otk_dismissed_notifications';
let _panelOpen = false;

function getDismissed() {
  try { return JSON.parse(localStorage.getItem(DISMISSED_KEY)) || []; } catch { return []; }
}

function dismissNotification(id) {
  const d = getDismissed();
  if (!d.includes(id)) { d.push(id); localStorage.setItem(DISMISSED_KEY, JSON.stringify(d.slice(-200))); }
}

function dismissAll() {
  const notifs = generateNotifications();
  const ids = notifs.map(n => n.id);
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-200)));
}

/** Generate all notifications based on current data state */
export function generateNotifications() {
  const user = getCurrentUser();
  if (!user) return [];

  const notifs = [];
  const now = new Date();
  const orders = getOrders();
  const adminLike = isAdminLike();

  // 1. Deadline notifications
  orders.forEach(o => {
    if (o.status === 'completed') return;
    const days = daysUntilDeadline(o.deadline);
    if (days === null) return;

    const isAssigned = user.role === 'inspector'
      ? getOrderInspectorIds(o).includes(user.userId)
      : adminLike;
    if (!isAssigned) return;

    if (days < 0) {
      notifs.push({
        id: `deadline_overdue_${o.id}`,
        type: 'danger',
        icon: '&#9888;',
        title: 'Просрочена партия',
        text: `${o.supplier} / ${o.contractNumber} — просрочена на ${Math.abs(days)} дн.`,
        href: `#/orders/${o.id}`,
        time: o.deadline,
        priority: 0
      });
    } else if (days <= 3) {
      notifs.push({
        id: `deadline_soon_${o.id}`,
        type: 'warning',
        icon: '&#9200;',
        title: 'Скоро дедлайн',
        text: `${o.supplier} / ${o.contractNumber} — ${days === 0 ? 'сегодня' : `через ${days} дн.`}`,
        href: `#/orders/${o.id}`,
        time: o.deadline,
        priority: 1
      });
    }
  });

  // 2. Assigned orders (for inspector)
  if (user.role === 'inspector') {
    orders.forEach(o => {
      if (o.status === 'completed') return;
      if (!getOrderInspectorIds(o).includes(user.userId)) return;
      const totalUnits = o.items.reduce((s, it) => s + (it.units?.length || 0), 0);
      const doneUnits = o.items.reduce((s, it) => s + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
      const pendingUnits = totalUnits - doneUnits;
      if (pendingUnits > 0) {
        notifs.push({
          id: `assigned_${o.id}`,
          type: 'info',
          icon: '&#128203;',
          title: 'Назначена проверка',
          text: `${o.supplier} / ${o.contractNumber} — ${pendingUnits} ед. ожидают`,
          href: `#/orders/${o.id}`,
          time: o.createdAt,
          priority: 2
        });
      }
    });
  }

  // 3. Failed inspections needing reinspection (for admin)
  if (adminLike) {
    const failedRecent = getInspections({ status: 'completed' })
      .filter(i => i.overallResult === 'fail' && !i.reinspectionId)
      .slice(0, 5);
    failedRecent.forEach(ins => {
      notifs.push({
        id: `failed_${ins.id}`,
        type: 'danger',
        icon: '&#10060;',
        title: 'Забракованная единица',
        text: `${ins.templateName} — ${ins.productInfo?.serialNumber || 'б/н'}`,
        href: `#/results/${ins.id}`,
        time: ins.completedAt,
        priority: 3
      });
    });
  }

  return notifs.sort((a, b) => a.priority - b.priority);
}

export function getUnreadCount() {
  const dismissed = getDismissed();
  return generateNotifications().filter(n => !dismissed.includes(n.id)).length;
}

export function renderBellBadge() {
  const count = getUnreadCount();
  return `
    <button class="app-header__bell" id="btn-notifications" title="Уведомления">
      &#128276;${count > 0 ? `<span class="notification-badge">${count > 9 ? '9+' : count}</span>` : ''}
    </button>
  `;
}

export function initNotifications() {
  const btn = document.getElementById('btn-notifications');
  if (!btn) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    _panelOpen = !_panelOpen;
    if (_panelOpen) showPanel(); else hidePanel();
  });

  document.addEventListener('click', (e) => {
    if (_panelOpen && !e.target.closest('#notifications-panel') && !e.target.closest('#btn-notifications')) {
      _panelOpen = false;
      hidePanel();
    }
  });
}

function showPanel() {
  hidePanel();
  const notifs = generateNotifications();
  const dismissed = getDismissed();

  const panel = document.createElement('div');
  panel.id = 'notifications-panel';
  panel.className = 'notifications-panel';

  if (notifs.length === 0) {
    panel.innerHTML = `
      <div class="notifications-panel__header">
        <span>Уведомления</span>
      </div>
      <div class="notifications-panel__empty">Нет уведомлений</div>
    `;
  } else {
    const items = notifs.map(n => {
      const isRead = dismissed.includes(n.id);
      const typeClass = `notifications-item--${n.type}`;
      return `
        <a class="notifications-item ${typeClass}${isRead ? ' notifications-item--read' : ''}" href="${n.href}" data-notif-id="${n.id}">
          <span class="notifications-item__icon">${n.icon}</span>
          <div class="notifications-item__body">
            <div class="notifications-item__title">${escapeHtml(n.title)}</div>
            <div class="notifications-item__text">${escapeHtml(n.text)}</div>
          </div>
        </a>
      `;
    }).join('');

    panel.innerHTML = `
      <div class="notifications-panel__header">
        <span>Уведомления (${notifs.length})</span>
        <button class="btn btn--ghost btn--sm" id="btn-dismiss-all">Прочитать все</button>
      </div>
      <div class="notifications-panel__list">${items}</div>
    `;
  }

  document.body.appendChild(panel);

  // Position near bell
  const bell = document.getElementById('btn-notifications');
  if (bell) {
    const rect = bell.getBoundingClientRect();
    panel.style.top = (rect.bottom + 4) + 'px';
    panel.style.right = (window.innerWidth - rect.right) + 'px';
  }

  // Click handlers
  panel.querySelectorAll('.notifications-item').forEach(item => {
    item.addEventListener('click', () => {
      dismissNotification(item.dataset.notifId);
      _panelOpen = false;
      hidePanel();
      updateBellBadge();
    });
  });

  panel.querySelector('#btn-dismiss-all')?.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissAll();
    _panelOpen = false;
    hidePanel();
    updateBellBadge();
  });
}

function hidePanel() {
  document.getElementById('notifications-panel')?.remove();
}

function updateBellBadge() {
  const btn = document.getElementById('btn-notifications');
  if (!btn) return;
  const count = getUnreadCount();
  const badge = btn.querySelector('.notification-badge');
  if (count > 0) {
    if (badge) { badge.textContent = count > 9 ? '9+' : count; }
    else { btn.insertAdjacentHTML('beforeend', `<span class="notification-badge">${count > 9 ? '9+' : count}</span>`); }
  } else {
    badge?.remove();
  }
}
