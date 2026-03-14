<?php
// ===========================================
// check.php — Диагностика сервера OTK
// ===========================================
// Открой в браузере: https://your-domain/api/check.php

header('Content-Type: text/html; charset=utf-8');

$results = [];
$hasErrors = false;

function check($name, $ok, $detail = '') {
    global $results, $hasErrors;
    if (!$ok) $hasErrors = true;
    $results[] = [
        'name' => $name,
        'ok' => $ok,
        'detail' => $detail
    ];
}

// 1. PHP version
$phpVer = PHP_VERSION;
check("PHP версия: $phpVer", version_compare($phpVer, '7.1', '>='),
    version_compare($phpVer, '7.1', '>=') ? '' : 'Нужен PHP 7.1+');

// 2. mod_rewrite
$modRewrite = in_array('mod_rewrite', apache_get_modules() ?: []);
if (function_exists('apache_get_modules')) {
    check('mod_rewrite включен', $modRewrite, $modRewrite ? '' : 'Включите mod_rewrite в Apache');
} else {
    check('mod_rewrite (не удалось проверить)', true, 'PHP работает как CGI — проверьте вручную');
}

// 3. data/ directory
$dataDir = dirname(__DIR__) . '/data';
$dataDirExists = is_dir($dataDir);
if (!$dataDirExists) {
    @mkdir($dataDir, 0755, true);
    $dataDirExists = is_dir($dataDir);
}
check('Директория data/ существует', $dataDirExists,
    $dataDirExists ? $dataDir : "Не удалось создать $dataDir — создайте вручную");

// 4. data/ writable
if ($dataDirExists) {
    $writable = is_writable($dataDir);
    check('Директория data/ доступна для записи', $writable,
        $writable ? '' : "chmod 755 data/ или chmod 777 data/");
}

// 5. db.json writable
$dbPath = $dataDir . '/db.json';
if ($dataDirExists) {
    if (!file_exists($dbPath)) {
        @file_put_contents($dbPath, json_encode(['_version' => 0]));
    }
    if (file_exists($dbPath)) {
        $dbWritable = is_writable($dbPath);
        check('Файл data/db.json доступен для записи', $dbWritable,
            $dbWritable ? '' : "chmod 666 data/db.json");
    } else {
        check('Файл data/db.json создан', false, 'Не удалось создать файл');
    }
}

// 6. .htaccess exists
$htaccess = dirname(__DIR__) . '/.htaccess';
check('.htaccess существует', file_exists($htaccess),
    file_exists($htaccess) ? '' : 'Файл .htaccess не найден в корне сайта');

// 7. JSON extension
check('PHP json расширение', extension_loaded('json'));

// 8. API endpoints accessible
$selfUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http')
    . '://' . $_SERVER['HTTP_HOST'];
$scriptDir = dirname($_SERVER['SCRIPT_NAME']); // e.g. /api or /otk/api
$baseDir = dirname($scriptDir); // e.g. / or /otk

// 9. Subdirectory detection
$isSubdir = ($baseDir !== '/' && $baseDir !== '\\');
check('Установка в корне домена', !$isSubdir,
    $isSubdir
        ? "Приложение в подпапке: $baseDir — нужно обновить RewriteBase и пути в JS"
        : "Корень: $selfUrl/");

// 10. Test API data.php
$dataUrl = $selfUrl . $baseDir . ($baseDir === '/' ? '' : '/') . 'api/data.php';
$ctx = stream_context_create(['http' => ['timeout' => 5, 'ignore_errors' => true]]);
$apiResp = @file_get_contents($dataUrl, false, $ctx);
$apiOk = false;
$apiDetail = '';
if ($apiResp !== false) {
    $decoded = json_decode($apiResp, true);
    $apiOk = is_array($decoded) && isset($decoded['_version']);
    $apiDetail = $apiOk ? "OK: version={$decoded['_version']}" : "Ответ не JSON: " . substr($apiResp, 0, 100);
} else {
    $apiDetail = "Не удалось запросить $dataUrl";
}
check("API data.php отвечает", $apiOk, $apiDetail);

// 11. AllowOverride check (indirect)
$testUrl = $selfUrl . $baseDir . ($baseDir === '/' ? '' : '/') . 'data/';
$testResp = @file_get_contents($testUrl, false, stream_context_create([
    'http' => ['timeout' => 5, 'ignore_errors' => true]
]));
$headers = $http_response_header ?? [];
$statusLine = $headers[0] ?? '';
$dataBlocked = strpos($statusLine, '403') !== false || strpos($statusLine, '404') !== false;
check('Директория data/ защищена от доступа через web', $dataBlocked,
    $dataBlocked ? '' : "Ответ: $statusLine — проверьте AllowOverride All в конфиге Apache");

// 12. index.html
$indexPath = dirname(__DIR__) . '/index.html';
check('index.html существует', file_exists($indexPath));

// 13. JS modules
$appJs = dirname(__DIR__) . '/js/app.js';
check('js/app.js существует', file_exists($appJs));

// Output
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>OTK — Диагностика сервера</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
               max-width: 700px; margin: 40px auto; padding: 0 20px; background: #f5f5f5; }
        h1 { color: #333; }
        .check { padding: 10px 15px; margin: 5px 0; border-radius: 6px; display: flex; align-items: center; gap: 10px; }
        .check.ok { background: #e8f5e9; border-left: 4px solid #4caf50; }
        .check.fail { background: #ffebee; border-left: 4px solid #f44336; }
        .icon { font-size: 20px; }
        .name { font-weight: 500; }
        .detail { color: #666; font-size: 13px; margin-top: 2px; }
        .summary { padding: 15px; border-radius: 8px; margin-top: 20px; font-weight: 600; font-size: 18px; }
        .summary.ok { background: #c8e6c9; color: #2e7d32; }
        .summary.fail { background: #ffcdd2; color: #c62828; }
    </style>
</head>
<body>
    <h1>OTK — Диагностика сервера</h1>
    <?php foreach ($results as $r): ?>
    <div class="check <?= $r['ok'] ? 'ok' : 'fail' ?>">
        <span class="icon"><?= $r['ok'] ? '&#10004;' : '&#10008;' ?></span>
        <div>
            <div class="name"><?= htmlspecialchars($r['name']) ?></div>
            <?php if ($r['detail']): ?>
            <div class="detail"><?= htmlspecialchars($r['detail']) ?></div>
            <?php endif; ?>
        </div>
    </div>
    <?php endforeach; ?>

    <div class="summary <?= $hasErrors ? 'fail' : 'ok' ?>">
        <?= $hasErrors ? 'Есть проблемы — исправьте ошибки выше' : 'Всё в порядке — сервер готов к работе' ?>
    </div>

    <p style="color: #999; font-size: 12px; margin-top: 20px;">
        PHP <?= PHP_VERSION ?> | SAPI: <?= php_sapi_name() ?> |
        Server: <?= $_SERVER['SERVER_SOFTWARE'] ?? 'unknown' ?> |
        Document root: <?= $_SERVER['DOCUMENT_ROOT'] ?? 'unknown' ?>
    </p>
</body>
</html>
