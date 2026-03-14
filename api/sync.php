<?php
// POST /api/sync.php — Per-record merge sync
require __DIR__ . '/_db.php';
handleCors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(405, ['error' => 'Method not allowed']);
}

$input = getRequestBody();
$db = readDb();

global $SYNC_KEYS;
foreach ($SYNC_KEYS as $key) {
    if (!isset($input[$key]) || !is_array($input[$key])) continue;
    $serverRecords = $db[$key] ?? [];
    $clientRecords = $input[$key];
    $db[$key] = mergeCollection($serverRecords, $clientRecords);
}

writeDb($db);

$merged = [];
foreach ($SYNC_KEYS as $key) {
    $merged[$key] = $db[$key] ?? [];
}
jsonResponse(200, [
    'ok'      => true,
    'version' => $db['_version'],
    'merged'  => $merged
]);
