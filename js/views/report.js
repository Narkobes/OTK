// ===========================================
// report.js — Печатная форма акта проверки
// ===========================================

import { getInspectionById } from '../store.js';
import { escapeHtml, formatDate, formatDateTime } from '../utils.js';
import { navigate } from '../router.js';
import { drawQR } from '../utils/qr.js';

function generateProtocolNumber(inspection) {
  const d = new Date(inspection.completedAt || inspection.startedAt);
  const year = d.getFullYear();
  // Use last 5 chars of id as number
  const num = inspection.id.replace(/\D/g, '').slice(-5).padStart(5, '0');
  return `ОТК-${year}-${num}`;
}

export function render(params) {
  const inspection = getInspectionById(params.id);
  if (!inspection) {
    navigate('/history');
    return '';
  }

  const pi = inspection.productInfo || {};
  const isPass = inspection.overallResult === 'pass';
  const protocolNum = generateProtocolNumber(inspection);

  const sections = inspection.sections.map(sec => {
    const rows = sec.measurements.map(m => {
      let nominalDisplay = '—';
      if (m.inputType === 'number') nominalDisplay = m.nominal != null ? m.nominal : '—';
      else if (m.inputType === 'boolean') nominalDisplay = m.nominal === true ? 'Да' : m.nominal === false ? 'Нет' : '—';

      let actualDisplay = m.actualValue != null ? m.actualValue : '—';
      if (m.inputType === 'boolean') actualDisplay = m.actualValue === true || m.actualValue === 'true' ? 'Да' : 'Нет';

      let tolDisplay = '—';
      if (m.inputType === 'number' && (m.tolerancePlus != null || m.toleranceMinus != null))
        tolDisplay = `+${m.tolerancePlus || 0} / -${m.toleranceMinus || 0}`;

      const devDisplay = m.deviation != null ? (m.deviation >= 0 ? `+${m.deviation}` : m.deviation) : '—';
      const resultText = m.result === 'pass' ? 'Годен' : m.result === 'fail' ? 'Брак' : '—';

      return `<tr>
        <td>${escapeHtml(m.name)}</td>
        <td>${escapeHtml(m.unit || '')}</td>
        <td>${nominalDisplay}</td>
        <td>${tolDisplay}</td>
        <td><strong>${actualDisplay}</strong></td>
        <td>${devDisplay}</td>
        <td>${resultText}</td>
      </tr>`;
    }).join('');

    // Collect photos from measurements in this section
    const sectionPhotos = sec.measurements
      .flatMap(m => (m.photos || []).map(ph => ({ ...ph, paramName: m.name })));

    const photoHtml = sectionPhotos.length > 0 ? `
      <div class="report-photos">
        ${sectionPhotos.map(ph => `
          <div class="report-photo">
            <img src="${ph.dataUrl}" alt="Фото" style="max-width:100px; max-height:75px; border:1px solid #ccc;">
            <div style="font-size:8pt; color:#666;">${escapeHtml(ph.paramName)}</div>
            ${ph.caption ? `<div style="font-size:7pt; color:#444; font-style:italic;">${escapeHtml(ph.caption)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    ` : '';

    return `
      <h3 style="margin-top:16px;">${escapeHtml(sec.title)} — ${sec.sectionResult === 'pass' ? 'Годен' : 'Брак'}</h3>
      <table class="table" style="margin-bottom:8px;">
        <thead><tr><th>Параметр</th><th>Ед.</th><th>Номинал</th><th>Допуск</th><th>Факт</th><th>Откл.</th><th>Результат</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${photoHtml}
    `;
  }).join('');

  return `
    <div class="no-print" style="margin-bottom:16px; display:flex; gap:8px; flex-wrap:wrap;">
      <button class="btn btn--primary" onclick="window.print()">&#128424; Печать</button>
      <button class="btn btn--success" id="btn-export-pdf">&#128196; Скачать PDF</button>
      <a href="#/results/${inspection.id}" class="btn btn--outline">Назад</a>
    </div>

    <div class="report-page">
    <div class="report-header">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <div style="font-size:10pt; color:#666;">ПРЕДПРИЯТИЕ</div>
          <div style="font-size:9pt; color:#999;">Отдел технического контроля</div>
        </div>
        <div style="text-align:right;">
          <canvas id="qr-canvas" width="160" height="160" style="width:80px; height:80px;"></canvas>
          <div style="font-size:7pt; color:#999;">${escapeHtml(inspection.id)}</div>
        </div>
      </div>
      <div class="report-title" style="margin-top:8px;">АКТ ПРОВЕРКИ № ${escapeHtml(protocolNum)}</div>
      <div class="report-subtitle">от ${formatDate(inspection.completedAt || inspection.startedAt)}</div>
    </div>

    <table style="width:100%; margin-bottom:16px; font-size:0.9rem;">
      <tr><td><strong>Инспектор:</strong> ${escapeHtml(inspection.inspectorName)}</td><td><strong>Шаблон:</strong> ${escapeHtml(inspection.templateName)}</td></tr>
      <tr><td><strong>Тип изделия:</strong> ${escapeHtml(pi.productType || '—')}</td><td><strong>Серийный №:</strong> ${escapeHtml(pi.serialNumber || '—')}</td></tr>
      <tr><td><strong>Контракт:</strong> ${escapeHtml(pi.contractNumber || '—')}</td><td><strong>Поставщик:</strong> ${escapeHtml(pi.supplier || '—')}</td></tr>
      <tr><td><strong>Партия:</strong> ${escapeHtml(pi.batchNumber || '—')}</td><td><strong>Производитель:</strong> ${escapeHtml(pi.manufacturer || '—')}</td></tr>
    </table>

    <div style="text-align:center; margin:20px 0; font-size:1.5rem; font-weight:700; border:2px solid ${isPass ? '#4CAF50' : '#F44336'}; padding:8px;">
      ЗАКЛЮЧЕНИЕ: ${isPass ? 'ГОДЕН' : 'БРАК'}
    </div>

    ${sections}

    ${inspection.notes ? `<p style="margin-top:16px;"><strong>Примечания:</strong> ${escapeHtml(inspection.notes)}</p>` : ''}

    <div class="report-signatures">
      <div class="report-signature">Инспектор ОТК: _________________ / ${escapeHtml(inspection.inspectorName)} /</div>
      <div class="report-signature">Ведущий инженер: _________________ / _________________ /</div>
    </div>
    </div>
  `;
}

export function init(params) {
  // Draw real QR code with inspection result link
  const inspection = getInspectionById(params.id);
  if (!inspection) return;

  const canvas = document.getElementById('qr-canvas');
  if (!canvas) return;

  try {
    const qrText = `#/results/${inspection.id}`;
    drawQR(canvas, qrText, 160);
  } catch (e) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 80, 80);
    ctx.fillStyle = '#000';
    ctx.font = '8px monospace';
    ctx.fillText('QR', 30, 44);
  }

  // PDF export via print-to-PDF in new window
  document.getElementById('btn-export-pdf')?.addEventListener('click', () => {
    const reportEl = document.querySelector('.report-page');
    if (!reportEl) return;
    const protocolNum = generateProtocolNumber(inspection);
    const win = window.open('', '_blank');
    if (!win) return;
    // Gather all stylesheets
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map(l => `<link rel="stylesheet" href="${l.href}">`)
      .join('\n');
    win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Акт ${escapeHtml(protocolNum)}</title>
      ${styles}
      <style>
        body { margin: 0; padding: 20px; background: #fff; }
        .report-page { box-shadow: none; border: none; }
        @media print { body { padding: 0; } }
      </style>
    </head><body>${reportEl.outerHTML}</body></html>`);
    win.document.close();
    // Re-draw QR in the new window
    setTimeout(() => {
      const qrCanvas = win.document.getElementById('qr-canvas');
      if (qrCanvas) {
        try { drawQR(qrCanvas, `#/results/${inspection.id}`, 160); } catch {}
      }
      win.print();
    }, 300);
  });
}
