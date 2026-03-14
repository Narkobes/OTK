<?php
// ===========================================
// test.php — Диагностика синхронизации
// ===========================================
// Открыть в браузере: https://ваш-сайт/api/test.php
// Покажет состояние сервера, прав доступа и данных

header('Content-Type: text/html; charset=utf-8');
header('Access-Control-Allow-Origin: *');

$dbDir = dirname(__DIR__) . '/data';
$dbPath = $dbDir . '/data/db.json';
// Fix: correct path
$dbPath = $dbDir . '/db.json';
$dbDir = dirname(__DIR__) . '/data';

echo "<html><head><title>OTK Sync Diagnostic</title>";
echo "<style>body{font-family:monospace;padding:20px;background:#1a1a2e;color:#e0e0e0}";
echo ".ok{color:#0f0}.err{color:#f44}.warn{color:#ff0}h2{color:#0ff;margin-top:30px}";
echo "pre{background:#0d0d1a;padding:15px;border-radius:8px;overflow:auto;max-height:400px}</style></head><body>";
echo "<h1>OTK Sync — Диагностика</h1>";

// 1. PHP info
echo "<h2>1. PHP</h2>";
echo "<p>Версия: <b>" . phpversion() . "</b></p>";
echo "<p>SAPI: <b>" . php_sapi_name() . "</b></p>";
echo "<p>str_starts_with: " . (function_exists('str_starts_with') ? '<span class="ok">OK</span>' : '<span class="err">НЕТ (нужен PHP 8.0+)</span>') . "</p>";

// 2. Paths
echo "<h2>2. Пути</h2>";
echo "<p>__DIR__: <b>" . __DIR__ . "</b></p>";
echo "<p>DB dir: <b>$dbDir</b></p>";
echo "<p>DB path: <b>$dbPath</b></p>";
echo "<p>Document root: <b>" . ($_SERVER['DOCUMENT_ROOT'] ?? 'N/A') . "</b></p>";
echo "<p>Script: <b>" . ($_SERVER['SCRIPT_FILENAME'] ?? 'N/A') . "</b></p>";

// 3. File system
echo "<h2>3. Файловая система</h2>";
$dirExists = is_dir($dbDir);
echo "<p>data/ существует: " . ($dirExists ? '<span class="ok">ДА</span>' : '<span class="err">НЕТ</span>') . "</p>";
if ($dirExists) {
    echo "<p>data/ записываем: " . (is_writable($dbDir) ? '<span class="ok">ДА</span>' : '<span class="err">НЕТ — chmod 755 или 777 на папку data/</span>') . "</p>";
}

$fileExists = file_exists($dbPath);
echo "<p>db.json существует: " . ($fileExists ? '<span class="ok">ДА</span>' : '<span class="warn">НЕТ (будет создан при первом sync)</span>') . "</p>";
if ($fileExists) {
    echo "<p>db.json читаем: " . (is_readable($dbPath) ? '<span class="ok">ДА</span>' : '<span class="err">НЕТ</span>') . "</p>";
    echo "<p>db.json записываем: " . (is_writable($dbPath) ? '<span class="ok">ДА</span>' : '<span class="err">НЕТ — chmod 666 на файл db.json</span>') . "</p>";
    echo "<p>Размер: <b>" . filesize($dbPath) . " байт</b></p>";
}

// 4. Read DB
echo "<h2>4. Содержимое db.json</h2>";
if ($fileExists) {
    $raw = file_get_contents($dbPath);
    $db = json_decode($raw, true);
    if (is_array($db)) {
        echo "<p>_version: <b>" . ($db['_version'] ?? 'N/A') . "</b></p>";
        echo "<p>_updatedAt: <b>" . ($db['_updatedAt'] ?? 'N/A') . "</b></p>";
        $keys = ['otk_users', 'otk_templates', 'otk_inspections', 'otk_orders'];
        foreach ($keys as $k) {
            $count = isset($db[$k]) ? count($db[$k]) : 0;
            echo "<p>$k: <b>$count записей</b></p>";
        }
        // Show users
        if (!empty($db['otk_users'])) {
            echo "<h3>Пользователи на сервере:</h3><pre>";
            foreach ($db['otk_users'] as $u) {
                $deleted = !empty($u['_deleted']) ? ' [УДАЛЁН]' : '';
                echo htmlspecialchars($u['username'] ?? '?') . " — " . htmlspecialchars($u['fullName'] ?? '?') . " ({$u['role']}){$deleted}\n";
            }
            echo "</pre>";
        }
    } else {
        echo '<p class="err">Ошибка парсинга JSON!</p>';
        echo "<pre>" . htmlspecialchars(substr($raw, 0, 500)) . "</pre>";
    }
} else {
    echo '<p class="warn">db.json не найден</p>';
}

// 5. Write test
echo "<h2>5. Тест записи</h2>";
$testFile = $dbDir . '/_write_test.tmp';
$writeOk = @file_put_contents($testFile, 'test');
if ($writeOk !== false) {
    @unlink($testFile);
    echo '<p class="ok">Запись в data/ работает</p>';
} else {
    echo '<p class="err">НЕ МОГУ ЗАПИСАТЬ в data/ — проверьте права доступа (chmod 755 или 777)</p>';
}

// 6. Test _db.php include
echo "<h2>6. Подключение _db.php</h2>";
try {
    require_once __DIR__ . '/_db.php';
    echo '<p class="ok">_db.php подключен успешно</p>';

    // Test readDb function
    $testDb = readDb();
    echo '<p class="ok">readDb() работает, version=' . ($testDb['_version'] ?? 0) . '</p>';
} catch (Throwable $e) {
    echo '<p class="err">Ошибка: ' . htmlspecialchars($e->getMessage()) . '</p>';
}

// 7. Test sync endpoint
echo "<h2>7. Тест sync эндпоинта</h2>";
$selfUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'];
echo "<p>Базовый URL: <b>$selfUrl</b></p>";
echo "<p>Для проверки sync откройте в консоли браузера:</p>";
echo "<pre>";
echo "fetch('$selfUrl/api/version.php').then(r=>r.json()).then(d=>console.log('version:', d))\n";
echo "fetch('$selfUrl/api/data.php').then(r=>r.json()).then(d=>console.log('data:', d))\n";
echo "fetch('$selfUrl/api/sync.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({otk_users:[]})}).then(r=>r.json()).then(d=>console.log('sync:', d))";
echo "</pre>";

echo "<h2>Время сервера</h2>";
echo "<p>" . date('Y-m-d H:i:s T') . "</p>";

echo "</body></html>";
