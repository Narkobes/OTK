// ===========================================
// app.js — Главный модуль приложения
// ===========================================

import { seedIfNeeded } from './seed.js';
import { addRoute, startRouter, setNotFound, navigate, handleRoute } from './router.js';
import { getSession, clearSession, initCache } from './store.js';
import { renderHeader, initHeader } from './components/header.js';
import { renderSidebar } from './components/sidebar.js';
import { initSync, pushAll, startPolling } from './sync.js';
import { showToast } from './components/toast.js';

// Views
import * as loginView from './views/login.js';
import * as dashboardView from './views/dashboard.js';
import * as templateListView from './views/template-list.js';
import * as templateEditorView from './views/template-editor.js';
import * as inspectionStartView from './views/inspection-start.js';
import * as inspectionFormView from './views/inspection-form.js';
import * as inspectionResultView from './views/inspection-result.js';
import * as inspectionHistoryView from './views/inspection-history.js';
import * as reportView from './views/report.js';
import * as usersView from './views/users.js';
import * as orderListView from './views/order-list.js';
import * as orderFormView from './views/order-form.js';
import * as orderDetailView from './views/order-detail.js';
import * as analyticsView from './views/analytics.js';
import * as auditLogView from './views/audit-log.js';

const app = document.getElementById('app');

function renderPage(view, params, fullPage = false) {
  if (fullPage) {
    app.innerHTML = view.render(params);
    if (view.init) view.init(params);
    return;
  }

  // Standard layout: header + sidebar + content
  const session = getSession();
  if (!session) {
    navigate('/login');
    return;
  }

  const header = renderHeader();
  const sidebar = renderSidebar();
  const content = view.render(params);

  app.innerHTML = `
    ${header}
    <div class="app-layout">
      ${sidebar}
      <div class="app-sidebar-resizer" id="app-sidebar-resizer"></div>
      <main class="app-content">
        ${content}
      </main>
    </div>
  `;

  initHeader();
  if (view.init) view.init(params);
  initSidebarResizer();

  // Close sidebar on mobile after navigation
  document.querySelectorAll('.app-sidebar__link').forEach(link => {
    link.addEventListener('click', () => {
      const sb = document.querySelector('.app-sidebar');
      if (sb) sb.classList.remove('app-sidebar--open');
    });
  });
}

// Sidebar resizer
function initSidebarResizer() {
  const resizer = document.getElementById('app-sidebar-resizer');
  const sidebar = document.querySelector('.app-sidebar');
  if (!resizer || !sidebar) return;

  let startX, startW;

  function onMouseMove(e) {
    const newW = Math.max(160, Math.min(400, startW + (e.clientX - startX)));
    sidebar.style.width = newW + 'px';
    sidebar.style.minWidth = newW + 'px';
  }

  function onMouseUp() {
    resizer.classList.remove('app-sidebar-resizer--active');
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }

  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    startX = e.clientX;
    startW = sidebar.getBoundingClientRect().width;
    resizer.classList.add('app-sidebar-resizer--active');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  });
}

// Initialize
async function boot() {
  // Restore saved theme
  const savedTheme = localStorage.getItem('otk_theme');
  if (savedTheme === 'dark') {
    document.documentElement.dataset.theme = 'dark';
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  // Загрузка данных с сервера в in-memory cache
  await initCache();

  // Seed начальных данных (если сервер пустой и localStorage пуст)
  const didSeed = seedIfNeeded();
  if (didSeed) {
    // После seed — немедленно отправить ВСЕ данные на сервер
    await pushAll();
  }

  // При получении обновлений от сервера — показать toast + перерисовать
  window.addEventListener('otk-sync', (e) => {
    const labels = e.detail?.labels;
    if (labels && labels.length > 0) {
      showToast(`Обновлены: ${labels.join(', ')}`, 'info');
    } else {
      showToast('Данные обновлены с другого устройства', 'info');
    }
    handleRoute();
  });

  // Polling — проверять обновления от других устройств каждые 3 сек
  startPolling(3000);

  // Offline indicator
  function updateOnlineStatus() {
    let indicator = document.getElementById('offline-indicator');
    if (!navigator.onLine) {
      if (!indicator) {
        indicator = document.createElement('div');
        indicator.id = 'offline-indicator';
        indicator.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:#EF4444;color:#fff;text-align:center;padding:6px;font-size:0.85rem;z-index:9999;';
        indicator.textContent = '⚡ Нет подключения к сети — работа в оффлайн-режиме';
        document.body.appendChild(indicator);
      }
    } else if (indicator) {
      indicator.remove();
    }
  }
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);
  updateOnlineStatus();

  // Routes
  addRoute('/login', () => renderPage(loginView, {}, true), null);
  addRoute('/dashboard', () => renderPage(dashboardView, {}), 'any');
  addRoute('/templates', () => renderPage(templateListView, {}), ['admin', 'ved', 'superuser']);
  addRoute('/templates/new', (params) => renderPage(templateEditorView, params), ['admin', 'ved', 'superuser']);
  addRoute('/templates/edit/:id', (params) => renderPage(templateEditorView, params), ['admin', 'ved', 'superuser']);
  addRoute('/orders', () => renderPage(orderListView, {}), 'any');
  addRoute('/orders/new', () => renderPage(orderFormView, {}), ['admin', 'ved', 'superuser']);
  addRoute('/orders/edit/:id', (params) => renderPage(orderFormView, params), ['admin', 'ved', 'superuser']);
  addRoute('/orders/:id', (params) => renderPage(orderDetailView, params), 'any');
  addRoute('/inspect', () => renderPage(inspectionStartView, {}), 'inspector');
  addRoute('/inspect/:templateId', (params) => renderPage(inspectionFormView, params), 'inspector');
  addRoute('/results/:id', (params) => renderPage(inspectionResultView, params), 'any');
  addRoute('/history', () => renderPage(inspectionHistoryView, {}), 'any');
  addRoute('/report/:id', (params) => renderPage(reportView, params), 'any');
  addRoute('/analytics', () => renderPage(analyticsView, {}), 'any');
  addRoute('/audit', () => renderPage(auditLogView, {}), ['admin', 'ved', 'superuser']);
  addRoute('/users', () => renderPage(usersView, {}), ['admin', 'ved', 'superuser']);

  setNotFound(() => {
    const session = getSession();
    navigate(session ? '/dashboard' : '/login');
  });

  startRouter();

  // Session timeout — автовыход при неактивности (30 мин)
  initSessionTimeout();
}

