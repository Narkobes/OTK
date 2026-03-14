// ===========================================
// analytics.js — Аналитический дашборд
// ===========================================

import { getInspections, getOrders, getUsers } from '../store.js';
import { escapeHtml, formatDate, downloadFile } from '../utils.js';
import { isAdmin, isVed, isSuperuser, isAdminLike, getUserDepartment, getCurrentUser } from '../auth.js';
import { drawLineChart, drawBarChart, drawPieChart } from '../utils/chart.js';

// ==================== Aggregation ====================

function aggregateByWeek(inspections) {
  const weeks = {};
  inspections.forEach(ins => {
    const d = new Date(ins.completedAt || ins.startedAt);
    const weekStart = new Date(d);
    weekStart.setDate(d.getDate() - d.getDay() + 1);
    const key = weekStart.toISOString().slice(0, 10);
    if (!weeks[key]) weeks[key] = { week: key, total: 0, passed: 0, failed: 0 };
    weeks[key].total++;
    if (ins.overallResult === 'pass') weeks[key].passed++;
    if (ins.overallResult === 'fail') weeks[key].failed++;
  });
  return Object.values(weeks).sort((a, b) => a.week.localeCompare(b.week));
}

function aggregateBySupplier(inspections) {
  const map = {};
  inspections.forEach(ins => {
    const supplier = ins.productInfo?.supplier || 'Неизвестно';
    if (!map[supplier]) map[supplier] = { supplier, total: 0, passed: 0 };
    map[supplier].total++;
    if (ins.overallResult === 'pass') map[supplier].passed++;
  });
  return Object.values(map)
    .map(s => ({ ...s, rate: s.total > 0 ? Math.round((s.passed / s.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total);
}

function aggregateBySection(inspections) {
  const map = {};
  inspections.forEach(ins => {
    (ins.sections || []).forEach(sec => {
      const name = sec.title || sec.checkType || 'Без имени';
      if (!map[name]) map[name] = { name, total: 0, failCount: 0 };
      map[name].total++;
      if (sec.sectionResult === 'fail') map[name].failCount++;
    });
  });
  return Object.values(map).sort((a, b) => b.failCount - a.failCount);
}

function getTopFailingParams(inspections, n = 5) {
  const map = {};
  inspections.forEach(ins => {
    (ins.sections || []).forEach(sec => {
      (sec.measurements || []).forEach(m => {
        if (m.result === 'pass' || m.result === 'fail') {
          if (!map[m.name]) map[m.name] = { name: m.name, totalChecks: 0, failCount: 0 };
          map[m.name].totalChecks++;
          if (m.result === 'fail') map[m.name].failCount++;
        }
      });
    });
  });
  return Object.values(map)
    .filter(p => p.failCount > 0)
    .sort((a, b) => b.failCount - a.failCount)
    .slice(0, n);
}

function aggregateByProductType(inspections) {
  const map = {};
  inspections.forEach(ins => {
    const pt = ins.productInfo?.productType || 'Неизвестно';
    if (!map[pt]) map[pt] = { name: pt, total: 0, passed: 0, failed: 0 };
    map[pt].total++;
    if (ins.overallResult === 'pass') map[pt].passed++;
    if (ins.overallResult === 'fail') map[pt].failed++;
  });
  return Object.values(map)
    .map(p => ({ ...p, failRate: p.total > 0 ? Math.round((p.failed / p.total) * 100) : 0 }))
    .sort((a, b) => b.failed - a.failed);
}

function aggregateByInspector(inspections) {
  const map = {};
  inspections.forEach(ins => {
    const name = ins.inspectorName || ins.inspectorId || 'Неизвестно';
    const id = ins.inspectorId || name;
    if (!map[id]) map[id] = { id, name, total: 0, passed: 0, totalDuration: 0, durationCount: 0 };
    map[id].total++;
    if (ins.overallResult === 'pass') map[id].passed++;
    if (ins.startedAt && ins.completedAt) {
      const dur = (new Date(ins.completedAt) - new Date(ins.startedAt)) / 60000;
      if (dur > 0 && dur < 600) { map[id].totalDuration += dur; map[id].durationCount++; }
    }
  });
  return Object.values(map)
    .map(i => ({
      ...i,
      passRate: i.total > 0 ? Math.round((i.passed / i.total) * 100) : 0,
      avgDuration: i.durationCount > 0 ? Math.round(i.totalDuration / i.durationCount) : 0
    }))
    .sort((a, b) => b.total - a.total);
}

function calcAvgDuration(inspections) {
  const durations = inspections
    .filter(i => i.startedAt && i.completedAt)
    .map(i => (new Date(i.completedAt) - new Date(i.startedAt)) / 60000);
  if (durations.length === 0) return 0;
  return Math.round(durations.reduce((s, d) => s + d, 0) / durations.length);
}

function getSupplierDefects(inspections, supplierName) {
  const map = {};
  inspections
    .filter(i => (i.productInfo?.supplier || 'Неизвестно') === supplierName)
    .forEach(ins => {
      (ins.sections || []).forEach(sec => {
        (sec.measurements || []).forEach(m => {
          if (m.result === 'fail') {
            if (!map[m.name]) map[m.name] = 0;
            map[m.name]++;
          }
        });
      });
    });
  return Object.entries(map)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

function aggregateSupplierByWeek(inspections, supplierName) {
  return aggregateByWeek(
    inspections.filter(i => (i.productInfo?.supplier || 'Неизвестно') === supplierName)
  );
}

function getSupplierContracts(orders, supplierName) {
  return orders.filter(o => o.supplier === supplierName).length;
}

function getMostProblematicParam(inspections) {
  const map = {};
  inspections.forEach(ins => {
    (ins.sections || []).forEach(sec => {
      (sec.measurements || []).forEach(m => {
        if (m.result === 'pass' || m.result === 'fail') {
          if (!map[m.name]) map[m.name] = { name: m.name, total: 0, fails: 0 };
          map[m.name].total++;
          if (m.result === 'fail') map[m.name].fails++;
        }
      });
    });
  });
  const params = Object.values(map).filter(p => p.fails > 0);
  if (params.length === 0) return null;
  params.sort((a, b) => (b.fails / b.total) - (a.fails / a.total));
  return { name: params[0].name, failRate: Math.round((params[0].fails / params[0].total) * 100) };
}

// ==================== Filter Helpers ====================

function getFilteredInspections() {
  const dateFrom = document.getElementById('f-date-from')?.value || '';
  const dateTo = document.getElementById('f-date-to')?.value || '';
  const productType = document.getElementById('f-product-type')?.value || '';
  const supplier = document.getElementById('f-supplier')?.value || '';
  const inspectorId = document.getElementById('f-inspector')?.value || '';

  const filters = { status: 'completed' };
  if (dateFrom) filters.dateFrom = dateFrom;
  if (dateTo) filters.dateTo = dateTo + 'T23:59:59';
  if (productType) filters.productType = productType;
  if (inspectorId) filters.inspectorId = inspectorId;

  // Department scoping
  const dept = getUserDepartment();
  if (dept) filters.department = dept;

  let list = getInspections(filters);

  // Supplier filter (from order context in productInfo)
  if (supplier) {
    const s = supplier.toLowerCase();
    list = list.filter(i => (i.productInfo?.supplier || '').toLowerCase().includes(s));
  }

  return list;
}

// ==================== Render ====================

export function render() {
  const admin = isAdmin();
  const adminLike = isAdminLike();
  const dept = getUserDepartment();
  const deptFilter = dept ? { department: dept } : {};
  const allInspections = getInspections({ status: 'completed', ...deptFilter });
  const orders = getOrders(deptFilter);

  // Unique values for filters
  const productTypes = [...new Set(allInspections.map(i => i.productInfo?.productType).filter(Boolean))];
  const suppliers = [...new Set(orders.map(o => o.supplier).filter(Boolean))];
  const users = adminLike ? getUsers().filter(u => u.role === 'inspector') : [];

  const productTypeOptions = productTypes.map(t =>
    `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`
  ).join('');

  const supplierOptions = suppliers.map(s =>
    `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`
  ).join('');

  const inspectorOptions = users.map(u =>
    `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)}</option>`
  ).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Аналитика</h1>
      <div class="page-header__actions no-print">
        <button class="btn btn--outline btn--sm" id="btn-export-analytics">&#128190; Экспорт CSV</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card__body">
        <div class="form-row" style="gap:12px; align-items:flex-end;">
          <div class="form-group" style="flex:1; min-width:130px;">
            <label class="form-group__label">Дата от</label>
            <input class="form-input" type="date" id="f-date-from">
          </div>
          <div class="form-group" style="flex:1; min-width:130px;">
            <label class="form-group__label">Дата до</label>
            <input class="form-input" type="date" id="f-date-to">
          </div>
          <div class="form-group" style="flex:1; min-width:130px;">
            <label class="form-group__label">Тип изделия</label>
            <select class="form-input" id="f-product-type">
              <option value="">Все</option>
              ${productTypeOptions}
            </select>
          </div>
          <div class="form-group" style="flex:1; min-width:130px;">
            <label class="form-group__label">Поставщик</label>
            <select class="form-input" id="f-supplier">
              <option value="">Все</option>
              ${supplierOptions}
            </select>
          </div>
          ${adminLike ? `
          <div class="form-group" style="flex:1; min-width:130px;">
            <label class="form-group__label">Инспектор</label>
            <select class="form-input" id="f-inspector">
              <option value="">Все</option>
              ${inspectorOptions}
            </select>
          </div>
          ` : ''}
          <div class="form-group">
            <button class="btn btn--primary btn--sm" id="btn-apply-filters">Применить</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Summary Cards -->
    <div id="analytics-summary" class="stats-grid" style="margin-bottom:16px;"></div>

    <!-- Charts Grid -->
    <div id="analytics-charts" class="analytics-grid"></div>

    <!-- Supplier Compare -->
    <h2 style="margin-top:32px; font-size:1.1rem; text-transform:uppercase; letter-spacing:1px;">Сравнение поставщиков</h2>
    <div id="supplier-compare" class="supplier-compare-grid" style="margin-bottom:24px;"></div>

    <!-- Supplier Analytics -->
    <h2 style="margin-top:32px; font-size:1.1rem; text-transform:uppercase; letter-spacing:1px;">Аналитика по поставщикам</h2>
    <div id="analytics-suppliers"></div>
  `;
}

function renderSummaryCards(inspections) {
  const total = inspections.length;
  const passed = inspections.filter(i => i.overallResult === 'pass').length;
  const failed = total - passed;
  const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
  const avgDuration = calcAvgDuration(inspections);
  const problematic = getMostProblematicParam(inspections);

  const container = document.getElementById('analytics-summary');
  if (!container) return;

  // Check if single inspector is selected
  const selectedInspectorId = document.getElementById('f-inspector')?.value || '';
  let inspectorCard = '';
  if (selectedInspectorId && inspections.length > 0) {
    const inspName = inspections[0]?.inspectorName || 'Инспектор';
    inspectorCard = `
      <div class="stat-card" style="border-top:3px solid var(--color-primary);">
        <div class="stat-card__value" style="font-size:1rem;">${escapeHtml(inspName)}</div>
        <div class="stat-card__label">Выбранный инспектор: ${total} проверок, ${passed} годен, ${failed} брак</div>
      </div>
    `;
  }

  container.innerHTML = `
    ${inspectorCard}
    <div class="stat-card">
      <div class="stat-card__value">${total}</div>
      <div class="stat-card__label">Проверок за период</div>
    </div>
    <div class="stat-card">
      <div class="stat-card__value" style="color:${passRate >= 80 ? 'var(--color-pass)' : passRate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)'};">${passRate}%</div>
      <div class="stat-card__label">Процент годности</div>
    </div>
    <div class="stat-card">
      <div class="stat-card__value">${avgDuration > 0 ? avgDuration + ' мин' : '—'}</div>
      <div class="stat-card__label">Ср. время проверки</div>
    </div>
    <div class="stat-card">
      <div class="stat-card__value" style="font-size:${problematic ? '1rem' : '1.4rem'}; color:var(--color-fail);">${problematic ? escapeHtml(problematic.name) : '—'}</div>
      <div class="stat-card__label">${problematic ? `Проблемный параметр (${problematic.failRate}% брака)` : 'Нет проблемных параметров'}</div>
    </div>
  `;
}

function renderCharts(inspections) {
  const adminLike = isAdminLike();
  const container = document.getElementById('analytics-charts');
  if (!container) return;

  const weekData = aggregateByWeek(inspections);
  const supplierData = aggregateBySupplier(inspections);
  const sectionData = aggregateBySection(inspections);
  const topFailing = getTopFailingParams(inspections, 5);
  const productTypeData = aggregateByProductType(inspections);
  const inspectorData = adminLike ? aggregateByInspector(inspections) : [];

  // Result distribution for pie
  const passed = inspections.filter(i => i.overallResult === 'pass').length;
  const failed = inspections.filter(i => i.overallResult === 'fail').length;

  let chartsHtml = `
    <div class="chart-card">
      <div class="chart-card__title">Тренд годности по неделям</div>
      <canvas id="chart-trend" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Объём проверок по неделям</div>
      <canvas id="chart-volume" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Брак по типу изделия</div>
      <canvas id="chart-product-types" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Годность по поставщикам</div>
      <canvas id="chart-suppliers" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Результаты проверок</div>
      <canvas id="chart-pie" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Дефекты по секциям</div>
      <canvas id="chart-sections" style="width:100%; height:250px;"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-card__title">Топ-5 проблемных параметров</div>
      <canvas id="chart-params" style="width:100%; height:250px;"></canvas>
    </div>
  `;

  if (adminLike && inspectorData.length > 0) {
    chartsHtml += `
      <div class="chart-card" style="grid-column: 1 / -1;">
        <div class="chart-card__title">KPI инспекторов</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; align-items:start;">
          <div class="table-wrap">
            <table class="supplier-table" style="font-size:0.85rem;">
              <thead><tr>
                <th>Инспектор</th>
                <th>Проверок</th>
                <th>Годен</th>
                <th>Брак</th>
                <th>% годности</th>
                <th>Ср. время</th>
              </tr></thead>
              <tbody>
                ${inspectorData.map(i => {
                  const failed = i.total - i.passed;
                  const rateColor = i.passRate >= 80 ? 'var(--color-pass)' : i.passRate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)';
                  return `<tr>
                    <td><strong>${escapeHtml(i.name)}</strong></td>
                    <td>${i.total}</td>
                    <td style="color:var(--color-pass);">${i.passed}</td>
                    <td style="color:var(--color-fail);">${failed}</td>
                    <td style="color:${rateColor}; font-weight:600;">${i.passRate}%</td>
                    <td>${i.avgDuration > 0 ? i.avgDuration + ' мин' : '—'}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <canvas id="chart-inspectors" style="width:100%; height:250px;"></canvas>
        </div>
      </div>
    `;
  }

  container.innerHTML = chartsHtml;

  // Draw after DOM update
  requestAnimationFrame(() => {
    // 1. Trend line chart (pass rate by week)
    const trendCanvas = document.getElementById('chart-trend');
    if (trendCanvas && weekData.length > 0) {
      drawLineChart(trendCanvas, {
        labels: weekData.map(w => w.week.slice(5)),
        datasets: [
          { label: '% годности', data: weekData.map(w => w.total > 0 ? Math.round((w.passed / w.total) * 100) : 0), color: '#00E676' },
          { label: '% брака', data: weekData.map(w => w.total > 0 ? Math.round((w.failed / w.total) * 100) : 0), color: '#FF1744' }
        ],
        yLabel: '%'
      });
    }

    // 2. Volume bar chart
    const volumeCanvas = document.getElementById('chart-volume');
    if (volumeCanvas && weekData.length > 0) {
      drawBarChart(volumeCanvas, {
        labels: weekData.map(w => w.week.slice(5)),
        values: weekData.map(w => w.total),
        colors: weekData.map(() => '#448AFF'),
        yLabel: 'Проверок'
      });
    }

    // 3. Product type defect chart
    const ptCanvas = document.getElementById('chart-product-types');
    if (ptCanvas && productTypeData.length > 0) {
      drawBarChart(ptCanvas, {
        labels: productTypeData.map(p => p.name),
        values: productTypeData.map(p => p.failed),
        colors: productTypeData.map(p => p.failRate >= 80 ? '#FF1744' : p.failRate >= 50 ? '#FFD600' : '#FF8A65'),
        yLabel: 'Кол-во брака'
      });
    }

    // 4. Suppliers bar chart (pass rate)
    const suppCanvas = document.getElementById('chart-suppliers');
    if (suppCanvas && supplierData.length > 0) {
      drawBarChart(suppCanvas, {
        labels: supplierData.map(s => s.supplier),
        values: supplierData.map(s => s.rate),
        colors: supplierData.map(s => s.rate >= 80 ? '#00E676' : s.rate >= 50 ? '#FFD600' : '#FF1744'),
        yLabel: '% годности'
      });
    }

    // 4. Pie chart
    const pieCanvas = document.getElementById('chart-pie');
    if (pieCanvas) {
      drawPieChart(pieCanvas, {
        labels: ['Годен', 'Брак'],
        values: [passed, failed],
        colors: ['#00E676', '#FF1744']
      });
    }

    // 5. Sections defects
    const secCanvas = document.getElementById('chart-sections');
    if (secCanvas && sectionData.length > 0) {
      const top = sectionData.slice(0, 8);
      drawBarChart(secCanvas, {
        labels: top.map(s => s.name),
        values: top.map(s => s.failCount),
        colors: top.map(() => '#FFD600'),
        yLabel: 'Кол-во дефектов'
      });
    }

    // 6. Top failing params (horizontal bar)
    const paramsCanvas = document.getElementById('chart-params');
    if (paramsCanvas && topFailing.length > 0) {
      drawBarChart(paramsCanvas, {
        labels: topFailing.map(p => p.name),
        values: topFailing.map(p => p.failCount),
        colors: topFailing.map(() => '#FF1744'),
        horizontal: true
      });
    }

    // 7. Inspectors comparison
    if (adminLike) {
      const insCanvas = document.getElementById('chart-inspectors');
      if (insCanvas && inspectorData.length > 0) {
        drawBarChart(insCanvas, {
          labels: inspectorData.map(i => i.name),
          values: inspectorData.map(i => i.passRate),
          colors: inspectorData.map(i => i.passRate >= 80 ? '#00E676' : i.passRate >= 50 ? '#FFD600' : '#FF1744'),
          yLabel: '% годности'
        });
      }
    }
  });
}

function renderSupplierSection(inspections) {
  const container = document.getElementById('analytics-suppliers');
  if (!container) return;

  const supplierData = aggregateBySupplier(inspections);
  const orders = getOrders();

  if (supplierData.length === 0) {
    container.innerHTML = '<div class="card" style="padding:24px; text-align:center; opacity:0.6;">Нет данных по поставщикам</div>';
    return;
  }

  const rows = supplierData.map((s, idx) => {
    const rateClass = s.rate >= 80 ? 'supplier-row--good' : s.rate >= 50 ? 'supplier-row--warn' : 'supplier-row--bad';
    const failed = s.total - s.passed;
    const defects = getSupplierDefects(inspections, s.supplier);
    const topDefect = defects.length > 0 ? `${escapeHtml(defects[0].name)} (${defects[0].count})` : '—';
    const contracts = getSupplierContracts(orders, s.supplier);

    const defectList = defects.length > 0
      ? `<ul class="supplier-defects">${defects.map(d =>
          `<li>${escapeHtml(d.name)} <span>${d.count} браков</span></li>`
        ).join('')}</ul>`
      : '<p style="font-size:0.85rem; opacity:0.6;">Дефектов не обнаружено</p>';

    return `
      <tr class="${rateClass}" data-pass-rate="${s.rate}">
        <td><strong>${escapeHtml(s.supplier)}</strong></td>
        <td>${s.total}</td>
        <td style="color:var(--color-pass);">${s.passed}</td>
        <td style="color:var(--color-fail);">${failed}</td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <div style="flex:1; height:6px; background:var(--color-border); border-radius:3px; overflow:hidden;">
              <div style="width:${s.rate}%; height:100%; background:${s.rate >= 80 ? 'var(--color-pass)' : s.rate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)'};"></div>
            </div>
            <span style="min-width:36px; text-align:right;">${s.rate}%</span>
          </div>
        </td>
        <td>${topDefect}</td>
        <td>${contracts}</td>
        <td><button class="btn btn--ghost btn--sm" data-action="toggle-supplier" data-idx="${idx}">Подробнее</button></td>
      </tr>
      <tr>
        <td colspan="8" style="padding:0;">
          <div class="supplier-detail" id="supplier-detail-${idx}">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
              <div>
                <h4 style="font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px;">Топ дефектных параметров</h4>
                ${defectList}
              </div>
              <div>
                <h4 style="font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px;">Тренд по неделям</h4>
                <canvas id="chart-supplier-${idx}" style="width:100%; height:150px;"></canvas>
              </div>
            </div>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="card" style="margin-top:12px;">
      <div class="table-wrap">
        <table class="supplier-table">
          <thead>
            <tr>
              <th>Поставщик</th>
              <th>Проверок</th>
              <th>Годен</th>
              <th>Брак</th>
              <th style="min-width:150px;">% годности</th>
              <th>Топ-дефект</th>
              <th>Контрактов</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;

  // Toggle handler for supplier details
  container.querySelectorAll('[data-action="toggle-supplier"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.dataset.idx;
      const detail = document.getElementById(`supplier-detail-${idx}`);
      if (!detail) return;
      const isOpen = detail.classList.toggle('supplier-detail--open');
      btn.textContent = isOpen ? 'Скрыть' : 'Подробнее';

      // Draw mini chart on first open
      if (isOpen && !detail.dataset.charted) {
        detail.dataset.charted = 'true';
        const supplier = supplierData[idx];
        const weekData = aggregateSupplierByWeek(inspections, supplier.supplier);
        const canvas = document.getElementById(`chart-supplier-${idx}`);
        if (canvas && weekData.length > 0) {
          requestAnimationFrame(() => {
            drawBarChart(canvas, {
              labels: weekData.map(w => w.week.slice(5)),
              values: weekData.map(w => w.total > 0 ? Math.round((w.passed / w.total) * 100) : 0),
              colors: weekData.map(w => {
                const r = w.total > 0 ? Math.round((w.passed / w.total) * 100) : 0;
                return r >= 80 ? '#00E676' : r >= 50 ? '#FFD600' : '#FF1744';
              }),
              yLabel: '% годности'
            });
          });
        }
      }
    });
  });
}

function renderSupplierCompare(inspections) {
  const container = document.getElementById('supplier-compare');
  if (!container) return;

  const supplierData = aggregateBySupplier(inspections);
  if (supplierData.length < 2) {
    container.innerHTML = '<div class="card" style="padding:16px; text-align:center; opacity:0.6; grid-column:1/-1;">Нужно минимум 2 поставщика для сравнения</div>';
    return;
  }

  const orders = getOrders();

  container.innerHTML = supplierData.slice(0, 6).map(s => {
    const failed = s.total - s.passed;
    const defects = getSupplierDefects(inspections, s.supplier);
    const contracts = getSupplierContracts(orders, s.supplier);
    const rateColor = s.rate >= 80 ? 'var(--color-pass)' : s.rate >= 50 ? 'var(--color-warning)' : 'var(--color-fail)';
    const topDefects = defects.slice(0, 3).map(d => `${escapeHtml(d.name)} (${d.count})`).join(', ') || 'Нет';

    return `
      <div class="supplier-compare-card">
        <div class="supplier-compare-card__header">${escapeHtml(s.supplier)}</div>
        <div class="supplier-compare-card__stat">
          <span class="supplier-compare-card__stat-label">Проверок</span>
          <span class="supplier-compare-card__stat-value">${s.total}</span>
        </div>
        <div class="supplier-compare-card__stat">
          <span class="supplier-compare-card__stat-label">% годности</span>
          <span class="supplier-compare-card__stat-value" style="color:${rateColor};">${s.rate}%</span>
        </div>
        <div class="supplier-compare-card__stat">
          <span class="supplier-compare-card__stat-label">Годен / Брак</span>
          <span class="supplier-compare-card__stat-value"><span style="color:var(--color-pass);">${s.passed}</span> / <span style="color:var(--color-fail);">${failed}</span></span>
        </div>
        <div class="supplier-compare-card__stat">
          <span class="supplier-compare-card__stat-label">Контрактов</span>
          <span class="supplier-compare-card__stat-value">${contracts}</span>
        </div>
        <div class="supplier-compare-card__stat">
          <span class="supplier-compare-card__stat-label">Топ дефекты</span>
          <span class="supplier-compare-card__stat-value" style="font-size:0.8rem;">${topDefects}</span>
        </div>
        <div style="margin-top:8px;">
          <div style="height:6px; background:var(--color-border); border-radius:3px; overflow:hidden;">
            <div style="width:${s.rate}%; height:100%; background:${rateColor};"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function refreshAnalytics() {
  const inspections = getFilteredInspections();
  renderSummaryCards(inspections);
  renderCharts(inspections);
  renderSupplierCompare(inspections);
  renderSupplierSection(inspections);
}

export function init() {
  // Initial render
  refreshAnalytics();

  // Filter apply
  document.getElementById('btn-apply-filters')?.addEventListener('click', refreshAnalytics);

  // Export analytics to CSV
  document.getElementById('btn-export-analytics')?.addEventListener('click', () => {
    const inspections = getFilteredInspections();
    const supplierData = aggregateBySupplier(inspections);
    const productData = aggregateByProductType(inspections);
    const weekData = aggregateByWeek(inspections);

    // Summary sheet
    let csv = '\uFEFF';
    csv += '"АНАЛИТИКА ОТК"\n\n';
    csv += '"По поставщикам"\n';
    csv += '"Поставщик";"Проверок";"Годен";"% годности"\n';
    supplierData.forEach(s => {
      csv += `"${s.supplier}";"${s.total}";"${s.passed}";"${s.rate}%"\n`;
    });
    csv += '\n"По типу изделия"\n';
    csv += '"Тип";"Всего";"Годен";"Брак";"% брака"\n';
    productData.forEach(p => {
      csv += `"${p.name}";"${p.total}";"${p.passed}";"${p.failed}";"${p.failRate}%"\n`;
    });
    csv += '\n"По неделям"\n';
    csv += '"Неделя";"Всего";"Годен";"Брак"\n';
    weekData.forEach(w => {
      csv += `"${w.week}";"${w.total}";"${w.passed}";"${w.failed}"\n`;
    });

    downloadFile(csv, `analytics_${new Date().toISOString().slice(0,10)}.csv`, 'text/csv;charset=utf-8');
  });

  // Resize handler for charts
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(refreshAnalytics, 300);
  });
}
