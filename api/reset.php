<?php
// POST /api/reset.php — Полная очистка данных
require __DIR__ . '/_db.php';
handleCors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(405, ['error' => 'Method not allowed']);
}

global $SYNC_KEYS;
$db = ['_version' => 0];
writeDb($db);

$empty = [];
foreach ($SYNC_KEYS as $key) {
    $empty[$key] = [];
}
jsonResponse(200, [
    'ok'      => true,
    'version' => $db['_version'],
    'merged'  => $empty
]);
