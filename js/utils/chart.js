// ===========================================
// chart.js — Canvas 2D графики
// ===========================================

const COLORS = {
  primary: '#0D9488',
  pass: '#10B981',
  warning: '#F59E0B',
  info: '#3B82F6',
  fail: '#EF4444',
  axis: '#A8A29E',
  grid: '#E7E5E4',
  text: '#78716C',
  textLight: '#A8A29E'
};

const PALETTE = ['#EF4444', '#10B981', '#F59E0B', '#3B82F6', '#A855F7', '#F97316', '#0D9488', '#84CC16'];

function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}

function getColors() {
  const dark = isDark();
  return {
    axis: dark ? '#555' : '#bbb',
    grid: dark ? '#333' : '#e0e0e0',
    text: dark ? '#999' : '#666',
    bg: 'transparent'
  };
}

function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.font = '11px "Inter", system-ui, sans-serif';
  return { ctx, w: rect.width, h: rect.height };
}

function truncLabel(str, maxLen = 12) {
  if (!str) return '';
  return str.length > maxLen ? str.slice(0, maxLen - 1) + '…' : str;
}

// ==================== LINE CHART ====================

export function drawLineChart(canvas, { labels, datasets, title, yLabel }) {
  const { ctx, w, h } = setupCanvas(canvas);
  const c = getColors();
  const pad = { top: 40, right: 20, bottom: 50, left: 55 };
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;

  // Title
  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 20);
  }

  // Y label
  if (yLabel) {
    ctx.save();
    ctx.fillStyle = c.text;
    ctx.font = '10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.translate(12, pad.top + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }

  // Compute Y range
  let allValues = [];
  datasets.forEach(ds => { allValues = allValues.concat(ds.data); });
  const yMin = 0;
  const yMax = Math.max(Math.ceil(Math.max(...allValues, 1) * 1.15), 1);
  const ySteps = 5;
  const yStep = yMax / ySteps;

  // Grid & Y axis
  ctx.font = '10px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= ySteps; i++) {
    const val = yMin + i * yStep;
    const y = pad.top + chartH - (i / ySteps) * chartH;
    ctx.strokeStyle = c.grid;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + chartW, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = c.text;
    ctx.fillText(Math.round(val).toString(), pad.left - 6, y + 3);
  }

  // Axes
  ctx.strokeStyle = c.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + chartH);
  ctx.lineTo(pad.left + chartW, pad.top + chartH);
  ctx.stroke();

  // X labels
  ctx.textAlign = 'center';
  ctx.fillStyle = c.text;
  ctx.font = '10px "Inter", system-ui, sans-serif';
  const xCount = labels.length;
  labels.forEach((label, i) => {
    const x = xCount > 1
      ? pad.left + (i / (xCount - 1)) * chartW
      : pad.left + chartW / 2;
    ctx.fillText(truncLabel(label, 8), x, pad.top + chartH + 18);
  });

  // Draw lines
  datasets.forEach((ds, di) => {
    const color = ds.color || PALETTE[di % PALETTE.length];
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ds.data.forEach((val, i) => {
      const x = xCount > 1
        ? pad.left + (i / (xCount - 1)) * chartW
        : pad.left + chartW / 2;
      const y = pad.top + chartH - ((val - yMin) / (yMax - yMin)) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Dots
    ds.data.forEach((val, i) => {
      const x = xCount > 1
        ? pad.left + (i / (xCount - 1)) * chartW
        : pad.left + chartW / 2;
      const y = pad.top + chartH - ((val - yMin) / (yMax - yMin)) * chartH;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  // Legend
  if (datasets.length > 1) {
    ctx.font = '10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'left';
    let lx = pad.left + 10;
    datasets.forEach((ds, di) => {
      const color = ds.color || PALETTE[di % PALETTE.length];
      ctx.fillStyle = color;
      ctx.fillRect(lx, pad.top + chartH + 30, 12, 3);
      ctx.fillStyle = c.text;
      ctx.fillText(ds.label || '', lx + 16, pad.top + chartH + 35);
      lx += ctx.measureText(ds.label || '').width + 34;
    });
  }
}

// ==================== BAR CHART ====================

export function drawBarChart(canvas, { labels, values, colors, title, yLabel, horizontal }) {
  const { ctx, w, h } = setupCanvas(canvas);
  const c = getColors();

  if (horizontal) {
    return drawHorizontalBar(ctx, w, h, { labels, values, colors, title, c });
  }

  const pad = { top: 40, right: 20, bottom: 55, left: 55 };
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;

  // Title
  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 20);
  }

  // Y range
  const yMax = Math.max(Math.ceil(Math.max(...values, 1) * 1.15), 1);
  const ySteps = 5;

  // Grid
  ctx.font = '10px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= ySteps; i++) {
    const val = (i / ySteps) * yMax;
    const y = pad.top + chartH - (i / ySteps) * chartH;
    ctx.strokeStyle = c.grid;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + chartW, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = c.text;
    ctx.fillText(Math.round(val).toString(), pad.left - 6, y + 3);
  }

  // Axes
  ctx.strokeStyle = c.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + chartH);
  ctx.lineTo(pad.left + chartW, pad.top + chartH);
  ctx.stroke();

  // Bars
  const barCount = values.length;
  const gap = Math.max(chartW * 0.1 / barCount, 4);
  const barW = (chartW - gap * (barCount + 1)) / barCount;
  const maxBarW = 60;
  const actualBarW = Math.min(barW, maxBarW);
  const totalBarsW = actualBarW * barCount + gap * (barCount - 1);
  const offsetX = pad.left + (chartW - totalBarsW) / 2;

  values.forEach((val, i) => {
    const barH = (val / yMax) * chartH;
    const x = offsetX + i * (actualBarW + gap);
    const y = pad.top + chartH - barH;

    ctx.fillStyle = (colors && colors[i]) || PALETTE[i % PALETTE.length];
    ctx.fillRect(x, y, actualBarW, barH);

    // Value on top
    ctx.fillStyle = c.text;
    ctx.font = '10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (val > 0) {
      ctx.fillText(val.toString(), x + actualBarW / 2, y - 4);
    }

    // Label
    ctx.save();
    ctx.translate(x + actualBarW / 2, pad.top + chartH + 8);
    ctx.rotate(-Math.PI / 6);
    ctx.textAlign = 'right';
    ctx.fillStyle = c.text;
    ctx.fillText(truncLabel(labels[i], 14), 0, 0);
    ctx.restore();
  });

  // Y label
  if (yLabel) {
    ctx.save();
    ctx.fillStyle = c.text;
    ctx.font = '10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.translate(12, pad.top + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

function drawHorizontalBar(ctx, w, h, { labels, values, colors, title, c }) {
  const pad = { top: 35, right: 50, bottom: 20, left: 120 };
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;

  // Title
  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 18);
  }

  const xMax = Math.max(Math.ceil(Math.max(...values, 1) * 1.15), 1);
  const barCount = values.length;
  const gap = 6;
  const barH = Math.min((chartH - gap * (barCount + 1)) / barCount, 28);
  const totalH = barH * barCount + gap * (barCount - 1);
  const offsetY = pad.top + (chartH - totalH) / 2;

  values.forEach((val, i) => {
    const barW = (val / xMax) * chartW;
    const y = offsetY + i * (barH + gap);
    const x = pad.left;

    ctx.fillStyle = (colors && colors[i]) || PALETTE[i % PALETTE.length];
    ctx.fillRect(x, y, barW, barH);

    // Label (left)
    ctx.fillStyle = c.text;
    ctx.font = '10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(truncLabel(labels[i], 16), pad.left - 6, y + barH / 2 + 4);

    // Value (right)
    ctx.textAlign = 'left';
    ctx.fillText(val.toString(), x + barW + 6, y + barH / 2 + 4);
  });
}

