// ===========================================
// utils.js — Утилиты и алгоритм сравнения
// ===========================================

export function generateId(prefix) {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).substring(2, 8);
  return `${prefix}_${ts}${rnd}`;
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${year} ${hours}:${mins}`;
}

export function escapeHtml(str) {
  if (str == null) return '';
  const s = String(str);
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return s.replace(/[&<>"']/g, c => map[c]);
}

export function debounce(fn, ms) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}

// ==========================================
// Алгоритм сравнения факт / номинал
// ==========================================

export function compareValue(actualValue, paramSpec) {
  const { inputType, nominal, tolerancePlus, toleranceMinus, acceptableValues } = paramSpec;

  if (inputType === 'text') {
    return { result: 'info', deviation: null };
  }

  if (inputType === 'boolean') {
    const expected = nominal;
    const actual = (actualValue === true || actualValue === 'true' || actualValue === 'да' || actualValue === 'Да');
    return { result: actual === expected ? 'pass' : 'fail', deviation: null };
  }

  if (inputType === 'select') {
    if (acceptableValues && acceptableValues.length > 0) {
      return { result: acceptableValues.includes(actualValue) ? 'pass' : 'fail', deviation: null };
    }
    return { result: 'info', deviation: null };
  }

  if (inputType === 'number') {
    const actual = parseFloat(actualValue);
    if (isNaN(actual)) return { result: 'fail', deviation: null };

    const nom = parseFloat(nominal);
    const tolPlus = parseFloat(tolerancePlus) || 0;
    const tolMinus = parseFloat(toleranceMinus) || 0;

    const deviation = Math.round((actual - nom) * 1000) / 1000;
    const pass = actual >= (nom - tolMinus) && actual <= (nom + tolPlus);

    return { result: pass ? 'pass' : 'fail', deviation };
  }

  return { result: 'info', deviation: null };
}

export function calculateSectionResult(measurements) {
  const evaluable = measurements.filter(m => m.result !== 'info');
  if (evaluable.length === 0) return 'pass';
  return evaluable.every(m => m.result === 'pass') ? 'pass' : 'fail';
}

export function calculateOverallResult(sections) {
  if (sections.length === 0) return 'pass';
  return sections.every(s => s.sectionResult === 'pass') ? 'pass' : 'fail';
}

export function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + ch;
    hash = hash & hash;
  }
  return 'h_' + Math.abs(hash).toString(36);
}

export function daysUntilDeadline(deadline) {
  if (!deadline) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dl = new Date(deadline);
  dl.setHours(0, 0, 0, 0);
  return Math.ceil((dl - today) / (1000 * 60 * 60 * 24));
}

export function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const CHECK_TYPES = [
  {
    id: 'geometry', name: 'Геометрия', icon: '📐', color: '#2196F3',
    defaultParams: [
      { name: 'DN (номинальный диаметр)', unit: 'мм', inputType: 'number' },
      { name: 'PN (номинальное давление)', unit: 'МПа', inputType: 'number' },
      { name: 'Строительная длина', unit: 'мм', inputType: 'number' },
      { name: 'Строительная высота', unit: 'мм', inputType: 'number' },
      { name: 'Диаметр фланца', unit: 'мм', inputType: 'number' },
      { name: 'Масса', unit: 'кг', inputType: 'number' }
    ]
  },
  {
    id: 'hydro', name: 'Гидроиспытания', icon: '💧', color: '#00BCD4',
    defaultParams: [
      { name: 'Давление испытания корпуса', unit: 'МПа', inputType: 'number' },
      { name: 'Давление испытания затвора', unit: 'МПа', inputType: 'number' },
      { name: 'Время выдержки', unit: 'сек', inputType: 'number' },
      { name: 'Течь через корпус', unit: '', inputType: 'boolean' },
      { name: 'Течь через затвор', unit: '', inputType: 'boolean' }
    ]
  },
  {
    id: 'visual', name: 'Визуальный контроль', icon: '👁', color: '#FF9800',
    defaultParams: [
      { name: 'Качество покрытия', unit: '', inputType: 'select', options: ['Отлично', 'Хорошо', 'Удовлетворительно', 'Неудовлетворительно'] },
      { name: 'Наличие маркировки', unit: '', inputType: 'boolean' },
      { name: 'Комплектность', unit: '', inputType: 'boolean' },
      { name: 'Состояние уплотнительных поверхностей', unit: '', inputType: 'select', options: ['Отлично', 'Хорошо', 'Удовлетворительно', 'Неудовлетворительно'] },
      { name: 'Дефекты поверхности', unit: '', inputType: 'text' }
    ]
  },
  {
    id: 'functional', name: 'Функциональные испытания', icon: '⚙', color: '#4CAF50',
    defaultParams: [
      { name: 'Крутящий момент', unit: 'Н·м', inputType: 'number' },
      { name: 'Полный ход', unit: 'мм', inputType: 'number' },
      { name: 'Время открытия', unit: 'сек', inputType: 'number' },
      { name: 'Время закрытия', unit: 'сек', inputType: 'number' },
      { name: 'Работа привода', unit: '', inputType: 'boolean' },
      { name: 'Концевые выключатели', unit: '', inputType: 'boolean' }
    ]
  },
  {
    id: 'ppi', name: 'Предпогрузочная инспекция (ППИ)', icon: '📦', color: '#9C27B0',
    defaultParams: [
      { name: 'Визуальный осмотр упаковки', unit: '', inputType: 'select', options: ['Без повреждений', 'Незначительные дефекты', 'Повреждена'] },
      { name: 'Целостность упаковки', unit: '', inputType: 'boolean' },
      { name: 'Соответствие маркировки', unit: '', inputType: 'boolean' },
      { name: 'Наличие документации', unit: '', inputType: 'boolean' },
      { name: 'Проверка количества', unit: 'шт', inputType: 'number' },
      { name: 'Масса брутто', unit: 'кг', inputType: 'number' },
      { name: 'Состояние консервации', unit: '', inputType: 'select', options: ['Отлично', 'Хорошо', 'Удовлетворительно', 'Неудовлетворительно'] },
      { name: 'Соответствие заказной спецификации', unit: '', inputType: 'boolean' }
    ]
  }
];

export function getCheckTypeName(id) {
  const ct = CHECK_TYPES.find(c => c.id === id);
  return ct ? ct.name : id;
}
