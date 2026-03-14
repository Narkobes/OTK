<?php
// ===========================================
// _db.php — Общие DB-функции для API-эндпоинтов
// ===========================================
// Все функции обёрнуты в function_exists() для совместимости
// с PHP built-in server, где router.php уже определяет те же функции.

$DB_DIR  = dirname(__DIR__) . '/data';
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

if (!function_exists('readDb')) {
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
}

if (!function_exists('writeDb')) {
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
}

if (!function_exists('jsonResponse')) {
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
}

if (!function_exists('getRequestBody')) {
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
}

if (!function_exists('handleCors')) {
    function handleCors(): void {
        if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
            header('Access-Control-Allow-Origin: *');
            header('Access-Control-Allow-Methods: GET, PUT, POST, DELETE, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type');
            http_response_code(204);
            exit;
        }
    }
}

if (!function_exists('mergeCollection')) {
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
                $merged[] = ($ct >= $st) ? $client : $server;
            } elseif ($server) {
                $merged[] = $server;
            } else {
                $merged[] = $client;
            }
        }

        $ttl = 30 * 24 * 3600;
        return array_values(array_filter($merged, function($r) use ($ttl) {
            if (empty($r['_deleted'])) return true;
            $deletedAt = strtotime($r['_updatedAt'] ?? '1970-01-01');
            return (time() - $deletedAt) < $ttl;
        }));
    }
}
