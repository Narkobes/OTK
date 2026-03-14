<?php
// GET /api/version.php — Только версия
require __DIR__ . '/_db.php';
handleCors();
$db = readDb();
jsonResponse(200, ['version' => $db['_version'] ?? 0]);
