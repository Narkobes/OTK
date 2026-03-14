// ===========================================
// dashboard.js — Главная панель
// ===========================================

import { getCurrentUser, getUserDepartment, isSuperuser } from '../auth.js';
import { getStats, getInspections, getOrders, getTemplates, getUsers, exportAll, importAll, getStorageStats, getOrderInspectorIds, getInspectorSections } from '../store.js';
import { formatDateTime, formatDate, escapeHtml, downloadFile, daysUntilDeadline, getCheckTypeName } from '../utils.js';
import { showToast } from '../components/toast.js';
import { showConfirm } from '../components/modal.js';

// ===== Dashboard Widget Preferences =====
const PREFS_KEY = 'otk_dashboard_widget_prefs';

function getWidgetPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}

function saveWidgetPrefs(prefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

function isWidgetVisible(key) {
  const prefs = getWidgetPrefs();
  return prefs[key] !== false; // visible by default
}

function wrapWidget(key, html) {
  const display = isWidgetVisible(key) ? '' : ' style="display:none;"';
  return `<div class="dashboard-widget" data-widget="${key}"${display}>${html}</div>`;
}

const WIDGET_LABELS = {
  stats: 'Статистика',
  actions: 'Быстрые действия',
  calendar: 'Календарь дедлайнов',
  recent: 'Последние проверки',
  backup: 'Резервное копирование',
  myOrders: 'Мои партии',
  otherOrders: 'Остальные партии',
  startBtn: 'Кнопка «Начать проверку»',
  ordersTable: 'Таблица партий',
  otkStats: 'Статистика ОТК',
  vedStats: 'Статистика ВЭД',
  inspectorKPI: 'KPI инспекторов',
  supplierRating: 'Рейтинг поставщиков',
  navigation: 'Навигация',
  telegramBot: 'Telegram-бот'
};

function renderWidgetSettingsBtn(widgetKeys) {
  return `<button class="btn btn--ghost btn--sm" id="btn-widget-settings" title="Настроить виджеты" style="margin-left:8px;">&#9881; Настроить</button>`;
}

// Мини-график тренда годности (последние 8 недель)
function renderSparkline(dept) {
  const deptFilter = dept ? { department: dept, status: 'completed' } : { status: 'completed' };
  const inspections = getInspections(deptFilter);
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i * 7);
    const weekStart = new Date(d);
    weekStart.setDate(d.getDate() - d.getDay() + 1);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);
    const weekInsps = inspections.filter(ins => {
      const dt = new Date(ins.completedAt || ins.startedAt);
      return dt >= weekStart && dt < weekEnd;
    });
    const total = weekInsps.length;
    const passed = weekInsps.filter(ins => ins.overallResult === 'pass').length;
    weeks.push({ total, rate: total > 0 ? Math.round((passed / total) * 100) : -1 });
  }

  const maxTotal = Math.max(...weeks.map(w => w.total), 1);
  const bars = weeks.map(w => {
    if (w.total === 0) return '<div class="sparkline-bar" style="height:2px; background:var(--color-border);"></div>';
    const h = Math.max(4, Math.round((w.total / maxTotal) * 36));
    const color = w.rate >= 80 ? 'var(--color-pass)' : w.rate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)';
    return `<div class="sparkline-bar" style="height:${h}px; background:${color};" title="${w.rate}% (${w.total})"></div>`;
  }).join('');

  return `<div class="sparkline-wrap">${bars}</div>`;
}

// Gantt-таймлайн дедлайнов
function renderDeadlineTimeline(dept) {
  const orders = getOrders(dept ? { department: dept } : {});
  const activeOrders = orders.filter(o => o.status !== 'completed' && o.deadline);
  if (activeOrders.length === 0) return '';

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const DAYS_BACK = 2;
  const DAYS_FWD = 16;
  const TOTAL_DAYS = DAYS_BACK + DAYS_FWD; // 18

  const windowStart = new Date(today);
  windowStart.setDate(today.getDate() - DAYS_BACK);
  const windowEnd = new Date(today);
  windowEnd.setDate(today.getDate() + DAYS_FWD);

  // Axis marks every 2 days
  const marks = [];
  for (let i = 0; i <= TOTAL_DAYS; i += 2) {
    const d = new Date(windowStart);
    d.setDate(windowStart.getDate() + i);
    marks.push(`<span class="gantt-axis__mark">${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}</span>`);
  }

  const todayOffset = ((today - windowStart) / (windowEnd - windowStart)) * 100;

  const overdue = [];
  const rows = activeOrders.map(o => {
    const created = new Date(o.createdAt);
    created.setHours(0, 0, 0, 0);
    const deadline = new Date(o.deadline);
    deadline.setHours(0, 0, 0, 0);

    const barStart = Math.max(created.getTime(), windowStart.getTime());
    const barEnd = Math.min(deadline.getTime(), windowEnd.getTime());
    if (barEnd <= windowStart.getTime() && deadline < today) {
      overdue.push(o);
      return '';
    }

    const leftPct = Math.max(0, ((barStart - windowStart.getTime()) / (windowEnd.getTime() - windowStart.getTime())) * 100);
    const rightPct = Math.max(0, ((barEnd - windowStart.getTime()) / (windowEnd.getTime() - windowStart.getTime())) * 100);
    const widthPct = Math.max(1, rightPct - leftPct);

    const days = daysUntilDeadline(o.deadline);
    // Effective priority: max of order and item priorities
    const _pw = { urgent: 2, high: 1, normal: 0 };
    const _epw = Math.max(_pw[o.priority] || 0, o.items.reduce((m, it) => Math.max(m, _pw[it.priority] || 0), 0));
    const ePri = _epw === 2 ? 'urgent' : _epw === 1 ? 'high' : 'normal';
    let barClass;
    if (days !== null && days < 0) { barClass = 'overdue'; overdue.push(o); }
    else if (days !== null && days <= 3) barClass = 'warn';
    else barClass = 'ok';
    // Priority overrides color
    if (ePri === 'urgent' && barClass === 'ok') barClass = 'overdue';
    else if (ePri === 'high' && barClass === 'ok') barClass = 'warn';

    const label = `${escapeHtml(o.supplier)}`;
    const daysLabel = days !== null ? (days < 0 ? `${Math.abs(days)}д!` : `${days}д`) : '';

    return `
      <div class="gantt-row">
        <div class="gantt-row__label" title="${escapeHtml(o.supplier)} — ${escapeHtml(o.contractNumber)}">${label}</div>
        <div class="gantt-row__track">
          <a href="#/orders/${o.id}" class="gantt-bar gantt-bar--${barClass}" style="left:${leftPct}%; width:${widthPct}%;" title="${escapeHtml(o.contractNumber)}: ${daysLabel}">
            <span class="gantt-bar__text">${daysLabel}</span>
          </a>
        </div>
      </div>`;
  }).join('');

  const overdueHtml = overdue.length > 0 ? `
    <div style="margin-top:8px; color:var(--color-fail); font-size:0.85rem;">
      &#9888; Просрочено: ${overdue.length} партий
    </div>` : '';

  return `
    <div class="card" style="margin-bottom:16px;">
      <div class="card__header"><h3 class="card__title">&#128197; Дедлайны</h3></div>
      <div class="card__body">
        <div class="gantt-view">
          <div class="gantt-axis">${marks.join('')}</div>
          <div class="gantt-rows" style="position:relative;">
            <div class="gantt-today" style="left:${todayOffset}%;"></div>
            ${rows}
          </div>
        </div>
        ${overdueHtml}
      </div>
    </div>
  `;
}

