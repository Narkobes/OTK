// ===========================================
// sidebar.js — Боковое меню
// ===========================================

import { getCurrentUser } from '../auth.js';
import { getCurrentHash } from '../router.js';
import { getOrders, getOrderInspectorIds } from '../store.js';

const NAV_ITEMS = [
  { hash: '/dashboard', label: 'Главная', icon: '&#9751;', roles: ['admin', 'inspector', 'sales', 'ved', 'superuser'] },
  { hash: '/orders', label: 'Партии', labelVed: 'Партии ППИ', icon: '&#128230;', roles: ['admin', 'inspector', 'sales', 'ved', 'superuser'] },
  { hash: '/templates', label: 'Шаблоны проверок', labelVed: 'Шаблоны ППИ', icon: '&#9776;', roles: ['admin', 'ved', 'superuser'] },
  { hash: '/inspect', label: 'Провести проверку', icon: '&#10003;', roles: ['inspector'] },
  { hash: '/history', label: 'Журнал проверок', icon: '&#128203;', roles: ['admin', 'inspector', 'ved', 'superuser'] },
  { hash: '/analytics', label: 'Аналитика', icon: '&#128202;', roles: ['admin', 'inspector', 'ved', 'superuser'] },
  { hash: '/audit', label: 'Журнал действий', icon: '&#128221;', roles: ['admin', 'ved', 'superuser'] },
  { hash: '/users', label: 'Пользователи', icon: '&#128101;', roles: ['admin', 'ved', 'superuser'] }
];

export function renderSidebar() {
  const user = getCurrentUser();
  if (!user) return '';

  const isVed = user.role === 'ved';
  const currentHash = getCurrentHash();
  const items = NAV_ITEMS.filter(item => item.roles.includes(user.role));

  // Badge count for inspector — assigned pending orders
  let assignedCount = 0;
  if (user.role === 'inspector') {
    const pendingOrders = getOrders({ statusIn: ['pending', 'in_progress'] });
    assignedCount = pendingOrders.filter(o => getOrderInspectorIds(o).includes(user.userId)).length;
  }

  const links = items.map(item => {
    const active = currentHash.startsWith(item.hash) ? ' app-sidebar__link--active' : '';
    const label = isVed && item.labelVed ? item.labelVed : item.label;
    // Show badge on Orders for inspector
    let badge = '';
    if (item.hash === '/orders' && user.role === 'inspector' && assignedCount > 0) {
      badge = `<span class="notification-badge" style="position:static; margin-left:auto;">${assignedCount}</span>`;
    }
    return `
      <li>
        <a class="app-sidebar__link${active}" href="#${item.hash}">
          <span class="app-sidebar__icon">${item.icon}</span>
          <span>${label}</span>
          ${badge}
        </a>
      </li>
    `;
  }).join('');

  return `
    <nav class="app-sidebar">
      <ul class="app-sidebar__nav">${links}</ul>
    </nav>
  `;
}
