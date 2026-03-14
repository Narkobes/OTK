import { config } from './config.mjs';

const BASE = config.otkApiUrl;

async function fetchJSON(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`OTK API ${path}: ${res.status}`);
  return res.json();
}

async function postJSON(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`OTK API POST ${path}: ${res.status}`);
  return res.json();
}

/** Get current database version number */
export async function getVersion() {
  const data = await fetchJSON('/api/version.php');
  return data.version ?? data._version;
}

/** Get full database snapshot */
export async function getAllData() {
  return fetchJSON('/api/data.php');
}

/** Push changes via sync endpoint */
export async function syncData(payload) {
  return postJSON('/api/sync.php', payload);
}

/** Get orders */
export function getOrders(data) {
  return (data.otk_orders || []).filter(o => !o._deleted);
}

/** Get inspections */
export function getInspections(data) {
  return (data.otk_inspections || []).filter(i => !i._deleted);
}

/** Get users */
export function getUsers(data) {
  return (data.otk_users || []).filter(u => !u._deleted && u.active !== false);
}

/** Get templates */
export function getTemplates(data) {
  return (data.otk_templates || []).filter(t => !t._deleted);
}

/** Get audit log */
export function getAuditLog(data) {
  return (data.otk_audit_log || []).filter(a => !a._deleted);
}