// ==================== Session Timeout ====================

function initSessionTimeout() {
  const TIMEOUT = 30 * 60 * 1000;      // 30 мин
  const WARNING_BEFORE = 60 * 1000;     // предупредить за 1 мин
  let lastActivity = Date.now();
  let warningShown = false;
  let warningOverlay = null;

  function onActivity() {
    lastActivity = Date.now();
    if (warningOverlay) {
      warningOverlay.remove();
      warningOverlay = null;
      warningShown = false;
    }
  }

  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach(evt => {
    document.addEventListener(evt, onActivity, { passive: true });
  });

  setInterval(() => {
    if (!getSession()) return;
    const elapsed = Date.now() - lastActivity;

    if (elapsed >= TIMEOUT) {
      if (warningOverlay) { warningOverlay.remove(); warningOverlay = null; }
      clearSession();
      showToast('Сессия завершена из-за неактивности', 'warning');
      navigate('/login');
    } else if (elapsed >= TIMEOUT - WARNING_BEFORE && !warningShown) {
      warningShown = true;
      warningOverlay = document.createElement('div');
      warningOverlay.className = 'modal-overlay';
      warningOverlay.innerHTML = `
        <div class="modal">
          <div class="modal__header"><h3 class="modal__title">Неактивность</h3></div>
          <div class="modal__body"><p>Сессия будет завершена через 1 минуту из-за неактивности.</p></div>
          <div class="modal__footer"><button class="btn btn--primary" id="btn-stay">Остаться</button></div>
        </div>
      `;
      document.body.appendChild(warningOverlay);
      warningOverlay.querySelector('#btn-stay')?.addEventListener('click', onActivity);
    }
  }, 10000);
}

// ==================== Row Menu (⋮ kebab) ====================

function initRowMenu() {
  function closeAll() {
    document.querySelectorAll('.row-menu__dropdown[data-visible]').forEach(d => {
      d.removeAttribute('data-visible');
      d.style.display = 'none';
    });
    document.querySelectorAll('.row-menu__trigger--open').forEach(b => b.classList.remove('row-menu__trigger--open'));
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-row-menu-toggle]');

    if (trigger) {
      e.stopPropagation();
      const dropdown = trigger.nextElementSibling;
      const isOpen = dropdown.hasAttribute('data-visible');

      closeAll();

      if (!isOpen) {
        const rect = trigger.getBoundingClientRect();
        dropdown.style.display = '';
        dropdown.setAttribute('data-visible', '');

        // Measure dropdown to position correctly
        const dRect = dropdown.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;

        if (spaceBelow < dRect.height + 8) {
          dropdown.style.top = (rect.top - dRect.height - 2) + 'px';
        } else {
          dropdown.style.top = (rect.bottom + 2) + 'px';
        }
        dropdown.style.left = Math.max(4, rect.right - dRect.width) + 'px';
        trigger.classList.add('row-menu__trigger--open');
      }
      return;
    }

    // Click on menu item — let it bubble to existing data-action handlers, then close
    if (e.target.closest('.row-menu__item')) {
      closeAll();
      return;
    }

    // Click outside — close all
    closeAll();
  });

  // Close on scroll (table may scroll)
  document.addEventListener('scroll', closeAll, true);
}

initRowMenu();
boot();
