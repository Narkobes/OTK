import { createServer } from 'http';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { existsSync } from 'fs';
import { networkInterfaces } from 'os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || join(__dirname, 'data', 'db.json');

const SYNC_KEYS = [
  'otk_users', 'otk_templates', 'otk_inspections', 'otk_orders',
  'otk_folders', 'otk_template_filters', 'otk_audit_log'
];

const TOMBSTONE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

// ==================== DB helpers ====================

let _db = null;
let _version = 0;

async function loadDb() {
  if (_db) return _db;
  try {
    const raw = await readFile(DB_PATH, 'utf-8');
    _db = JSON.parse(raw);
    _version = _db._version || 0;
  } catch {
    _db = { _version: 0 };
    _version = 0;
  }
  return _db;
}

async function saveDb() {
  _version++;
  _db._version = _version;
  _db._updatedAt = new Date().toISOString();
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
  await writeFile(DB_PATH, JSON.stringify(_db, null, 2), 'utf-8');
}

function mergeRecords(serverRecords, clientRecords) {
  const serverIdx = new Map();
  for (const r of serverRecords) { if (r.id) serverIdx.set(r.id, r); }
  const clientIdx = new Map();
  for (const r of clientRecords) { if (r.id) clientIdx.set(r.id, r); }
  const allIds = new Set([...serverIdx.keys(), ...clientIdx.keys()]);
  const merged = [];
  for (const id of allIds) {
    const server = serverIdx.get(id);
    const client = clientIdx.get(id);
    if (server && client) {
      const st = server._updatedAt || '1970';
      const ct = client._updatedAt || '1970';
      merged.push(ct >= st ? client : server);
    } else if (server) { merged.push(server); }
    else { merged.push(client); }
  }
  const now = Date.now();
  return merged.filter(r => {
    if (!r._deleted) return true;
    const deletedAt = new Date(r._updatedAt || 0).getTime();
    return (now - deletedAt) < TOMBSTONE_TTL;
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 10 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function jsonResponse(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-cache, no-store'
  });
  res.end(body);
}

// ==================== API routes ====================

async function handleApi(req, res, url) {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  const db = await loadDb();

  // GET /api/data OR /api/data.php — все данные
  if ((url === '/api/data' || url === '/api/data.php') && req.method === 'GET') {
    jsonResponse(res, 200, db);
    return;
  }

  // GET /api/data/version OR /api/version.php — только версия
  if ((url === '/api/data/version' || url === '/api/version.php') && req.method === 'GET') {
    jsonResponse(res, 200, { version: _version });
    return;
  }

  // POST /api/sync.php OR /api/sync — per-record merge sync
  if ((url === '/api/sync.php' || url === '/api/sync') && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const input = JSON.parse(body);
      for (const key of SYNC_KEYS) {
        if (!input[key] || !Array.isArray(input[key])) continue;
        const serverRecords = db[key] || [];
        db[key] = mergeRecords(serverRecords, input[key]);
      }
      await saveDb();
      const merged = {};
      for (const key of SYNC_KEYS) { merged[key] = db[key] || []; }
      jsonResponse(res, 200, { ok: true, version: _version, merged });
    } catch (e) {
      jsonResponse(res, 400, { error: e.message });
    }
    return;
  }

  // POST /api/reset.php OR /api/reset — сброс данных
  if ((url === '/api/reset.php' || url === '/api/reset') && req.method === 'POST') {
    for (const key of SYNC_KEYS) { db[key] = []; }
    await saveDb();
    jsonResponse(res, 200, { ok: true, version: _version });
    return;
  }

  // PUT /api/data/:key — обновить коллекцию
  const putMatch = url.match(/^\/api\/data\/([a-z_]+)$/);
  if (putMatch && req.method === 'PUT') {
    const key = putMatch[1];
    if (key === '_version' || key === '_updatedAt') {
      jsonResponse(res, 400, { error: 'Reserved key' });
      return;
    }
    try {
      const body = await readBody(req);
      db[key] = JSON.parse(body);
      await saveDb();
      jsonResponse(res, 200, { ok: true, version: _version });
    } catch (e) {
      jsonResponse(res, 400, { error: e.message });
    }
    return;
  }

  // POST /api/data/bulk — обновить несколько коллекций
  if (url === '/api/data/bulk' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const collections = JSON.parse(body);
      for (const [key, value] of Object.entries(collections)) {
        if (key === '_version' || key === '_updatedAt') continue;
        db[key] = value;
      }
      await saveDb();
      jsonResponse(res, 200, { ok: true, version: _version });
    } catch (e) {
      jsonResponse(res, 400, { error: e.message });
    }
    return;
  }

  jsonResponse(res, 404, { error: 'Not found' });
}

// ==================== Static files with caching ====================

function staticHeaders(ext) {
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream'
  };
  // Cache fonts and images aggressively, no-cache for JS/CSS/HTML (dev convenience)
  if (['.woff', '.woff2', '.ttf', '.png', '.svg', '.ico'].includes(ext)) {
    headers['Cache-Control'] = 'public, max-age=604800'; // 7 days
  } else {
    headers['Cache-Control'] = 'no-cache';
  }
  return headers;
}

// ==================== Server ====================

createServer(async (req, res) => {
  let url = req.url.split('?')[0];

  // API routes
  if (url.startsWith('/api/')) {
    await handleApi(req, res, url);
    return;
  }

  // Static files
  if (url === '/') url = '/index.html';

  // Security: block data directory and internal PHP files
  if (url.startsWith('/data/') || url.endsWith('_db.php')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // Security: prevent path traversal
  const filePath = resolve(join(__dirname, url));
  if (!filePath.startsWith(resolve(__dirname))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const ext = extname(filePath);

  try {
    const data = await readFile(filePath);
    res.writeHead(200, staticHeaders(ext));
    res.end(data);
  } catch {
    // SPA fallback — any non-file route returns index.html
    const index = await readFile(join(__dirname, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(index);
  }
}).listen(PORT, HOST, () => {
  console.log(`OTK server running on port ${PORT}`);

  // Show all network addresses for easy access
  if (HOST === '0.0.0.0') {
    const nets = networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log(`  → http://${net.address}:${PORT}`);
        }
      }
    }
  }
});