// ==================== PIE CHART ====================

export function drawPieChart(canvas, { labels, values, colors, title }) {
  const { ctx, w, h } = setupCanvas(canvas);
  const c = getColors();

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 18);
  }

  const total = values.reduce((s, v) => s + v, 0);
  if (total === 0) {
    ctx.fillStyle = c.text;
    ctx.font = '12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Нет данных', w / 2, h / 2);
    return;
  }

  const cx = w / 2;
  const cy = (h + 20) / 2;
  const r = Math.min(w, h - 30) * 0.32;

  let startAngle = -Math.PI / 2;
  values.forEach((val, i) => {
    if (val === 0) return;
    const slice = (val / total) * Math.PI * 2;
    const color = (colors && colors[i]) || PALETTE[i % PALETTE.length];

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fill();

    // Label
    if (slice > 0.15) {
      const midAngle = startAngle + slice / 2;
      const lx = cx + Math.cos(midAngle) * (r * 0.65);
      const ly = cy + Math.sin(midAngle) * (r * 0.65);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round((val / total) * 100) + '%', lx, ly + 4);
    }

    startAngle += slice;
  });

  // Legend
  ctx.font = '10px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'left';
  const legendY = cy + r + 16;
  const totalLegendW = labels.reduce((s, l) => s + ctx.measureText(l).width + 24, 0);
  let lx = Math.max(10, (w - totalLegendW) / 2);
  labels.forEach((label, i) => {
    if (values[i] === 0) return;
    const color = (colors && colors[i]) || PALETTE[i % PALETTE.length];
    ctx.fillStyle = color;
    ctx.fillRect(lx, legendY - 5, 10, 10);
    ctx.fillStyle = c.text;
    ctx.fillText(`${label} (${values[i]})`, lx + 14, legendY + 4);
    lx += ctx.measureText(`${label} (${values[i]})`).width + 28;
  });
}
