// ===========================================
// header.js — Верхняя панель
// ===========================================

import { getCurrentUser, logout, changePassword } from '../auth.js';
import { showModal } from './modal.js';
import { showToast } from './toast.js';
import { getTemplates, getOrders, getInspections } from '../store.js';
import { escapeHtml, formatDate } from '../utils.js';
import { renderBellBadge, initNotifications } from './notifications.js';

export function renderHeader() {
  const user = getCurrentUser();
  if (!user) return '';

  const roleLabel = user.role === 'admin' ? 'Администратор' : user.role === 'sales' ? 'Отдел продаж' : user.role === 'ved' ? 'Отдел ВЭД' : user.role === 'superuser' ? 'Суперпользователь' : 'Инспектор ОТК';
  const isDark = document.documentElement.dataset.theme === 'dark';
  const themeIcon = isDark ? '&#9788;' : '&#9790;';

  return `
    <header class="app-header">
      <button class="app-header__menu-btn" id="menu-toggle">&#9776;</button>
      <div class="app-header__logo">
        <span class="app-header__logo-icon">&#9881;</span>
        <span>Система ОТК</span>
      </div>
      <div class="app-header__spacer"></div>
      <div class="app-header__search" id="global-search-wrap">
        <input class="app-header__search-input" id="global-search" type="text" placeholder="&#128269; Поиск..." autocomplete="off">
        <div class="app-header__search-results" id="global-search-results"></div>
      </div>
      ${renderBellBadge()}
      <button class="app-header__theme-btn" id="btn-theme" title="Переключить тему">${themeIcon}</button>
      <div class="app-header__user">
        <span>${user.fullName}</span>
        <span class="app-header__role">${roleLabel}</span>
        <button class="app-header__logout" id="btn-change-pw" title="Сменить пароль">&#128274;</button>
        <button class="app-header__logout" id="btn-logout">Выход</button>
      </div>
    </header>
  `;
}

export function initHeader() {
  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', logout);

  document.getElementById('btn-change-pw')?.addEventListener('click', () => {
    showModal({
      title: 'Смена пароля',
      body: `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <input class="input" id="pw-old" type="password" placeholder="Текущий пароль">
          <input class="input" id="pw-new" type="password" placeholder="Новый пароль (мин. 4 символа)">
          <input class="input" id="pw-confirm" type="password" placeholder="Повторите новый пароль">
          <div id="pw-error" style="color:var(--color-fail);font-size:0.85rem;display:none;"></div>
        </div>`,
      confirmText: 'Сменить',
      onConfirm: () => {
        const old = document.getElementById('pw-old')?.value;
        const nw = document.getElementById('pw-new')?.value;
        const cf = document.getElementById('pw-confirm')?.value;
        if (nw !== cf) { showToast('Пароли не совпадают', 'error'); return; }
        const res = changePassword(old, nw);
        if (res.ok) { showToast('Пароль изменён', 'success'); }
        else { showToast(res.error, 'error'); }
      }
    });
    setTimeout(() => document.getElementById('pw-old')?.focus(), 50);
  });

  const menuBtn = document.getElementById('menu-toggle');
  if (menuBtn) {
    menuBtn.addEventListener('click', () => {
      const sidebar = document.querySelector('.app-sidebar');
      if (sidebar) sidebar.classList.toggle('app-sidebar--open');
    });
  }

  // Initialize theme — default is light (no data-theme attr)
  const savedTheme = localStorage.getItem('otk_theme');
  if (savedTheme === 'dark') {
    document.documentElement.dataset.theme = 'dark';
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  // Notifications bell
  initNotifications();

  // Global search
  const searchInput = document.getElementById('global-search');
  const searchResults = document.getElementById('global-search-results');
  let searchTimer = null;
  if (searchInput && searchResults) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => doGlobalSearch(searchInput.value, searchResults), 250);
    });
    searchInput.addEventListener('focus', () => {
      if (searchInput.value.trim().length >= 2) doGlobalSearch(searchInput.value, searchResults);
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#global-search-wrap')) searchResults.innerHTML = '';
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { searchResults.innerHTML = ''; searchInput.blur(); }
    });
  }

  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const isDark = document.documentElement.dataset.theme === 'dark';
      const newTheme = isDark ? 'light' : 'dark';
      if (newTheme === 'dark') {
        document.documentElement.dataset.theme = 'dark';
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
      localStorage.setItem('otk_theme', newTheme);
      themeBtn.innerHTML = newTheme === 'dark' ? '\u2600' : '\u263E';
    });
  }
}

// ==================== Global Search ====================

function highlightMatch(text, q) {
  if (!q || !text) return escapeHtml(text);
  const escaped = escapeHtml(text);
  const regex = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return escaped.replace(regex, '<mark>$1</mark>');
}

function doGlobalSearch(query, container) {
  const q = (query || '').trim().toLowerCase();
  if (q.length < 2) { container.innerHTML = ''; return; }

  const groups = { template: [], order: [], inspection: [] };
  const typeLabels = { template: 'Шаблоны', order: 'Партии', inspection: 'Проверки' };

  // Search templates
  const templates = getTemplates();
  templates.forEach(t => {
    if (t.name.toLowerCase().includes(q) ||
        (t.productType || '').toLowerCase().includes(q) ||
        (t.articleId || '').toLowerCase().includes(q) ||
        (t.supplier || '').toLowerCase().includes(q)) {
      groups.template.push({
        type: 'template', icon: '&#9776;', label: t.name,
        sub: t.productType || '', href: `#/templates/edit/${t.id}`
      });
    }
  });

  // Search orders
  const orders = getOrders();
  orders.forEach(o => {
    if ((o.supplier || '').toLowerCase().includes(q) ||
        (o.contractNumber || '').toLowerCase().includes(q)) {
      groups.order.push({
        type: 'order', icon: '&#128230;', label: `${o.supplier} — ${o.contractNumber}`,
        sub: formatDate(o.createdAt), href: `#/orders/${o.id}`
      });
    }
  });

  // Search inspections
  const inspections = getInspections({ status: 'completed' });
  inspections.slice(0, 100).forEach(i => {
    const pi = i.productInfo || {};
    if ((i.templateName || '').toLowerCase().includes(q) ||
        (pi.serialNumber || '').toLowerCase().includes(q) ||
        (pi.productType || '').toLowerCase().includes(q) ||
        (pi.supplier || '').toLowerCase().includes(q)) {
      groups.inspection.push({
        type: 'inspection', icon: '&#128203;',
        label: `${i.templateName} — ${pi.serialNumber || ''}`,
        sub: formatDate(i.completedAt), href: `#/results/${i.id}`
      });
    }
  });

  const total = groups.template.length + groups.order.length + groups.inspection.length;
  if (total === 0) {
    container.innerHTML = '<div class="search-result-item search-result-item--empty">Ничего не найдено</div>';
    return;
  }

  let html = '';
  for (const [type, items] of Object.entries(groups)) {
    if (items.length === 0) continue;
    html += `<div class="search-result-group">${typeLabels[type]} (${items.length})</div>`;
    items.slice(0, 5).forEach(r => {
      html += `
        <a class="search-result-item" href="${r.href}">
          <span class="search-result-icon">${r.icon}</span>
          <div>
            <div class="search-result-label">${highlightMatch(r.label, q)}</div>
            <div class="search-result-sub">${highlightMatch(r.sub, q)}</div>
          </div>
        </a>
      `;
    });
    if (items.length > 5) {
      html += `<div class="search-result-item search-result-item--empty" style="font-size:0.8rem;">...и ещё ${items.length - 5}</div>`;
    }
  }
  container.innerHTML = html;
}
