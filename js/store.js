// ===========================================
// store.js — Слой данных (in-memory cache + server)
// ===========================================

import { generateId } from './utils.js';
import { pushCollection, pushAll } from './sync.js';

const KEYS = {
  users: 'otk_users',
  session: 'otk_session',
  templates: 'otk_templates',
  inspections: 'otk_inspections',
  orders: 'otk_orders',
  folders: 'otk_folders',
  templateFilters: 'otk_template_filters',
  auditLog: 'otk_audit_log'
};

// ==================== In-Memory Cache ====================
// Данные загружаются с сервера при старте и кешируются в памяти.
// Все чтения — из _cache (синхронно). Все записи — в _cache + push на сервер.

const _cache = {};
let _initialized = false;

/** Загрузка всех данных с сервера в кеш. Вызывается один раз при старте. */
export async function initCache() {
  try {
    const resp = await fetch('/api/data.php');
    if (!resp.ok) throw new Error(`Server ${resp.status}`);
    const db = await resp.json();
    for (const key of Object.values(KEYS)) {
      if (key === KEYS.session) continue;
      _cache[key] = db[key] !== undefined ? db[key] : [];
    }
  } catch (e) {
    console.error('[store] Не удалось загрузить данные с сервера:', e.message);
    for (const key of Object.values(KEYS)) {
      if (key === KEYS.session) continue;
      if (!_cache[key]) _cache[key] = [];
    }
  }
  // Очистить старые данные из localStorage (миграция)
  for (const key of Object.values(KEYS)) {
    if (key === KEYS.session) continue;
    localStorage.removeItem(key);
  }
  _initialized = true;
}

/** Чтение данных для sync.js */
export function _getCacheData(key) {
  return _cache[key] || [];
}

/** Запись данных из sync.js (без триггера push) */
export function _setCacheData(key, data) {
  _cache[key] = data;
}

// ==================== Core I/O ====================

function load(key) {
  return _cache[key] || null;
}

function save(key, data) {
  _cache[key] = data;
  if (key !== KEYS.session) {
    pushCollection(key);
  }
}

// ==================== Users ====================

export function getUsers() {
  return (load(KEYS.users) || []).filter(u => !u._deleted);
}

export function getUserById(id) {
  return getUsers().find(u => u.id === id) || null;
}

export function saveUser(user) {
  const users = load(KEYS.users) || [];
  user._updatedAt = new Date().toISOString();
  if (user.id) {
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) {
      users[idx] = { ...users[idx], ...user };
      delete users[idx]._deleted;
    }
    else { users.push(user); }
  } else {
    user.id = generateId('usr');
    user.createdAt = new Date().toISOString();
    users.push(user);
  }
  save(KEYS.users, users);
  return user;
}

export function deleteUser(id) {
  const users = load(KEYS.users) || [];
  const idx = users.findIndex(u => u.id === id);
  if (idx >= 0) {
    users[idx]._deleted = true;
    users[idx]._updatedAt = new Date().toISOString();
  }
  save(KEYS.users, users);
}

// ==================== Session (sessionStorage) ====================