export function render() {
  const user = getCurrentUser();
  if (!user) return '';

  const dept = getUserDepartment();
  const stats = getStats(dept);
  const recent = getInspections(dept ? { department: dept } : {}).slice(0, 10);

  if (user.role === 'admin') return renderAdmin(stats, recent);
  if (user.role === 'sales') return renderSales(user, stats);
  if (user.role === 'ved') return renderVed(user, stats);
  if (user.role === 'superuser') return renderSuperuser(user);
  return renderInspector(user, stats, recent);
}

function renderAdmin(stats, recent) {
  const allOrders = getOrders();
  const overdueCount = allOrders.filter(o =>
    o.status !== 'completed' && o.deadline && daysUntilDeadline(o.deadline) < 0
  ).length;

  return `
    <div class="page-header">
      <h1 class="page-header__title">Главная панель</h1>
      ${renderWidgetSettingsBtn(['stats','actions','calendar','recent','backup','telegramBot'])}
    </div>

    ${wrapWidget('stats', `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-card__value">${stats.totalTemplates}</div>
        <div class="stat-card__label">Шаблонов проверок</div>
      </div>
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${stats.pendingOrders}</div>
        <div class="stat-card__label">Партий в работе</div>
      </div>
      ${stats.urgentOrders > 0 ? `
      <div class="stat-card stat-card--fail">
        <div class="stat-card__value">${stats.urgentOrders}</div>
        <div class="stat-card__label">Срочных партий</div>
      </div>
      ` : ''}
      ${overdueCount > 0 ? `
      <div class="stat-card stat-card--fail">
        <div class="stat-card__value">${overdueCount}</div>
        <div class="stat-card__label">Просроченных</div>
      </div>
      ` : ''}
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${stats.passRate}%</div>
        <div class="stat-card__label">Процент годности</div>
        ${renderSparkline('otk')}
      </div>
      <div class="stat-card">
        <div class="stat-card__value">${stats.totalInspections}</div>
        <div class="stat-card__label">Всего проверок</div>
      </div>
    </div>
    `)}

    ${wrapWidget('actions', `
    <div class="page-header">
      <h2 class="page-header__title" style="font-size:1.1rem;">Быстрые действия</h2>
    </div>
    <div style="display:flex; gap:12px; margin-bottom:24px; flex-wrap:wrap;">
      <a href="#/orders/new" class="btn btn--primary">+ Создать партию</a>
      <a href="#/templates/new" class="btn btn--outline">+ Создать шаблон</a>
      <a href="#/orders" class="btn btn--outline">Все партии</a>
      <a href="#/analytics" class="btn btn--outline">&#128202; Аналитика</a>
      <a href="#/history" class="btn btn--outline">Журнал проверок</a>
    </div>
    `)}

    ${wrapWidget('calendar', renderDeadlineTimeline('otk'))}

    ${wrapWidget('recent', renderRecentTable(recent))}

    ${wrapWidget('backup', renderDataManagement(false))}

    ${wrapWidget('telegramBot', renderTelegramBot())}
  `;
}

