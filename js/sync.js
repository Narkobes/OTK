// ===========================================
// sync.js — Синхронизация данных с сервером
// ===========================================
// In-memory cache (store.js) — основной кеш для чтения.
// При каждом save() данные уходят на сервер (debounced).
// Polling проверяет версию и подтягивает изменения в кеш.

import { showToast } from './components/toast.js';
import { _getCacheData, _setCacheData } from './store.js';

const API_BASE = '/api/data.php';

let _failCount = 0;
const FAIL_TOAST_THRESHOLD = 3;

const SYNC_KEYS = [
  'otk_users',
  'otk_templates',
  'otk_inspections',
  'otk_orders',
  'otk_folders',
  'otk_template_filters',
  'otk_audit_log'
];

const SYNC_KEY_LABELS = {
  otk_orders: 'партии',
  otk_inspections: 'проверки',
  otk_templates: 'шаблоны',
  otk_users: 'пользователи',
  otk_audit_log: 'журнал действий'
};

let _knownVersion = 0;
let _pollTimer = null;
let _pendingKeys = new Set();
let _pushTimer = null;
let _pulling = false;
let _pushing = false;

// ==================== Per-record merge ====================

const TOMBSTONE_TTL = 30 * 24 * 60 * 60 * 1000;

function mergeRecords(localRecords, serverRecords) {
  const localIdx = new Map();
  for (const r of localRecords) {
    if (r.id) localIdx.set(r.id, r);
  }
  const serverIdx = new Map();
  for (const r of serverRecords) {
    if (r.id) serverIdx.set(r.id, r);
  }
  const allIds = new Set([...localIdx.keys(), ...serverIdx.keys()]);
  const merged = [];

  for (const id of allIds) {
    const local = localIdx.get(id);
    const server = serverIdx.get(id);
    if (local && server) {
      const lt = local._updatedAt || '1970';
      const st = server._updatedAt || '1970';
      merged.push(st >= lt ? server : local);
    } else if (local) {
      merged.push(local);
    } else {
      merged.push(server);
    }
  }
  const now = Date.now();
  return merged.filter(r => {
    if (!r._deleted) return true;
    const deletedAt = new Date(r._updatedAt || 0).getTime();
    return (now - deletedAt) < TOMBSTONE_TTL;
  });
}

// ==================== Pull (server → cache) ====================

export async function pullFromServer() {
  if (_pushing) return false;
  try {
    _pulling = true;
    const resp = await fetch(API_BASE);
    if (!resp.ok) {
      _failCount++;
      if (_failCount === FAIL_TOAST_THRESHOLD) {
        let msg = `Сервер синхронизации недоступен (${resp.status})`;
        try {
          const err = await resp.json();
          if (err.error) msg = `Ошибка сервера: ${err.error}`;
        } catch {}
        showToast(msg, 'warning', 8000);
        console.error('[sync] pull HTTP', resp.status, resp.statusText);
      }
      return false;
    }
    _failCount = 0;
    const text = await resp.text();
    let db;
    try {
      db = JSON.parse(text);
    } catch {
      console.error('[sync] Invalid JSON from server:', text.substring(0, 200));
      if (_failCount++ === 0) showToast('Сервер вернул невалидный ответ — проверьте PHP', 'error', 8000);
      return false;
    }
    _knownVersion = db._version || 0;

    const hasData = SYNC_KEYS.some(k => db[k] && db[k].length > 0);
    if (!hasData) return false;

    let changed = false;
    const changedKeys = [];
    for (const key of SYNC_KEYS) {
      if (db[key] !== undefined) {
        const serverRecords = db[key];
        const localRecords = _getCacheData(key);

        const merged = mergeRecords(localRecords, serverRecords);
        const mergedJson = JSON.stringify(merged);
        const localJson = JSON.stringify(localRecords);

        if (mergedJson !== localJson) {
          _setCacheData(key, merged);
          changed = true;
          changedKeys.push(key);
        }
      }
    }

    if (changed) {
      const labels = changedKeys
        .map(k => SYNC_KEY_LABELS[k])
        .filter(Boolean);
      window.dispatchEvent(new CustomEvent('otk-sync', {
        detail: { source: 'pull', changedKeys, labels }
      }));
    }

    return changed;
  } catch (e) {
    _failCount++;
    console.warn('[sync] pull failed:', e.message);
    if (_failCount === FAIL_TOAST_THRESHOLD) {
      showToast('Ошибка синхронизации с сервером', 'warning', 5000);
    }
    return false;
  } finally {
    _pulling = false;
    if (_pendingKeys.size > 0 && !_pushTimer) {
      _pushTimer = setTimeout(flushPush, 500);
    }
  }
}