export function getSession() {
  try {
    const raw = sessionStorage.getItem(KEYS.session);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function setSession(session) {
  sessionStorage.setItem(KEYS.session, JSON.stringify(session));
}

export function clearSession() {
  sessionStorage.removeItem(KEYS.session);
}

// ==================== Templates ====================

export function getTemplates(filters) {
  let list = (load(KEYS.templates) || []).filter(t => !t._deleted);
  if (filters) {
    if (filters.folderId !== undefined) {
      list = list.filter(t => (t.folderId || null) === (filters.folderId || null));
    }
    if (filters.productType) {
      const s = filters.productType.toLowerCase();
      list = list.filter(t => (t.productType || '').toLowerCase().includes(s));
    }
    if (filters.active !== undefined) list = list.filter(t => t.active === filters.active);
    if (filters.articleId) {
      const s = filters.articleId.toLowerCase();
      list = list.filter(t => (t.articleId || '').toLowerCase().includes(s));
    }
    if (filters.supplier) {
      const s = filters.supplier.toLowerCase();
      list = list.filter(t => (t.supplier || '').toLowerCase().includes(s));
    }
    if (filters.search) {
      const s = filters.search.toLowerCase();
      list = list.filter(t =>
        t.name.toLowerCase().includes(s) ||
        (t.productType || '').toLowerCase().includes(s) ||
        (t.articleId || '').toLowerCase().includes(s) ||
        (t.supplier || '').toLowerCase().includes(s)
      );
    }
    if (filters.checkType) {
      list = list.filter(t => (t.sections || []).some(s => s.checkType === filters.checkType));
    }
    if (filters.department) {
      list = list.filter(t => (t.department || 'otk') === filters.department);
    }
    if (filters.paramFilters && filters.paramFilters.length > 0) {
      list = list.filter(t => {
        return filters.paramFilters.every(pf => {
          const allParams = (t.sections || []).flatMap(s => s.parameters || []);
          return allParams.some(p => {
            if (p.name.toLowerCase() !== pf.paramName.toLowerCase()) return false;
            const nominal = p.nominal;
            if (nominal == null) return false;
            switch (pf.operator) {
              case 'eq': return String(nominal) === String(pf.value);
              case 'gte': return parseFloat(nominal) >= parseFloat(pf.value);
              case 'lte': return parseFloat(nominal) <= parseFloat(pf.value);
              case 'contains': return String(nominal).toLowerCase().includes(String(pf.value).toLowerCase());
              default: return false;
            }
          });
        });
      });
    }
  }
  return list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export function getTemplateById(id) {
  return getTemplates().find(t => t.id === id) || null;
}

export function saveTemplate(template) {
  const templates = load(KEYS.templates) || [];
  template._updatedAt = new Date().toISOString();
  delete template._deleted;
  if (template.id) {
    const idx = templates.findIndex(t => t.id === template.id);
    if (idx >= 0) {
      const prev = JSON.parse(JSON.stringify(templates[idx]));
      const prevHistory = prev._history || [];
      delete prev._history;
      const historyEntry = { version: prev.version || 1, savedAt: prev._updatedAt, snapshot: prev };
      template._history = [...prevHistory, historyEntry].slice(-10);
      template.version = (templates[idx].version || 1) + 1;
      template.updatedAt = template._updatedAt;
      templates[idx] = template;
    } else {
      templates.push(template);
    }
  } else {
    template.id = generateId('tpl');
    template.version = 1;
    template.createdAt = template._updatedAt;
    template.updatedAt = template._updatedAt;
    template.active = true;
    templates.push(template);
  }
  save(KEYS.templates, templates);
  return template;
}

export function deleteTemplate(id) {
  const templates = load(KEYS.templates) || [];
  const idx = templates.findIndex(t => t.id === id);
  if (idx >= 0) {
    templates[idx]._deleted = true;
    templates[idx]._updatedAt = new Date().toISOString();
  }
  save(KEYS.templates, templates);
}

export function duplicateTemplate(id) {
  const orig = getTemplateById(id);
  if (!orig) return null;
  const copy = JSON.parse(JSON.stringify(orig));
  copy.id = generateId('tpl');
  copy.name = orig.name + ' (копия)';
  copy.version = 1;
  const now = new Date().toISOString();
  copy.createdAt = now;
  copy.updatedAt = now;
  copy._updatedAt = now;
  copy.sections.forEach(sec => {
    sec.id = generateId('sec');
    sec.parameters.forEach(p => { p.id = generateId('par'); });
  });
  const templates = load(KEYS.templates) || [];
  templates.push(copy);
  save(KEYS.templates, templates);
  return copy;
}

// ==================== Template Filter Presets ====================

export function getCustomFilterPresets() {
  return (load(KEYS.templateFilters) || []).filter(p => !p._deleted);
}

export function saveCustomFilterPreset(preset) {
  const presets = load(KEYS.templateFilters) || [];
  preset._updatedAt = new Date().toISOString();
  if (preset.id) {
    const idx = presets.findIndex(p => p.id === preset.id);
    if (idx >= 0) {
      presets[idx] = preset;
      delete presets[idx]._deleted;
    }
    else presets.push(preset);
  } else {
    preset.id = generateId('flt');
    presets.push(preset);
  }
  save(KEYS.templateFilters, presets);
  return preset;
}

export function deleteCustomFilterPreset(id) {
  const presets = load(KEYS.templateFilters) || [];
  const idx = presets.findIndex(p => p.id === id);
  if (idx >= 0) {
    presets[idx]._deleted = true;
    presets[idx]._updatedAt = new Date().toISOString();
  }
  save(KEYS.templateFilters, presets);
}

export function getTemplateParameterNames() {
  const templates = load(KEYS.templates) || [];
  const nameSet = new Set();
  templates.forEach(t => {
    (t.sections || []).forEach(s => {
      (s.parameters || []).forEach(p => {
        if (p.name) nameSet.add(p.name);
      });
    });
  });
  return Array.from(nameSet).sort();
}

// ==================== Folders ====================

export function getFolders(parentId, options) {
  let list = (load(KEYS.folders) || []).filter(f => !f._deleted);
  if (options?.department) {
    list = list.filter(f => (f.department || 'otk') === options.department);
  }
  if (parentId !== undefined) {
    list = list.filter(f => (f.parentId || null) === (parentId || null));
  }
  return list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export function getFolderById(id) {
  return (load(KEYS.folders) || []).find(f => f.id === id && !f._deleted) || null;
}

export function saveFolder(folder) {
  const folders = load(KEYS.folders) || [];
  folder._updatedAt = new Date().toISOString();
  delete folder._deleted;
  if (folder.id) {
    const idx = folders.findIndex(f => f.id === folder.id);
    if (idx >= 0) { folders[idx] = folder; }
    else { folders.push(folder); }
  } else {
    folder.id = generateId('fld');
    folder.createdAt = folder._updatedAt;
    folders.push(folder);
  }
  save(KEYS.folders, folders);
  return folder;
}

export function deleteFolder(id) {
  const folders = load(KEYS.folders) || [];
  const folder = folders.find(f => f.id === id);
  const parentId = folder?.parentId || null;
  const now = new Date().toISOString();
  folders.forEach(f => { if (f.parentId === id) { f.parentId = parentId; f._updatedAt = now; } });
  const templates = load(KEYS.templates) || [];
  templates.forEach(t => { if (t.folderId === id) { t.folderId = parentId; t._updatedAt = now; } });
  save(KEYS.templates, templates);
  const folderIdx = folders.findIndex(f => f.id === id);
  if (folderIdx >= 0) {
    folders[folderIdx]._deleted = true;
    folders[folderIdx]._updatedAt = now;
  }
  save(KEYS.folders, folders);
}

export function getFolderPath(id) {
  const path = [];
  let current = id;
  while (current) {
    const folder = getFolderById(current);
    if (!folder) break;
    path.unshift(folder);
    current = folder.parentId;
  }
  return path;
}

// ==================== Inspections ====================

export function getInspections(filters) {
  let list = (load(KEYS.inspections) || []).filter(i => !i._deleted);
  // By default exclude superseded inspections (replaced by reinspection)
  if (!filters || !filters.includeSuperseded) {
    list = list.filter(i => !i.superseded);
  }
  if (filters) {
    if (filters.status) list = list.filter(i => i.status === filters.status);
    if (filters.productType) {
      const s = filters.productType.toLowerCase();
      list = list.filter(i => i.productInfo && (i.productInfo.productType || '').toLowerCase().includes(s));
    }
    if (filters.result && filters.result !== 'all') list = list.filter(i => i.overallResult === filters.result);
    if (filters.inspectorId) list = list.filter(i => i.inspectorId === filters.inspectorId);
    if (filters.templateName) {
      const s = filters.templateName.toLowerCase();
      list = list.filter(i => (i.templateName || '').toLowerCase().includes(s));
    }
    if (filters.serialNumber) {
      const s = filters.serialNumber.toLowerCase();
      list = list.filter(i => i.productInfo && (i.productInfo.serialNumber || '').toLowerCase().includes(s));
    }
    if (filters.dateFrom) list = list.filter(i => i.completedAt >= filters.dateFrom || i.startedAt >= filters.dateFrom);
    if (filters.dateTo) list = list.filter(i => (i.completedAt || i.startedAt) <= filters.dateTo);
    if (filters.department) {
      list = list.filter(i => (i.department || 'otk') === filters.department);
    }
  }
  return list.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
}

export function getInspectionById(id) {
  return (load(KEYS.inspections) || []).find(i => i.id === id && !i._deleted) || null;
}

export function saveInspection(inspection) {
  const inspections = load(KEYS.inspections) || [];
  inspection._updatedAt = new Date().toISOString();
  delete inspection._deleted;
  if (inspection.id) {
    const idx = inspections.findIndex(i => i.id === inspection.id);
    if (idx >= 0) { inspections[idx] = inspection; }
    else { inspections.push(inspection); }
  } else {
    inspection.id = generateId('insp');
    inspections.push(inspection);
  }
  save(KEYS.inspections, inspections);
  return inspection;
}

export function deleteInspection(id) {
  const inspections = load(KEYS.inspections) || [];
  const idx = inspections.findIndex(i => i.id === id);
  if (idx >= 0) {
    inspections[idx]._deleted = true;
    inspections[idx]._updatedAt = new Date().toISOString();
  }
  save(KEYS.inspections, inspections);
}

// ==================== Orders ====================

/** Backward-compat helper: returns array of assigned inspector IDs */
export function getOrderInspectorIds(order) {
  const ids = new Set();
  if (order.assignedInspectorIds) {
    order.assignedInspectorIds.forEach(id => ids.add(id));
  }
  if (order.assignedInspectorId) {
    ids.add(order.assignedInspectorId);
  }
  if (order.sectionAssignments) {
    Object.values(order.sectionAssignments).forEach(arr => {
      (arr || []).forEach(id => ids.add(id));
    });
  }
  return [...ids];
}

/** Returns array of checkTypes assigned to inspector, or null = all sections */
export function getInspectorSections(order, inspectorId) {
  if (!order.sectionAssignments || Object.keys(order.sectionAssignments).length === 0) {
    return null;
  }
  const sections = [];
  for (const [checkType, ids] of Object.entries(order.sectionAssignments)) {
    if (ids.includes(inspectorId)) {
      sections.push(checkType);
    }
  }
  return sections.length > 0 ? sections : null;
}

export function getOrders(filters) {
  let list = (load(KEYS.orders) || []).filter(o => !o._deleted);
  if (filters) {
    if (filters.status) list = list.filter(o => o.status === filters.status);
    if (filters.supplier) {
      const s = filters.supplier.toLowerCase();
      list = list.filter(o => (o.supplier || '').toLowerCase().includes(s));
    }
    if (filters.contractNumber) {
      const s = filters.contractNumber.toLowerCase();
      list = list.filter(o => (o.contractNumber || '').toLowerCase().includes(s));
    }
    if (filters.statusIn) list = list.filter(o => filters.statusIn.includes(o.status));
    if (filters.priority) list = list.filter(o => o.priority === filters.priority);
    if (filters.dateFrom) list = list.filter(o => o.createdAt >= filters.dateFrom);
    if (filters.dateTo) list = list.filter(o => o.createdAt <= filters.dateTo);
    if (filters.assignedInspectorId) list = list.filter(o => getOrderInspectorIds(o).includes(filters.assignedInspectorId));
    if (filters.department) {
      list = list.filter(o => (o.department || 'otk') === filters.department);
    }
  }
  const pw = { urgent: 0, high: 1, normal: 2 };
  return list.sort((a, b) => {
    const pa = pw[a.priority] ?? 2;
    const pb = pw[b.priority] ?? 2;
    if (pa !== pb) return pa - pb;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export function getOrderById(id) {
  return (load(KEYS.orders) || []).find(o => o.id === id && !o._deleted) || null;
}

export function saveOrder(order) {
  const orders = load(KEYS.orders) || [];
  order._updatedAt = new Date().toISOString();
  delete order._deleted;
  if (order.id) {
    const idx = orders.findIndex(o => o.id === order.id);
    if (idx >= 0) { orders[idx] = order; }
    else { orders.push(order); }
  } else {
    order.id = generateId('ord');
    order.createdAt = order._updatedAt;
    orders.push(order);
  }
  save(KEYS.orders, orders);
  return order;
}

export function deleteOrder(id) {
  const orders = load(KEYS.orders) || [];
  const idx = orders.findIndex(o => o.id === id);
  if (idx >= 0) {
    orders[idx]._deleted = true;
    orders[idx]._updatedAt = new Date().toISOString();
  }
  save(KEYS.orders, orders);
}

// ==================== Audit Log ====================

export function getAuditLog(filters) {
  let list = (load(KEYS.auditLog) || []).filter(e => !e._deleted);
  if (filters) {
    if (filters.action) list = list.filter(e => e.action === filters.action);
    if (filters.userId) list = list.filter(e => e.userId === filters.userId);
    if (filters.entityType) list = list.filter(e => e.entityType === filters.entityType);
    if (filters.dateFrom) list = list.filter(e => e.timestamp >= filters.dateFrom);
    if (filters.dateTo) list = list.filter(e => e.timestamp <= filters.dateTo);
  }
  return list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}

export function addAuditEntry(entry) {
  const log = load(KEYS.auditLog) || [];
  entry.id = generateId('aud');
  entry.timestamp = new Date().toISOString();
  entry._updatedAt = entry.timestamp;
  log.push(entry);
  const trimmed = log.length > 500 ? log.slice(-500) : log;
  save(KEYS.auditLog, trimmed);
  return entry;
}

// ==================== Stats ====================

export function getStats(department) {
  const deptFilter = department ? { department } : {};
  const inspections = getInspections(deptFilter);
  const templates = getTemplates(department ? { department } : undefined);
  const orders = getOrders(department ? { department } : undefined);
  const today = new Date().toISOString().slice(0, 10);
  const completed = inspections.filter(i => i.status === 'completed');
  const todayInsp = completed.filter(i => (i.completedAt || '').startsWith(today));
  const passed = completed.filter(i => i.overallResult === 'pass');
  const pendingOrders = orders.filter(o => o.status === 'pending' || o.status === 'in_progress');

  return {
    totalTemplates: templates.length,
    totalInspections: completed.length,
    passRate: completed.length > 0 ? Math.round((passed.length / completed.length) * 100) : 0,
    todayCount: todayInsp.length,
    todayPassed: todayInsp.filter(i => i.overallResult === 'pass').length,
    todayFailed: todayInsp.filter(i => i.overallResult === 'fail').length,
    totalOrders: orders.length,
    pendingOrders: pendingOrders.length,
    completedOrders: orders.filter(o => o.status === 'completed').length,
    urgentOrders: pendingOrders.filter(o => o.priority === 'urgent').length
  };
}

export function getStorageStats() {
  const users = (load(KEYS.users) || []).filter(u => !u._deleted);
  const templates = (load(KEYS.templates) || []).filter(t => !t._deleted);
  const inspections = (load(KEYS.inspections) || []).filter(i => !i._deleted);
  const orders = (load(KEYS.orders) || []).filter(o => !o._deleted);
  const folders = (load(KEYS.folders) || []).filter(f => !f._deleted);
  const templateFilters = (load(KEYS.templateFilters) || []).filter(f => !f._deleted);
  let totalBytes = 0;
  Object.values(KEYS).forEach(key => {
    if (key === KEYS.session) return;
    const data = _cache[key];
    if (data) totalBytes += JSON.stringify(data).length * 2;
  });
  return { users: users.length, templates: templates.length, inspections: inspections.length, orders: orders.length, folders: folders.length, templateFilters: templateFilters.length, totalBytes };
}

// ==================== Export / Import ====================

export function exportAll() {
  return JSON.stringify({
    users: load(KEYS.users),
    templates: load(KEYS.templates),
    inspections: load(KEYS.inspections),
    orders: load(KEYS.orders),
    folders: load(KEYS.folders),
    templateFilters: load(KEYS.templateFilters),
    auditLog: load(KEYS.auditLog),
    exportedAt: new Date().toISOString()
  }, null, 2);
}

export async function importAll(jsonString) {
  try {
    const data = JSON.parse(jsonString);
    const now = new Date().toISOString();
    // Update _updatedAt on all records so they win the server merge
    const touchRecords = (arr) => (arr || []).map(r => ({ ...r, _updatedAt: now }));
    if (data.users) save(KEYS.users, touchRecords(data.users));
    if (data.templates) save(KEYS.templates, touchRecords(data.templates));
    if (data.inspections) save(KEYS.inspections, touchRecords(data.inspections));
    if (data.orders) save(KEYS.orders, touchRecords(data.orders));
    if (data.folders) save(KEYS.folders, touchRecords(data.folders));
    if (data.templateFilters) save(KEYS.templateFilters, touchRecords(data.templateFilters));
    if (data.auditLog) save(KEYS.auditLog, touchRecords(data.auditLog));
    // Push all data to server immediately and wait for completion
    await pushAll();
    return true;
  } catch { return false; }
}

export function isSeeded() {
  const users = load(KEYS.users);
  return users && users.length > 0;
}