function renderInspectorKPIWidget(user, myOrders) {
  const myInsp = getInspections({ status: 'completed', inspectorId: user.userId });
  const today = new Date().toISOString().slice(0, 10);
  const todayInsp = myInsp.filter(i => (i.completedAt || '').startsWith(today));
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const weekInsp = myInsp.filter(i => new Date(i.completedAt || i.startedAt) >= weekAgo);
  const weekPassed = weekInsp.filter(i => i.overallResult === 'pass').length;
  const weekRate = weekInsp.length > 0 ? Math.round((weekPassed / weekInsp.length) * 100) : 0;

  // Pending units across assigned orders
  const pendingUnits = myOrders.reduce((sum, o) =>
    sum + o.items.reduce((s, it) =>
      s + (it.units?.filter(u => u.status !== 'completed').length || 0), 0), 0);

  // Avg duration this week
  const durations = weekInsp
    .filter(i => i.startedAt && i.completedAt)
    .map(i => (new Date(i.completedAt) - new Date(i.startedAt)) / 60000);
  const avgDur = durations.length > 0 ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length) : 0;

  // Overdue orders
  const overdueCount = myOrders.filter(o => {
    const d = daysUntilDeadline(o.deadline);
    return d !== null && d < 0;
  }).length;

  return `
    <div class="card" style="margin-bottom:24px; border-top:3px solid var(--color-primary);">
      <div class="card__header">
        <h3 class="card__title">&#128200; Мой дашборд</h3>
      </div>
      <div class="card__body">
        <div class="stats-grid" style="grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));">
          <div class="stat-card">
            <div class="stat-card__value">${todayInsp.length}</div>
            <div class="stat-card__label">Проверок сегодня</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__value">${weekInsp.length}</div>
            <div class="stat-card__label">За неделю</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__value" style="color:${weekRate >= 80 ? 'var(--color-pass)' : weekRate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)'};">${weekRate}%</div>
            <div class="stat-card__label">Годность за неделю</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__value">${avgDur > 0 ? avgDur + ' мин' : '—'}</div>
            <div class="stat-card__label">Ср. время проверки</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__value" style="color:var(--color-warning);">${pendingUnits}</div>
            <div class="stat-card__label">Единиц ожидает</div>
          </div>
          ${overdueCount > 0 ? `<div class="stat-card"><div class="stat-card__value" style="color:var(--color-fail);">${overdueCount}</div><div class="stat-card__label">Просрочено партий</div></div>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderInspector(user, stats, recent) {
  const myRecent = recent.filter(i => i.inspectorId === user.userId);
  const pendingOrders = getOrders({ statusIn: ['pending', 'in_progress'] });
  const myOrders = pendingOrders.filter(o => getOrderInspectorIds(o).includes(user.userId));
  const otherOrders = pendingOrders.filter(o => !getOrderInspectorIds(o).includes(user.userId));

  const renderOrderRows = (orders) => orders.map(o => {
    const totalUnits = o.items.reduce((sum, it) => sum + (it.units?.length || 0), 0);
    const doneUnits = o.items.reduce((sum, it) =>
      sum + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
    const days = daysUntilDeadline(o.deadline);
    const overdue = days !== null && days < 0;
    const _pw = { urgent: 2, high: 1, normal: 0 };
    const _epw = Math.max(_pw[o.priority] || 0, o.items.reduce((m, it) => Math.max(m, _pw[it.priority] || 0), 0));
    const ePri = _epw === 2 ? 'urgent' : _epw === 1 ? 'high' : 'normal';
    const priClass = ePri === 'urgent' ? ' tr--urgent' : ePri === 'high' ? ' tr--high' : ' tr--normal';
    const deptBadge = (o.department || 'otk') === 'ved'
      ? '<span class="badge badge--neutral" style="background:#F3E8FF; color:#7C3AED; font-size:0.7em;">ВЭД</span>'
      : '<span class="badge badge--neutral" style="font-size:0.7em;">ОТК</span>';
    // Show assigned sections for this inspector
    const mySections = getInspectorSections(o, user.userId);
    const sectionBadges = mySections
      ? mySections.map(ct => `<span class="section-badge">${escapeHtml(getCheckTypeName(ct))}</span>`).join(' ')
      : '';
    return `
      <tr class="tr--clickable${priClass}${overdue ? ' tr--overdue' : ''}" data-href="#/orders/${o.id}">
        <td>${formatDate(o.createdAt)}</td>
        <td>${escapeHtml(o.supplier)} ${deptBadge}${sectionBadges ? `<div style="margin-top:2px;">${sectionBadges}</div>` : ''}</td>
        <td>${escapeHtml(o.contractNumber)}</td>
        <td>${doneUnits}/${totalUnits}</td>
        <td>${o.deadline ? formatDate(o.deadline) : '—'}${overdue ? ' <span class="badge badge--fail" style="font-size:0.7em;">!</span>' : ''}</td>
      </tr>
    `;
  }).join('');

  const orderRows = renderOrderRows(pendingOrders);

  return `
    <div class="page-header">
      <h1 class="page-header__title">Главная панель</h1>
      ${renderWidgetSettingsBtn(['stats','myOrders','otherOrders','startBtn','recent'])}
    </div>

    ${wrapWidget('stats', `
    <div class="stats-grid">
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${pendingOrders.length}</div>
        <div class="stat-card__label">Партий на проверку</div>
      </div>
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${stats.passRate}%</div>
        <div class="stat-card__label">Процент годности</div>
        ${renderSparkline(null)}
      </div>
      <div class="stat-card">
        <div class="stat-card__value">${stats.totalInspections}</div>
        <div class="stat-card__label">Всего проверок</div>
      </div>
    </div>
    `)}

    ${renderInspectorKPIWidget(user, myOrders)}

    ${myOrders.length > 0 ? wrapWidget('myOrders', `
    <div class="card" style="margin-bottom:24px;">
      <div class="card__header">
        <h3 class="card__title">&#9733; Мои назначенные партии</h3>
      </div>
      <div class="table-wrap">
        <table class="table" id="my-orders-table">
          <thead>
            <tr>
              <th>Дата</th>
              <th>Поставщик</th>
              <th>Контракт</th>
              <th>Прогресс</th>
              <th>Срок</th>
            </tr>
          </thead>
          <tbody>${renderOrderRows(myOrders)}</tbody>
        </table>
      </div>
    </div>
    `) : ''}

    ${otherOrders.length > 0 ? wrapWidget('otherOrders', `
    <div class="card" style="margin-bottom:24px;">
      <div class="card__header">
        <h3 class="card__title">Остальные партии на проверку</h3>
      </div>
      <div class="table-wrap">
        <table class="table" id="pending-orders-table">
          <thead>
            <tr>
              <th>Дата</th>
              <th>Поставщик</th>
              <th>Контракт</th>
              <th>Прогресс</th>
              <th>Срок</th>
            </tr>
          </thead>
          <tbody>${renderOrderRows(otherOrders)}</tbody>
        </table>
      </div>
    </div>
    `) : ''}

    ${wrapWidget('startBtn', `
    <div style="text-align:center; margin:32px 0;">
      <a href="#/inspect" class="btn btn--success btn--lg" style="font-size:1.2rem; padding:16px 40px;">
        &#10003; Начать проверку
      </a>
    </div>
    `)}

    ${wrapWidget('recent', renderRecentTable(myRecent))}
  `;
}

function renderSales(user, stats) {
  const orders = getOrders();
  const activeOrders = orders.filter(o => o.status === 'pending' || o.status === 'in_progress');
  const urgentItems = orders.reduce((sum, o) =>
    sum + o.items.filter(it => it.priority === 'urgent').length, 0);
  const highItems = orders.reduce((sum, o) =>
    sum + o.items.filter(it => it.priority === 'high').length, 0);

  const priorityBadges = {
    urgent: '<span class="badge badge--priority-urgent"><span class="priority-dot priority-dot--urgent"></span>СРОЧНЫЙ</span>',
    high: '<span class="badge badge--priority-high"><span class="priority-dot priority-dot--high"></span>ВЫСОКИЙ</span>',
    normal: ''
  };

  const statusLabels = {
    pending: '<span class="badge badge--warning">ОЖИДАЕТ</span>',
    in_progress: '<span class="badge badge--info">В РАБОТЕ</span>',
    completed: '<span class="badge badge--pass">ЗАВЕРШЁН</span>'
  };

  const orderRows = orders.map(o => {
    const totalUnits = o.items.reduce((sum, it) => sum + (it.units?.length || 0), 0);
    const doneUnits = o.items.reduce((sum, it) =>
      sum + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
    const progress = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
    const _pw2 = { urgent: 2, high: 1, normal: 0 };
    const _epw2 = Math.max(_pw2[o.priority] || 0, o.items.reduce((m, it) => Math.max(m, _pw2[it.priority] || 0), 0));
    const ePri2 = _epw2 === 2 ? 'urgent' : _epw2 === 1 ? 'high' : 'normal';
    const priorityClass = ePri2 === 'urgent' ? ' tr--urgent' : ePri2 === 'high' ? ' tr--high' : ' tr--normal';

    return `
      <tr class="tr--clickable${priorityClass}" data-href="#/orders/${o.id}">
        <td>${formatDate(o.createdAt)}</td>
        <td>${escapeHtml(o.supplier)}</td>
        <td>${escapeHtml(o.contractNumber)}</td>
        <td>${o.items.length}</td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="progress-bar" style="flex:1; height:8px;">
              <div class="progress-bar__fill ${progress === 100 ? 'progress-bar__fill--pass' : ''}" style="width:${progress}%;"></div>
            </div>
            <span style="font-size:0.85em; white-space:nowrap;">${doneUnits}/${totalUnits}</span>
          </div>
        </td>
        <td>${statusLabels[o.status] || o.status} ${priorityBadges[o.priority] || ''}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Отдел продаж</h1>
      ${renderWidgetSettingsBtn(['stats','ordersTable'])}
    </div>

    ${wrapWidget('stats', `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-card__value">${orders.length}</div>
        <div class="stat-card__label">Всего партий</div>
      </div>
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${activeOrders.length}</div>
        <div class="stat-card__label">В работе</div>
      </div>
      ${urgentItems > 0 ? `
      <div class="stat-card stat-card--fail">
        <div class="stat-card__value">${urgentItems}</div>
        <div class="stat-card__label">Срочных позиций</div>
      </div>
      ` : ''}
      ${highItems > 0 ? `
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${highItems}</div>
        <div class="stat-card__label">Высокий приоритет</div>
      </div>
      ` : ''}
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${stats.passRate}%</div>
        <div class="stat-card__label">Процент годности</div>
      </div>
    </div>
    `)}

    ${orders.length > 0 ? wrapWidget('ordersTable', `
    <div class="card" style="margin-top:24px;">
      <div class="card__header">
        <h3 class="card__title">Все партии</h3>
      </div>
      <div class="table-wrap">
        <table class="table" id="sales-orders-table">
          <thead>
            <tr>
              <th>Дата</th>
              <th>Поставщик</th>
              <th>Контракт</th>
              <th>Позиций</th>
              <th>Прогресс</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>${orderRows}</tbody>
        </table>
      </div>
    </div>
    `) : `
    <div class="empty-state">
      <div class="empty-state__icon">&#128230;</div>
      <div class="empty-state__text">Партий пока нет</div>
    </div>
    `}
  `;
}

function renderVed(user, stats) {
  const vedOrders = getOrders({ department: 'ved' });
  const activeOrders = vedOrders.filter(o => o.status === 'pending' || o.status === 'in_progress');
  const overdueCount = vedOrders.filter(o =>
    o.status !== 'completed' && o.deadline && daysUntilDeadline(o.deadline) < 0
  ).length;

  return `
    <div class="page-header">
      <h1 class="page-header__title">Отдел ВЭД — Главная панель</h1>
      ${renderWidgetSettingsBtn(['stats','actions','calendar','recent','backup'])}
    </div>

    ${wrapWidget('stats', `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-card__value">${stats.totalTemplates}</div>
        <div class="stat-card__label">Шаблонов ППИ</div>
      </div>
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${activeOrders.length}</div>
        <div class="stat-card__label">Партий ППИ в работе</div>
      </div>
      ${stats.urgentOrders > 0 ? `
      <div class="stat-card stat-card--fail">
        <div class="stat-card__value">${stats.urgentOrders}</div>
        <div class="stat-card__label">Срочных партий</div>
      </div>
      ` : ''}
      ${overdueCount > 0 ? `
      <div class="stat-card stat-card--fail">
        <div class="stat-card__value">${overdueCount}</div>
        <div class="stat-card__label">Просроченных</div>
      </div>
      ` : ''}
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${stats.passRate}%</div>
        <div class="stat-card__label">Процент годности</div>
        ${renderSparkline('ved')}
      </div>
      <div class="stat-card">
        <div class="stat-card__value">${stats.totalInspections}</div>
        <div class="stat-card__label">Всего проверок ППИ</div>
      </div>
    </div>
    `)}

    ${wrapWidget('actions', `
    <div class="page-header">
      <h2 class="page-header__title" style="font-size:1.1rem;">Быстрые действия</h2>
    </div>
    <div style="display:flex; gap:12px; margin-bottom:24px; flex-wrap:wrap;">
      <a href="#/orders/new" class="btn btn--primary">+ Создать партию ППИ</a>
      <a href="#/templates/new" class="btn btn--outline">+ Создать шаблон ППИ</a>
      <a href="#/orders" class="btn btn--outline">Все партии ППИ</a>
      <a href="#/analytics" class="btn btn--outline">&#128202; Аналитика</a>
      <a href="#/history" class="btn btn--outline">Журнал проверок</a>
    </div>
    `)}

    ${wrapWidget('calendar', renderDeadlineTimeline('ved'))}

    ${wrapWidget('recent', renderRecentTable(getInspections({ department: 'ved' }).slice(0, 10)))}

    ${wrapWidget('backup', renderDataManagement(false))}
  `;
}

// ===== KPI Инспекторов =====
function renderInspectorKPI() {
  const allInsp = getInspections({ status: 'completed' });
  const users = getUsers();
  if (allInsp.length === 0) return '';

  // Группируем по инспекторам
  const byInspector = {};
  allInsp.forEach(i => {
    const key = i.inspectorId;
    if (!byInspector[key]) {
      byInspector[key] = { id: key, name: i.inspectorName || '—', total: 0, pass: 0, fail: 0, totalItems: 0, departments: new Set(), avgTime: 0, totalTime: 0 };
    }
    const rec = byInspector[key];
    rec.total++;
    if (i.overallResult === 'pass') rec.pass++;
    else if (i.overallResult === 'fail') rec.fail++;
    // Количество проверенных позиций (измерений)
    if (i.sections) {
      i.sections.forEach(s => { rec.totalItems += (s.measurements?.length || 0); });
    }
    rec.departments.add(i.department || 'otk');
    // Среднее время проверки
    if (i.startedAt && i.completedAt) {
      const diff = new Date(i.completedAt) - new Date(i.startedAt);
      if (diff > 0 && diff < 24 * 3600000) rec.totalTime += diff;
    }
  });

  const inspectors = Object.values(byInspector).sort((a, b) => b.total - a.total);
  const best = inspectors.reduce((a, b) => {
    const rA = a.total > 0 ? a.pass / a.total : 0;
    const rB = b.total > 0 ? b.pass / b.total : 0;
    return rB > rA ? b : a;
  });
  const mostActive = inspectors[0];

  // Определяем роль пользователя
  function getUserRole(userId) {
    const u = users.find(u => u.id === userId);
    if (!u) return '';
    const labels = { admin: 'Администратор', inspector: 'Инспектор', ved: 'ВЭД', sales: 'Продажи', superuser: 'Суперпользователь' };
    return labels[u.role] || u.role;
  }

  const rows = inspectors.map((ins, idx) => {
    const rate = ins.total > 0 ? Math.round((ins.pass / ins.total) * 100) : 0;
    const avgMin = ins.total > 0 && ins.totalTime > 0 ? Math.round(ins.totalTime / ins.total / 60000) : 0;
    const deptList = [...ins.departments].map(d => d === 'otk' ? 'ОТК' : d === 'ved' ? 'ВЭД' : d).join(', ');
    const role = getUserRole(ins.id);

    // Цвет строки: лучший — зелёный, худший rate — красноватый
    const isBest = ins === best && inspectors.length > 1;
    const isWorst = ins === inspectors[inspectors.length - 1] && inspectors.length > 1 && rate < 60;

    // Прогресс-бар годности
    const barColor = rate >= 80 ? 'var(--color-pass)' : rate >= 60 ? 'var(--color-warning)' : 'var(--color-fail)';

    return `
      <tr${isBest ? ' style="background:var(--color-pass-bg);"' : isWorst ? ' style="background:var(--color-fail-bg);"' : ''}>
        <td style="font-weight:600;">
          ${isBest ? '&#11088; ' : ''}${escapeHtml(ins.name)}
          <div style="font-size:0.75rem; color:var(--color-text-secondary);">${role} &middot; ${deptList}</div>
        </td>
        <td style="text-align:center; font-weight:700; font-size:1.1rem;">${ins.total}</td>
        <td style="text-align:center; font-weight:700; font-size:1.1rem;">${ins.totalItems}</td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <div style="flex:1; height:8px; background:var(--color-border); border-radius:4px; overflow:hidden;">
              <div style="width:${rate}%; height:100%; background:${barColor}; border-radius:4px;"></div>
            </div>
            <span style="font-weight:700; font-size:0.9rem; min-width:40px; text-align:right;">${rate}%</span>
          </div>
        </td>
        <td style="text-align:center; color:var(--color-text-secondary);">${avgMin > 0 ? avgMin + ' мин' : '—'}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="card" style="margin-bottom:24px;">
      <div class="card__header">
        <h3 class="card__title">&#128200; KPI инспекторов</h3>
        <span style="font-size:0.8rem; color:var(--color-text-secondary);">Все завершённые проверки</span>
      </div>
      <div class="card__body" style="padding:0;">
        <div class="table-wrap">
          <table class="table" style="margin:0;">
            <thead>
              <tr>
                <th>Инспектор</th>
                <th style="text-align:center;">Проверок</th>
                <th style="text-align:center;">Позиций</th>
                <th style="min-width:160px;">Процент годности</th>
                <th style="text-align:center;">Ср. время</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
      <div class="card__body" style="padding:12px 16px; border-top:1px solid var(--color-border); font-size:0.85rem; display:flex; gap:24px; flex-wrap:wrap;">
        <div>&#11088; <strong>Лучший по годности:</strong> ${escapeHtml(best.name)} (${best.total > 0 ? Math.round(best.pass / best.total * 100) : 0}%)</div>
        <div>&#128293; <strong>Самый активный:</strong> ${escapeHtml(mostActive.name)} (${mostActive.total} проверок)</div>
      </div>
    </div>
  `;
}

// ===== Рейтинг поставщиков по браку =====
function renderSupplierRating() {
  const allInsp = getInspections({ status: 'completed' });
  if (allInsp.length === 0) return '';

  const bySupplier = {};
  allInsp.forEach(i => {
    const supplier = i.productInfo?.supplier;
    if (!supplier) return;
    if (!bySupplier[supplier]) {
      bySupplier[supplier] = { name: supplier, total: 0, pass: 0, fail: 0, departments: new Set(), products: new Set() };
    }
    const rec = bySupplier[supplier];
    rec.total++;
    if (i.overallResult === 'pass') rec.pass++;
    else if (i.overallResult === 'fail') rec.fail++;
    rec.departments.add(i.department || 'otk');
    if (i.productInfo?.productType) rec.products.add(i.productInfo.productType);
  });

  const suppliers = Object.values(bySupplier)
    .filter(s => s.total >= 1)
    .sort((a, b) => {
      const rA = a.total > 0 ? a.pass / a.total : 0;
      const rB = b.total > 0 ? b.pass / b.total : 0;
      return rA - rB; // Худшие сверху
    });

  if (suppliers.length === 0) return '';

  const worstSupplier = suppliers[0];
  const bestSupplier = suppliers[suppliers.length - 1];

  const rows = suppliers.map((s, idx) => {
    const rate = s.total > 0 ? Math.round((s.pass / s.total) * 100) : 0;
    const failRate = 100 - rate;
    const deptList = [...s.departments].map(d => d === 'otk' ? 'ОТК' : d === 'ved' ? 'ВЭД' : d).join(', ');
    const productList = [...s.products].slice(0, 3).join(', ');

    const isBest = s === bestSupplier && suppliers.length > 1;
    const isWorst = s === worstSupplier && suppliers.length > 1 && rate < 70;

    const barColor = rate >= 80 ? 'var(--color-pass)' : rate >= 60 ? 'var(--color-warning)' : 'var(--color-fail)';

    // Медаль или предупреждение
    const icon = isBest ? '&#129351;' : isWorst ? '&#9888;' : '';

    return `
      <tr${isBest ? ' style="background:var(--color-pass-bg);"' : isWorst ? ' style="background:var(--color-fail-bg);"' : ''}>
        <td>
          <div style="font-weight:600;">${icon} ${escapeHtml(s.name)}</div>
          <div style="font-size:0.75rem; color:var(--color-text-secondary);">${deptList} &middot; ${escapeHtml(productList)}</div>
        </td>
        <td style="text-align:center; font-weight:700;">${s.total}</td>
        <td style="text-align:center;">
          <span style="color:var(--color-fail); font-weight:700; font-size:1.05rem;">${s.fail}</span>
          <span style="font-size:0.8rem; color:var(--color-text-secondary);"> (${failRate}%)</span>
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <div style="flex:1; height:8px; background:var(--color-border); border-radius:4px; overflow:hidden;">
              <div style="width:${rate}%; height:100%; background:${barColor}; border-radius:4px;"></div>
            </div>
            <span style="font-weight:700; font-size:0.9rem; min-width:40px; text-align:right;">${rate}%</span>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="card" style="margin-bottom:24px;">
      <div class="card__header">
        <h3 class="card__title">&#128202; Рейтинг поставщиков по качеству</h3>
        <span style="font-size:0.8rem; color:var(--color-text-secondary);">Сортировка: худшие сверху</span>
      </div>
      <div class="card__body" style="padding:0;">
        <div class="table-wrap">
          <table class="table" style="margin:0;">
            <thead>
              <tr>
                <th>Поставщик</th>
                <th style="text-align:center;">Проверок</th>
                <th style="text-align:center;">Кол-во брака</th>
                <th style="min-width:160px;">Годность</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
      <div class="card__body" style="padding:12px 16px; border-top:1px solid var(--color-border); font-size:0.85rem; display:flex; gap:24px; flex-wrap:wrap;">
        <div>&#9888; <strong style="color:var(--color-fail);">Худший:</strong> ${escapeHtml(worstSupplier.name)} (${worstSupplier.fail} брак из ${worstSupplier.total}, ${worstSupplier.total > 0 ? Math.round(worstSupplier.fail / worstSupplier.total * 100) : 0}% брака)</div>
        <div>&#129351; <strong style="color:var(--color-pass);">Лучший:</strong> ${escapeHtml(bestSupplier.name)} (${bestSupplier.pass} годных из ${bestSupplier.total}, ${bestSupplier.total > 0 ? Math.round(bestSupplier.pass / bestSupplier.total * 100) : 0}% годности)</div>
      </div>
    </div>
  `;
}

function renderSuperuser(user) {
  const otkStats = getStats('otk');
  const vedStats = getStats('ved');
  const otkOrders = getOrders({ department: 'otk' });
  const vedOrders = getOrders({ department: 'ved' });
  const otkActive = otkOrders.filter(o => o.status === 'pending' || o.status === 'in_progress').length;
  const vedActive = vedOrders.filter(o => o.status === 'pending' || o.status === 'in_progress').length;

  return `
    <div class="page-header">
      <h1 class="page-header__title">Суперпользователь — Сравнительная панель</h1>
      ${renderWidgetSettingsBtn(['otkStats','vedStats','inspectorKPI','supplierRating','navigation','recent','backup','telegramBot'])}
    </div>

    ${wrapWidget('otkStats', `
    <h2 style="font-size:1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px;">ОТК — Инспекции по контрактам</h2>
    <div class="stats-grid" style="margin-bottom:24px;">
      <div class="stat-card">
        <div class="stat-card__value">${otkStats.totalTemplates}</div>
        <div class="stat-card__label">Шаблонов ОТК</div>
      </div>
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${otkActive}</div>
        <div class="stat-card__label">Партий в работе</div>
      </div>
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${otkStats.passRate}%</div>
        <div class="stat-card__label">Процент годности</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__value">${otkStats.totalInspections}</div>
        <div class="stat-card__label">Всего проверок</div>
      </div>
    </div>
    `)}

    ${wrapWidget('vedStats', `
    <h2 style="font-size:1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px;">ВЭД — Предпогрузочные инспекции (ППИ)</h2>
    <div class="stats-grid" style="margin-bottom:24px;">
      <div class="stat-card">
        <div class="stat-card__value">${vedStats.totalTemplates}</div>
        <div class="stat-card__label">Шаблонов ППИ</div>
      </div>
      <div class="stat-card stat-card--warning">
        <div class="stat-card__value">${vedActive}</div>
        <div class="stat-card__label">Партий в работе</div>
      </div>
      <div class="stat-card stat-card--pass">
        <div class="stat-card__value">${vedStats.passRate}%</div>
        <div class="stat-card__label">Процент годности ППИ</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__value">${vedStats.totalInspections}</div>
        <div class="stat-card__label">Всего проверок ППИ</div>
      </div>
    </div>
    `)}

    ${wrapWidget('inspectorKPI', renderInspectorKPI())}

    ${wrapWidget('supplierRating', renderSupplierRating())}

    ${wrapWidget('navigation', `
    <div class="page-header">
      <h2 class="page-header__title" style="font-size:1.1rem;">Навигация</h2>
    </div>
    <div style="display:flex; gap:12px; margin-bottom:24px; flex-wrap:wrap;">
      <a href="#/orders" class="btn btn--outline">Все партии</a>
      <a href="#/templates" class="btn btn--outline">Все шаблоны</a>
      <a href="#/analytics" class="btn btn--outline">&#128202; Аналитика</a>
      <a href="#/history" class="btn btn--outline">Журнал проверок</a>
      <a href="#/users" class="btn btn--outline">Пользователи</a>
      <a href="#/audit" class="btn btn--outline">Журнал действий</a>
    </div>
    `)}

    ${wrapWidget('recent', renderRecentTable(getInspections().slice(0, 10)))}

    ${wrapWidget('backup', renderDataManagement(true))}

    ${wrapWidget('telegramBot', renderTelegramBot())}
  `;
}

function renderTelegramBot() {
  return `
    <div class="card" style="margin-top:24px;">
      <div class="card__header">
        <h3 class="card__title">&#129302; Telegram-бот</h3>
      </div>
      <div class="card__body">
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:12px;">
          <span id="bot-status-indicator" style="width:12px;height:12px;border-radius:50%;background:var(--color-border);display:inline-block;"></span>
          <span id="bot-status-text" style="font-size:0.9rem;">Проверка...</span>
          <span id="bot-uptime" style="font-size:0.8rem; color:var(--color-text-muted); margin-left:auto;"></span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn--success btn--sm" id="btn-bot-start">&#9654; Запустить</button>
          <button class="btn btn--danger btn--sm" id="btn-bot-stop">&#9632; Остановить</button>
          <button class="btn btn--outline btn--sm" id="btn-bot-restart">&#8635; Перезапустить</button>
        </div>
      </div>
    </div>
  `;
}

function renderDataManagement(showNuke) {
  const storageSt = getStorageStats();
  const storageMB = (storageSt.totalBytes / (1024 * 1024)).toFixed(2);
  return `
    <div class="card" style="margin-top:24px;">
      <div class="card__header">
        <h3 class="card__title">&#128451; Резервное копирование</h3>
      </div>
      <div class="card__body">
        <p style="margin:0 0 12px; color:var(--color-text-muted); font-size:0.85rem;">
          Полный бекап: пользователи, шаблоны, проверки, партии, папки, фильтры, журнал действий
        </p>
        <div class="data-mgmt">
          <button class="btn btn--outline btn--sm" id="btn-export-json">&#128190; Скачать бекап (JSON)</button>
          <button class="btn btn--outline btn--sm" id="btn-import-json">&#128194; Загрузить бекап</button>
          <input type="file" id="import-file-input" accept=".json" style="display:none;">
        </div>
        <div class="data-mgmt__stat" style="margin-top:12px; font-size:0.85rem;">
          <strong>${storageSt.users}</strong> пользователей &middot;
          <strong>${storageSt.templates}</strong> шаблонов &middot;
          <strong>${storageSt.inspections}</strong> проверок &middot;
          <strong>${storageSt.orders}</strong> партий &middot;
          <strong>${storageSt.folders}</strong> папок &middot;
          <strong>${storageSt.templateFilters}</strong> фильтров &middot;
          Объём: <strong>${storageMB} МБ</strong>
        </div>
        ${showNuke ? `
        <div style="margin-top:20px; padding-top:16px; border-top:1px solid var(--color-border);">
          <button class="btn btn--danger btn--sm" id="btn-nuke-all">&#9760; Удалить ВСЕ данные</button>
        </div>` : ''}
      </div>
    </div>
  `;
}

function renderRecentTable(inspections) {
  if (inspections.length === 0) {
    return `
      <div class="empty-state">
        <div class="empty-state__icon">&#128203;</div>
        <div class="empty-state__text">Проверок пока нет</div>
      </div>
    `;
  }

  const rows = inspections.map(i => {
    const resultClass = i.overallResult === 'pass' ? 'tr--pass' : i.overallResult === 'fail' ? 'tr--fail' : '';
    const resultBadge = i.overallResult === 'pass'
      ? '<span class="badge badge--pass">ГОДЕН</span>'
      : i.overallResult === 'fail'
        ? '<span class="badge badge--fail">БРАК</span>'
        : '<span class="badge badge--neutral">В процессе</span>';
    return `
      <tr class="${resultClass} tr--clickable" data-href="#/results/${i.id}">
        <td>${formatDateTime(i.completedAt || i.startedAt)}</td>
        <td>${i.templateName || '—'}</td>
        <td>${escapeHtml(i.productInfo?.productType || '—')}</td>
        <td>${i.productInfo?.serialNumber || '—'}</td>
        <td>${resultBadge}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="card">
      <div class="card__header">
        <h3 class="card__title">Последние проверки</h3>
      </div>
      <div class="table-wrap">
        <table class="table" id="recent-table">
          <thead>
            <tr>
              <th>Дата</th>
              <th>Шаблон</th>
              <th>Тип изделия</th>
              <th>Серийный №</th>
              <th>Результат</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;
}

export function init() {
  document.querySelectorAll('tr[data-href]').forEach(tr => {
    tr.addEventListener('click', () => {
      window.location.hash = tr.dataset.href;
    });
  });
  document.getElementById('pending-orders-table')?.querySelectorAll('tr[data-href]').forEach(tr => {
    tr.addEventListener('click', () => {
      window.location.hash = tr.dataset.href;
    });
  });
  document.getElementById('my-orders-table')?.querySelectorAll('tr[data-href]').forEach(tr => {
    tr.addEventListener('click', () => {
      window.location.hash = tr.dataset.href;
    });
  });

  // Widget settings button
  document.getElementById('btn-widget-settings')?.addEventListener('click', () => {
    showWidgetSettingsModal();
  });

  // Export JSON
  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const data = exportAll();
    downloadFile(data, `otk_backup_${new Date().toISOString().slice(0,10)}.json`, 'application/json');
    showToast('Данные экспортированы', 'success');
  });

  // Import JSON
  const importInput = document.getElementById('import-file-input');
  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    importInput?.click();
  });
  importInput?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      // Предварительный анализ бекапа
      let data;
      try { data = JSON.parse(ev.target.result); } catch { showToast('Ошибка: некорректный JSON', 'error'); return; }
      const counts = [];
      if (data.users) counts.push(`${data.users.length} пользователей`);
      if (data.templates) counts.push(`${data.templates.length} шаблонов`);
      if (data.inspections) counts.push(`${data.inspections.length} проверок`);
      if (data.orders) counts.push(`${data.orders.length} партий`);
      const info = counts.length > 0 ? counts.join(', ') : 'данные';
      const dateInfo = data.exportedAt ? ` от ${new Date(data.exportedAt).toLocaleDateString('ru-RU')}` : '';

      showConfirm(
        'Импорт бекапа',
        `Загрузить бекап${dateInfo}? Содержимое: ${info}. Текущие данные будут перезаписаны.`,
        async () => {
          showToast('Импорт и синхронизация...', 'info');
          const ok = await importAll(ev.target.result);
          if (ok) {
            showToast('Данные импортированы и отправлены на сервер. Перезагрузка...', 'success');
            setTimeout(() => window.location.reload(), 500);
          } else {
            showToast('Ошибка импорта: некорректный формат', 'error');
          }
        }
      );
    };
    reader.readAsText(file);
  });

  // Nuke all
  document.getElementById('btn-nuke-all')?.addEventListener('click', () => {
    showNukeModal();
  });

  // ====== Telegram Bot controls ======
  initBotControls();
}

// ==================== TELEGRAM BOT CONTROLS ====================

function initBotControls() {
  const indicator = document.getElementById('bot-status-indicator');
  const statusText = document.getElementById('bot-status-text');
  const uptimeEl = document.getElementById('bot-uptime');
  const btnStart = document.getElementById('btn-bot-start');
  const btnStop = document.getElementById('btn-bot-stop');
  const btnRestart = document.getElementById('btn-bot-restart');

  if (!indicator) return; // widget not rendered

  function updateUI(running, uptime) {
    indicator.style.background = running ? 'var(--color-pass)' : 'var(--color-fail)';
    statusText.textContent = running ? 'Работает' : 'Остановлен';
    if (uptimeEl) uptimeEl.textContent = running && uptime ? `Аптайм: ${uptime}` : '';
    if (btnStart) btnStart.disabled = running;
    if (btnStop) btnStop.disabled = !running;
  }

  function checkStatus() {
    fetch('/api/bot.php?action=status')
      .then(r => r.json())
      .then(data => updateUI(data.running, data.uptime))
      .catch(() => {
        indicator.style.background = 'var(--color-border)';
        statusText.textContent = 'Нет связи';
      });
  }

  function botAction(action) {
    statusText.textContent = action === 'start' ? 'Запуск...' : action === 'stop' ? 'Остановка...' : 'Перезапуск...';
    indicator.style.background = 'var(--color-warning)';
    [btnStart, btnStop, btnRestart].forEach(b => { if (b) b.disabled = true; });

    fetch(`/api/bot.php?action=${action}`, { method: 'POST' })
      .then(r => r.json())
      .then(data => {
        updateUI(data.running, null);
        showToast(data.message, data.ok ? 'success' : 'error');
        setTimeout(checkStatus, 2000);
      })
      .catch(() => {
        showToast('Ошибка связи с сервером', 'error');
        checkStatus();
      });
  }

  btnStart?.addEventListener('click', () => botAction('start'));
  btnStop?.addEventListener('click', () => botAction('stop'));
  btnRestart?.addEventListener('click', () => botAction('restart'));

  checkStatus();
}

// ==================== WIDGET SETTINGS MODAL ====================

function showWidgetSettingsModal() {
  const widgets = document.querySelectorAll('.dashboard-widget[data-widget]');
  if (widgets.length === 0) return;

  const prefs = getWidgetPrefs();
  const widgetKeys = [];
  widgets.forEach(w => {
    const key = w.dataset.widget;
    if (!widgetKeys.includes(key)) widgetKeys.push(key);
  });

  const toggles = widgetKeys.map(key => {
    const checked = prefs[key] !== false ? 'checked' : '';
    const label = WIDGET_LABELS[key] || key;
    return `
      <label class="widget-toggle" style="display:flex; align-items:center; gap:10px; padding:8px 0; cursor:pointer;">
        <input type="checkbox" data-widget-key="${key}" ${checked} style="width:18px; height:18px; accent-color:var(--color-primary);">
        <span style="font-size:0.95rem;">${label}</span>
      </label>
    `;
  }).join('');

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div class="modal" style="max-width:400px;">
      <div class="modal__header">
        <h3 class="modal__title">&#9881; Настройка виджетов</h3>
      </div>
      <div class="modal__body">
        <p style="margin:0 0 12px; color:var(--color-text-secondary); font-size:0.85rem;">
          Выберите, какие секции отображать на дашборде. Настройки сохраняются в браузере.
        </p>
        <div class="widget-toggles">${toggles}</div>
      </div>
      <div class="modal__footer" style="display:flex; gap:8px; justify-content:flex-end;">
        <button class="btn btn--ghost" id="widget-settings-reset">Сбросить</button>
        <button class="btn btn--primary" id="widget-settings-save">Сохранить</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // Close on overlay click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  // Save
  overlay.querySelector('#widget-settings-save').addEventListener('click', () => {
    const newPrefs = {};
    overlay.querySelectorAll('[data-widget-key]').forEach(cb => {
      newPrefs[cb.dataset.widgetKey] = cb.checked;
    });
    saveWidgetPrefs(newPrefs);

    // Apply visibility immediately
    document.querySelectorAll('.dashboard-widget[data-widget]').forEach(w => {
      const key = w.dataset.widget;
      w.style.display = newPrefs[key] === false ? 'none' : '';
    });

    overlay.remove();
    showToast('Настройки дашборда сохранены', 'success');
  });

  // Reset
  overlay.querySelector('#widget-settings-reset').addEventListener('click', () => {
    overlay.querySelectorAll('[data-widget-key]').forEach(cb => {
      cb.checked = true;
    });
  });
}

// ==================== NUKE MODAL ====================

const NUKE_PASSWORD = '133113';

function showNukeModal() {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay nuke-overlay';
  overlay.style.display = 'flex';

  overlay.innerHTML = `
    <div class="nuke-modal">
      <div class="nuke-modal__icon">&#9888;</div>
      <div class="nuke-modal__title">УДАЛЕНИЕ ВСЕХ ДАННЫХ</div>
      <div class="nuke-modal__text">
        Будут удалены <strong>все</strong> данные: пользователи, шаблоны,
        проверки, партии, журнал действий, фильтры и статистика.<br>
        <strong>Это действие необратимо.</strong>
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label class="form-group__label" for="nuke-password">Введите пароль для подтверждения</label>
        <input class="form-input" type="password" id="nuke-password" placeholder="Пароль" autocomplete="off">
        <div class="nuke-modal__error" id="nuke-error" style="display:none; color:var(--color-fail); font-size:0.85rem; margin-top:4px;">
          Неверный пароль
        </div>
      </div>
      <div class="nuke-modal__buttons">
        <button class="btn btn--ghost" id="nuke-cancel">Отмена</button>
        <button class="btn btn--danger" id="nuke-confirm">Удалить всё</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const pwdInput = overlay.querySelector('#nuke-password');
  pwdInput.focus();

  overlay.querySelector('#nuke-cancel').addEventListener('click', () => {
    overlay.remove();
  });

  async function doNuke() {
    const pwd = pwdInput.value.trim();
    if (pwd !== NUKE_PASSWORD) {
      overlay.querySelector('#nuke-error').style.display = 'block';
      pwdInput.value = '';
      pwdInput.focus();
      return;
    }

    // Очистить сервер
    try {
      await fetch('/api/reset.php', { method: 'POST' });
    } catch (e) { /* ignore */ }

    // Очистить сессию
    sessionStorage.removeItem('otk_session');

    overlay.innerHTML = `
      <div class="nuke-modal">
        <div class="nuke-modal__icon">&#9888;</div>
        <div class="nuke-modal__title">ДАННЫЕ УДАЛЕНЫ</div>
        <div class="nuke-modal__text">Все данные очищены. Перезагрузка...</div>
      </div>
    `;
    setTimeout(() => window.location.reload(), 1500);
  }

  overlay.querySelector('#nuke-confirm').addEventListener('click', doNuke);
  pwdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doNuke();
  });
}