// ==================== Push (cache → server) ====================

export function pushCollection(key) {
  _pendingKeys.add(key);
  if (_pulling) return;
  if (_pushTimer) clearTimeout(_pushTimer);
  _pushTimer = setTimeout(flushPush, 500);
}

async function flushPush() {
  _pushTimer = null;
  if (_pendingKeys.size === 0) return;

  const keys = Array.from(_pendingKeys);
  _pendingKeys.clear();

  _pushing = true;
  try {
    const bulk = {};
    for (const key of keys) {
      bulk[key] = _getCacheData(key);
    }
    const resp = await fetch('/api/sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bulk)
    });
    if (resp.ok) {
      _failCount = 0;
      const text = await resp.text();
      try {
        const result = JSON.parse(text);
        _knownVersion = result.version;
        if (result.merged) {
          for (const key of keys) {
            if (result.merged[key] !== undefined) {
              _setCacheData(key, result.merged[key]);
            }
          }
        }
      } catch {
        console.error('[sync] push: invalid JSON response:', text.substring(0, 200));
      }
    } else {
      _failCount++;
      console.error('[sync] push HTTP', resp.status);
      try {
        const err = await resp.json();
        if (err.error) showToast(`Ошибка сохранения: ${err.error}`, 'error', 8000);
      } catch {}
    }
  } catch (e) {
    _failCount++;
    console.warn('[sync] push failed:', e.message);
    if (_failCount === FAIL_TOAST_THRESHOLD) {
      showToast('Не удалось отправить данные на сервер', 'warning', 5000);
    }
    for (const key of keys) {
      _pendingKeys.add(key);
    }
  } finally {
    _pushing = false;
  }
}

export async function pushAll() {
  if (_pushTimer) {
    clearTimeout(_pushTimer);
    _pushTimer = null;
  }
  _pendingKeys.clear();

  _pushing = true;
  try {
    const bulk = {};
    for (const key of SYNC_KEYS) {
      bulk[key] = _getCacheData(key);
    }
    const resp = await fetch('/api/sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bulk)
    });
    if (resp.ok) {
      _failCount = 0;
      const result = await resp.json();
      _knownVersion = result.version;
      if (result.merged) {
        for (const key of SYNC_KEYS) {
          if (result.merged[key] !== undefined) {
            _setCacheData(key, result.merged[key]);
          }
        }
      }
    }
  } catch (e) {
    _failCount++;
    console.warn('[sync] pushAll failed:', e.message);
    if (_failCount === FAIL_TOAST_THRESHOLD) {
      showToast('Не удалось отправить данные на сервер', 'warning', 5000);
    }
  } finally {
    _pushing = false;
  }
}

// ==================== Polling ====================

async function checkVersion() {
  if (_pushing) return;
  try {
    const resp = await fetch('/api/version.php');
    if (!resp.ok) return;
    const { version } = await resp.json();
    if (version !== _knownVersion) {
      await pullFromServer();
    }
  } catch {
    // ignore
  }
}

export function startPolling(interval = 3000) {
  stopPolling();
  _pollTimer = setInterval(checkVersion, interval);
}

export function stopPolling() {
  if (_pollTimer) {
    clearInterval(_pollTimer);
    _pollTimer = null;
  }
}

// ==================== Initial sync ====================

export async function initSync() {
  await pullFromServer();
}
