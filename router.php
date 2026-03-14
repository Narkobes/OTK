<?php
// ===========================================
// router.php — PHP-сервер OTK
// ===========================================
// Запуск: php -S 0.0.0.0:3000 router.php
// Хранилище: data/db.json с flock() для атомарности
// Синхронизация: per-record merge по _updatedAt

$DB_DIR  = __DIR__ . '/data';
$DB_PATH = $DB_DIR . '/db.json';

$SYNC_KEYS = [
    'otk_users',
    'otk_templates',
    'otk_inspections',
    'otk_orders',
    'otk_folders',
    'otk_template_filters',
    'otk_audit_log'
];

$MIME = [
    'html' => 'text/html; charset=utf-8',
    'css'  => 'text/css; charset=utf-8',
    'js'   => 'application/javascript; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
    'svg'  => 'image/svg+xml',
    'png'  => 'image/png',
    'ico'  => 'image/x-icon',
    'woff' => 'font/woff',
    'woff2'=> 'font/woff2',
    'ttf'  => 'font/ttf',
];

// ==================== PHP 7.x polyfills ====================

if (!function_exists('str_starts_with')) {
    function str_starts_with(string $haystack, string $needle): bool {
        return strncmp($haystack, $needle, strlen($needle)) === 0;
    }
}
if (!function_exists('str_ends_with')) {
    function str_ends_with(string $haystack, string $needle): bool {
        return $needle === '' || substr($haystack, -strlen($needle)) === $needle;
    }
}

// ==================== DB helpers ====================

function readDb(): array {
    global $DB_PATH;
    if (!file_exists($DB_PATH)) {
        return ['_version' => 0];
    }
    $fp = fopen($DB_PATH, 'r');
    if (!$fp) return ['_version' => 0];
    flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    $db = json_decode($raw, true);
    return is_array($db) ? $db : ['_version' => 0];
}

