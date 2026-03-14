<?php
// ===========================================
// api/bot.php — Управление Telegram-ботом
// ===========================================
// GET  /api/bot.php?action=status  — статус бота
// POST /api/bot.php?action=start   — запустить бота
// POST /api/bot.php?action=stop    — остановить бота
// POST /api/bot.php?action=restart — перезапустить бота

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-cache, no-store');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$action = $_GET['action'] ?? 'status';

// Paths
$botDir = dirname(__DIR__) . '/bot';
$screenName = 'otk-bot';

function jsonOut($status, $data) {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function isBotRunning() {
    global $screenName;
    exec("screen -list 2>&1", $output);
    $lines = implode("\n", $output);
    return strpos($lines, $screenName) !== false;
}

function getBotPid() {
    exec("ps aux 2>/dev/null | grep 'node bot.mjs' | grep -v grep", $output);
    if (empty($output)) return null;
    $parts = preg_split('/\s+/', trim($output[0]));
    return $parts[1] ?? null;
}

function getBotUptime() {
    $pid = getBotPid();
    if (!$pid) return null;
    exec("ps -o etime= -p $pid 2>/dev/null", $output);
    return trim($output[0] ?? '');
}

switch ($action) {
    case 'status':
        $running = isBotRunning();
        $pid = $running ? getBotPid() : null;
        $uptime = $running ? getBotUptime() : null;
        jsonOut(200, [
            'running' => $running,
            'pid' => $pid,
            'uptime' => $uptime
        ]);
        break;

    case 'start':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            jsonOut(405, ['error' => 'POST required']);
        }
        if (isBotRunning()) {
            jsonOut(200, ['ok' => true, 'message' => 'Бот уже запущен', 'running' => true]);
        }
        $cmd = "cd $botDir && screen -dmS $screenName node bot.mjs 2>&1";
        exec($cmd, $output, $exitCode);
        sleep(1);
        $running = isBotRunning();
        jsonOut(200, [
            'ok' => $running,
            'message' => $running ? 'Бот запущен' : 'Не удалось запустить бота',
            'running' => $running
        ]);
        break;

    case 'stop':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            jsonOut(405, ['error' => 'POST required']);
        }
        if (!isBotRunning()) {
            jsonOut(200, ['ok' => true, 'message' => 'Бот уже остановлен', 'running' => false]);
        }
        // Kill the node process
        $pid = getBotPid();
        if ($pid) {
            exec("kill $pid 2>&1");
        }
        // Quit screen session
        exec("screen -S $screenName -X quit 2>&1");
        sleep(1);
        $running = isBotRunning();
        jsonOut(200, [
            'ok' => !$running,
            'message' => !$running ? 'Бот остановлен' : 'Не удалось остановить бота',
            'running' => $running
        ]);
        break;

    case 'restart':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            jsonOut(405, ['error' => 'POST required']);
        }
        // Stop
        $pid = getBotPid();
        if ($pid) exec("kill $pid 2>&1");
        exec("screen -S $screenName -X quit 2>&1");
        sleep(1);
        // Start
        $cmd = "cd $botDir && screen -dmS $screenName node bot.mjs 2>&1";
        exec($cmd, $output, $exitCode);
        sleep(1);
        $running = isBotRunning();
        jsonOut(200, [
            'ok' => $running,
            'message' => $running ? 'Бот перезапущен' : 'Не удалось запустить бота',
            'running' => $running
        ]);
        break;

    default:
        jsonOut(400, ['error' => 'Unknown action. Use: status, start, stop, restart']);
}
