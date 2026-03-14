<?php
// GET /api/data.php — Все данные
require __DIR__ . '/_db.php';
handleCors();
jsonResponse(200, readDb());