function writeDb(array $db): void {
    global $DB_PATH, $DB_DIR;
    if (!is_dir($DB_DIR)) {
        if (!@mkdir($DB_DIR, 0755, true)) {
            error_log("OTK: Cannot create data directory: $DB_DIR");
            jsonResponse(500, ['error' => 'Cannot create data directory. Check permissions.']);
        }
    }
    if (!is_writable($DB_DIR)) {
        error_log("OTK: Data directory not writable: $DB_DIR");
        jsonResponse(500, ['error' => 'Data directory not writable. Run: chmod 755 data/']);
    }
    $db['_version'] = ($db['_version'] ?? 0) + 1;
    $db['_updatedAt'] = gmdate('Y-m-d\TH:i:s') . '.000Z';
    $fp = @fopen($DB_PATH, 'c');
    if (!$fp) {
        error_log("OTK: Cannot open db file: $DB_PATH");
        jsonResponse(500, ['error' => 'Cannot open database file']);
    }
    flock($fp, LOCK_EX);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($db, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
}

function jsonResponse(int $status, $data): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, PUT, POST, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Cache-Control: no-cache, no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function getRequestBody(): array {
    $raw = file_get_contents('php://input');
    if (strlen($raw) > 10 * 1024 * 1024) {
        jsonResponse(413, ['error' => 'Body too large']);
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        jsonResponse(400, ['error' => 'Invalid JSON']);
    }
    return $data;
}

// ==================== Per-record merge ====================

function mergeCollection(array $serverRecords, array $clientRecords): array {
    $serverIdx = [];
    foreach ($serverRecords as $rec) {
        if (isset($rec['id'])) {
            $serverIdx[$rec['id']] = $rec;
        }
    }

    $clientIdx = [];
    foreach ($clientRecords as $rec) {
        if (isset($rec['id'])) {
            $clientIdx[$rec['id']] = $rec;
        }
    }

    $allIds = array_unique(array_merge(array_keys($serverIdx), array_keys($clientIdx)));
    $merged = [];

    foreach ($allIds as $id) {
        $server = $serverIdx[$id] ?? null;
        $client = $clientIdx[$id] ?? null;

        if ($server && $client) {
            $st = $server['_updatedAt'] ?? '1970-01-01T00:00:00.000Z';
            $ct = $client['_updatedAt'] ?? '1970-01-01T00:00:00.000Z';
            // При равенстве — клиент побеждает (он инициировал push)
            $merged[] = ($ct >= $st) ? $client : $server;
        } elseif ($server) {
            $merged[] = $server;
        } else {
            $merged[] = $client;
        }
    }

    // Хранить tombstones (_deleted) для корректной синхронизации удалений.
    // Очищать tombstones старше 30 дней.
    $ttl = 30 * 24 * 3600;
    return array_values(array_filter($merged, function($r) use ($ttl) {
        if (empty($r['_deleted'])) return true;
        $deletedAt = strtotime($r['_updatedAt'] ?? '1970-01-01');
        return (time() - $deletedAt) < $ttl;
    }));
}

// ==================== API routing ====================

function handleApi(string $method, string $path): void {
    global $SYNC_KEYS;

    // CORS preflight
    if ($method === 'OPTIONS') {
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, PUT, POST, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
        http_response_code(204);
        exit;
    }

    // GET /api/data — все данные
    if ($path === '/api/data' && $method === 'GET') {
        jsonResponse(200, readDb());
    }

    // GET /api/data/version — только версия
    if ($path === '/api/data/version' && $method === 'GET') {
        $db = readDb();
        jsonResponse(200, ['version' => $db['_version'] ?? 0]);
    }

    // POST /api/sync — per-record merge push
    if ($path === '/api/sync' && $method === 'POST') {
        $input = getRequestBody();
        $db = readDb();

        foreach ($SYNC_KEYS as $key) {
            if (!isset($input[$key]) || !is_array($input[$key])) continue;
            $serverRecords = $db[$key] ?? [];
            $clientRecords = $input[$key];
            $db[$key] = mergeCollection($serverRecords, $clientRecords);
        }

        writeDb($db);

        // Вернуть все коллекции (авторитетный результат)
        $merged = [];
        foreach ($SYNC_KEYS as $key) {
            $merged[$key] = $db[$key] ?? [];
        }
        jsonResponse(200, [
            'ok'      => true,
            'version' => $db['_version'],
            'merged'  => $merged
        ]);
    }

    // DELETE /api/record/:collection/:id — удаление записи
    if (preg_match('#^/api/record/([a-z_]+)/(.+)$#', $path, $m) && $method === 'DELETE') {
        $collection = $m[1];
        $recordId   = $m[2];

        if (!in_array($collection, $SYNC_KEYS)) {
            jsonResponse(404, ['error' => 'Unknown collection']);
        }

        $db = readDb();
        $records = $db[$collection] ?? [];
        $db[$collection] = array_values(array_filter($records, function($r) use ($recordId) {
            return (isset($r['id']) ? $r['id'] : '') !== $recordId;
        }));
        writeDb($db);
        jsonResponse(200, ['ok' => true, 'version' => $db['_version']]);
    }

    // PUT /api/data/:key — замена коллекции (обратная совместимость)
    if (preg_match('#^/api/data/([a-z_]+)$#', $path, $m) && $method === 'PUT') {
        $key = $m[1];
        if ($key === '_version' || $key === '_updatedAt') {
            jsonResponse(400, ['error' => 'Reserved key']);
        }
        $input = getRequestBody();
        $db = readDb();
        $db[$key] = $input;
        writeDb($db);
        jsonResponse(200, ['ok' => true, 'version' => $db['_version']]);
    }

    // POST /api/reset — полная очистка всех данных
    if ($path === '/api/reset' && $method === 'POST') {
        $db = ['_version' => 0];
        writeDb($db);
        // Вернуть пустые коллекции
        $empty = [];
        foreach ($SYNC_KEYS as $key) {
            $empty[$key] = [];
        }
        jsonResponse(200, [
            'ok'      => true,
            'version' => $db['_version'],
            'merged'  => $empty
        ]);
    }

    // POST /api/data/bulk — замена коллекций (обратная совместимость)
    if ($path === '/api/data/bulk' && $method === 'POST') {
        $input = getRequestBody();
        $db = readDb();
        foreach ($input as $key => $value) {
            if ($key === '_version' || $key === '_updatedAt') continue;
            $db[$key] = $value;
        }
        writeDb($db);
        jsonResponse(200, ['ok' => true, 'version' => $db['_version']]);
    }

    jsonResponse(404, ['error' => 'Not found']);
}

// ==================== Main routing ====================

$uri    = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];

// On PHP built-in server: if api/*.php file exists, let it serve directly
if (php_sapi_name() === 'cli-server' && str_ends_with($uri, '.php')) {
    $phpFile = __DIR__ . $uri;
    if (is_file($phpFile) && str_starts_with($uri, '/api/')) {
        return false; // let built-in server execute the .php file directly
    }
}

// Map .php API paths to clean paths (fallback for built-in server)
$apiMap = [
    '/api/data.php'    => '/api/data',
    '/api/version.php' => '/api/data/version',
    '/api/sync.php'    => '/api/sync',
    '/api/reset.php'   => '/api/reset',
];
if (isset($apiMap[$uri])) {
    $uri = $apiMap[$uri];
}

// API routes
if (str_starts_with($uri, '/api/')) {
    handleApi($method, $uri);
    // handleApi always calls exit
}

// Detect PHP built-in server vs Apache/Nginx
$isBuiltIn = php_sapi_name() === 'cli-server';

// Static files
$filePath = __DIR__ . $uri;
if ($uri !== '/' && is_file($filePath)) {
    if ($isBuiltIn) {
        // PHP built-in server: return false to serve static file natively
        return false;
    }
    // Apache/Nginx: serve file with correct MIME type
    $ext = pathinfo($filePath, PATHINFO_EXTENSION);
    $mime = $MIME[$ext] ?? 'application/octet-stream';
    header('Content-Type: ' . $mime);
    readfile($filePath);
    exit;
}

// SPA fallback — serve index.html
$indexPath = __DIR__ . '/index.html';
if (is_file($indexPath)) {
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-cache');
    readfile($indexPath);
    exit;
}

http_response_code(404);
echo 'index.html not found';
