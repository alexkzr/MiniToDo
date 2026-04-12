<?php
require_once 'config.php';

// ========== HELPERS (CORS, headers, validation) ==========

/** @return list<string> */
function api_cors_allowed_origins(): array {
    $raw = $_ENV['CORS_ALLOWED_ORIGINS'] ?? 'https://askraft.ru';
    $raw = trim($raw);
    if ($raw === '' || $raw === '*') {
        return ['*'];
    }
    return array_values(array_filter(array_map('trim', explode(',', $raw))));
}

function send_api_cors_headers(): void {
    static $sent = false;
    if ($sent) {
        return;
    }
    $sent = true;

    $allowed = api_cors_allowed_origins();
    if (in_array('*', $allowed, true)) {
        header('Access-Control-Allow-Origin: *');
        return;
    }

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    } elseif ($origin === '' && $allowed !== []) {
        // Same-origin / non-browser clients without Origin
        header('Access-Control-Allow-Origin: ' . $allowed[0]);
    }
}

function get_request_headers(): array {
    if (function_exists('getallheaders')) {
        $h = getallheaders();
        if ($h !== false) {
            return $h;
        }
    }
    $headers = [];
    foreach ($_SERVER as $name => $value) {
        if (!is_string($name) || !is_string($value)) {
            continue;
        }
        if (str_starts_with($name, 'HTTP_')) {
            $key = str_replace(' ', '-', ucwords(strtolower(str_replace('_', ' ', substr($name, 5)))));
            $headers[$key] = $value;
        } elseif (in_array($name, ['CONTENT_TYPE', 'CONTENT_LENGTH'], true)) {
            $headers[str_replace('_', '-', ucwords(strtolower($name), '_'))] = $value;
        }
    }
    return $headers;
}

function normalize_telegram_id(mixed $v): ?int {
    if ($v === null || $v === '' || $v === false) {
        return null;
    }
    if (is_array($v) || is_object($v)) {
        return null;
    }
    $i = filter_var($v, FILTER_VALIDATE_INT);
    if ($i === false || $i <= 0) {
        return null;
    }
    return $i;
}

/** @return array<string, string> maps provider key to DB column name */
function oauth_provider_id_columns(): array {
    return [
        'telegram' => 'telegram_id',
        'google'   => 'google_id',
        'yandex'   => 'yandex_id',
        'vk'       => 'vk_id',
    ];
}

function rate_limit_bot_add_task(int $telegram_id): bool {
    $dir = __DIR__ . '/data/ratelimit';
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
        return true;
    }
    $path   = $dir . '/bot_' . $telegram_id . '.txt';
    $now    = time();
    $window = 60;
    $max    = 40;
    $lines  = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
    $recent = [];
    foreach ($lines as $line) {
        $t = (int) $line;
        if ($t >= $now - $window) {
            $recent[] = $t;
        }
    }
    if (count($recent) >= $max) {
        return false;
    }
    $recent[] = $now;
    @file_put_contents($path, implode("\n", $recent) . "\n", LOCK_EX);

    return true;
}

send_api_cors_headers();

header('Content-Type: application/json');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

$method = $_GET['method'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true) ?? [];

if ($method === 'publicConfig') {
    echo json_encode([
        'vapidPublicKey' => defined('VAPID_PUBLIC_KEY') ? VAPID_PUBLIC_KEY : '',
    ]);
    exit();
}

// ========== HELPERS ==========

function checkSession($pdo, array $input) {
    $headers = get_request_headers();

    // Telegram Mini App — trust telegram_id directly (must be positive int)
    if (!empty($input['telegram_id'])) {
        $tid = normalize_telegram_id($input['telegram_id']);
        if ($tid !== null) {
            $stmt = $pdo->prepare('SELECT id FROM users WHERE telegram_id = ?');
            $stmt->execute([$tid]);
            $user = $stmt->fetch();
            if ($user) {
                return (int) $user['id'];
            }
        }
    }

    // Session token — body, then cookie, then header
    $token = $input['session_token']
          ?? ($_COOKIE['session_token'] ?? null)
          ?? ($headers['X-Session-Token'] ?? null);

    if (!$token) {
        return null;
    }

    $stmt = $pdo->prepare('
        SELECT user_id FROM user_sessions
        WHERE session_token = ? AND expires_at > NOW()
    ');
    $stmt->execute([$token]);
    $session = $stmt->fetch();

    return $session ? (int) $session['user_id'] : null;
}

function resolveUser($pdo, $user_id, $telegram_id) {
    $tid = normalize_telegram_id($telegram_id);
    if ($tid !== null) {
        $stmt = $pdo->prepare('SELECT id FROM users WHERE telegram_id = ?');
        $stmt->execute([$tid]);
    } else {
        $stmt = $pdo->prepare('SELECT id FROM users WHERE id = ?');
        $stmt->execute([$user_id]);
    }
    return $stmt->fetch();
}

function createWelcomeTasks($pdo, $list_id) {
    $welcome_tasks = [
        '✅ Добро пожаловать в Mini Todo!',
        '📝 Нажми на задачу чтобы развернуть',
        '🏷️ Добавляй теги, дедлайны и заметки'
    ];
    $stmt = $pdo->prepare("INSERT INTO tasks (list_id, text, position) VALUES (?, ?, ?)");
    foreach ($welcome_tasks as $pos => $text) {
        $stmt->execute([$list_id, $text, $pos]);
    }
}

function unauthorized() {
    http_response_code(401);
    echo json_encode(['error' => 'Unauthorized']);
    exit();
}

function badRequest($msg = 'Missing parameters') {
    http_response_code(400);
    echo json_encode(['error' => $msg]);
    exit();
}

function notFound($msg = 'User not found') {
    http_response_code(403);
    echo json_encode(['error' => $msg]);
    exit();
}

/** @return string|null MySQL datetime */
function parse_event_datetime(mixed $v): ?string {
    if ($v === null || $v === '') {
        return null;
    }
    $t = strtotime(is_string($v) ? $v : (string) $v);

    return $t ? date('Y-m-d H:i:s', $t) : null;
}

/** @return list<array<string,mixed>> */
function fetch_calendar_events_for_user(PDO $pdo, int $user_id): array {
    try {
        $stmt = $pdo->prepare('
            SELECT id, title, description, color, start_at, end_at, reminder_at
            FROM calendar_events
            WHERE user_id = ?
            ORDER BY start_at ASC
        ');
        $stmt->execute([$user_id]);
        $out = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $out[] = [
                'id'          => (int) $row['id'],
                'title'       => $row['title'],
                'description' => $row['description'] ?? '',
                'color'       => $row['color'] ?? '#7BAFD4',
                'start_at'    => $row['start_at'],
                'end_at'      => $row['end_at'],
                'reminder_at' => $row['reminder_at'],
            ];
        }

        return $out;
    } catch (Throwable $e) {
        error_log('calendar_events fetch: ' . $e->getMessage());

        return [];
    }
}

// ========== BOT: ADD TASK ==========

if ($method === 'bot_add_task') {
    $telegram_id = normalize_telegram_id($input['telegram_id'] ?? 0);
    $text         = $input['text'] ?? '';

    if (!$text) {
        echo json_encode(['error' => 'No text provided']);
        exit();
    }
    if ($telegram_id === null) {
        echo json_encode(['error' => 'Invalid telegram_id']);
        exit();
    }
    if (!rate_limit_bot_add_task($telegram_id)) {
        http_response_code(429);
        echo json_encode(['error' => 'Too many requests, try again later']);
        exit();
    }

    try {
        $stmt = $pdo->prepare("SELECT id FROM users WHERE telegram_id = ?");
        $stmt->execute([$telegram_id]);
        $user = $stmt->fetch();

        if ($user) {
            $user_id = $user['id'];
        } else {
            $stmt = $pdo->prepare("INSERT INTO users (telegram_id, first_name, auth_provider) VALUES (?, 'Telegram User', 'telegram')");
            $stmt->execute([$telegram_id]);
            $user_id = $pdo->lastInsertId();

            $stmt = $pdo->prepare("INSERT INTO user_settings (user_id) VALUES (?)");
            $stmt->execute([$user_id]);
        }

        // Create default list + welcome tasks if user has none
        $stmt = $pdo->prepare("SELECT id FROM task_lists WHERE user_id = ? LIMIT 1");
        $stmt->execute([$user_id]);
        if (!$stmt->fetch()) {
            $stmt = $pdo->prepare("INSERT INTO task_lists (user_id, name, position) VALUES (?, 'Мой список', 0)");
            $stmt->execute([$user_id]);
            createWelcomeTasks($pdo, $pdo->lastInsertId());
        }

        // Find or create the voice tasks list
        $stmt = $pdo->prepare("SELECT id FROM task_lists WHERE user_id = ? AND name = ?");
        $stmt->execute([$user_id, '🎤 Распознано']);
        $list_id = $stmt->fetchColumn();

        if (!$list_id) {
            $stmt = $pdo->prepare("INSERT INTO task_lists (user_id, name) VALUES (?, ?)");
            $stmt->execute([$user_id, '🎤 Распознано']);
            $list_id = $pdo->lastInsertId();
        }

        $stmt = $pdo->prepare("INSERT INTO tasks (list_id, text) VALUES (?, ?)");
        $stmt->execute([$list_id, $text]);

        echo json_encode([
            'success' => true,
            'id'      => $pdo->lastInsertId(),
            'text'    => $text,
            'list'    => '🎤 Распознано',
            'list_id' => $list_id
        ]);

    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== MERGE ACCOUNTS ==========

if ($method === 'mergeAccounts') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $primary_user_id = $user_id;
    $secondary_token = $input['secondary_token'] ?? '';

    if (!$secondary_token) badRequest('No secondary token');

    try {
        $stmt = $pdo->prepare("
            SELECT user_id FROM user_sessions
            WHERE session_token = ? AND expires_at > NOW()
        ");
        $stmt->execute([$secondary_token]);
        $secondary_session = $stmt->fetch();

        if (!$secondary_session) {
            echo json_encode(['error' => 'Invalid or expired secondary session']);
            exit();
        }

        $secondary_user_id = $secondary_session['user_id'];

        $stmt = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $stmt->execute([$secondary_user_id]);
        $secondary_user = $stmt->fetch();

        if (!$secondary_user) {
            echo json_encode(['error' => 'Secondary user not found']);
            exit();
        }

        $stmt = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $stmt->execute([$primary_user_id]);
        $primary_user = $stmt->fetch();

        if ($primary_user_id == $secondary_user_id) {
            echo json_encode(['error' => 'Cannot merge with same account']);
            exit();
        }

        $pdo->beginTransaction();

        // Clear unique keys from secondary user first to avoid conflicts
        $stmt = $pdo->prepare("
            UPDATE users SET telegram_id = NULL, google_id = NULL, yandex_id = NULL, vk_id = NULL
            WHERE id = ?
        ");
        $stmt->execute([$secondary_user_id]);

        // Move lists, tags, settings
        $stmt = $pdo->prepare("UPDATE task_lists SET user_id = ? WHERE user_id = ?");
        $stmt->execute([$primary_user_id, $secondary_user_id]);
        $lists_moved = $stmt->rowCount();

        $stmt = $pdo->prepare("UPDATE tags SET user_id = ? WHERE user_id = ?");
        $stmt->execute([$primary_user_id, $secondary_user_id]);
        $tags_moved = $stmt->rowCount();

        $stmt = $pdo->prepare("UPDATE user_settings SET user_id = ? WHERE user_id = ?");
        $stmt->execute([$primary_user_id, $secondary_user_id]);
        $settings_moved = $stmt->rowCount();

        // Merge fields into primary user
        $updates = [];
        $params  = [];

        $fields = ['telegram_id', 'google_id', 'yandex_id', 'vk_id'];
        foreach ($fields as $field) {
            if (!empty($secondary_user[$field])) {
                $updates[] = "$field = ?";
                $params[]  = $secondary_user[$field];
            }
        }
        if (!empty($secondary_user['email']) && empty($primary_user['email'])) {
            $updates[] = "email = ?";
            $params[]  = $secondary_user['email'];
        }
        if (!empty($secondary_user['first_name']) && empty($primary_user['first_name'])) {
            $updates[] = "first_name = ?";
            $params[]  = $secondary_user['first_name'];
        }

        if (!empty($updates)) {
            $params[] = $primary_user_id;
            $stmt = $pdo->prepare("UPDATE users SET " . implode(', ', $updates) . " WHERE id = ?");
            $stmt->execute($params);
        }

        $stmt = $pdo->prepare("DELETE FROM users WHERE id = ?");
        $stmt->execute([$secondary_user_id]);

        $stmt = $pdo->prepare("DELETE FROM user_sessions WHERE user_id = ?");
        $stmt->execute([$secondary_user_id]);

        $pdo->commit();

        echo json_encode([
            'success'       => true,
            'message'       => 'Accounts merged successfully',
            'lists_moved'   => $lists_moved,
            'tags_moved'    => $tags_moved,
            'settings_moved'=> $settings_moved
        ]);

    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== TRANSCRIBE (WHISPER) ==========

if ($method === 'transcribe') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    if (!isset($_FILES['audio']))          { echo json_encode(['error' => 'No audio file']);    exit(); }
    if (!function_exists('curl_init'))     { echo json_encode(['error' => 'CURL not installed']); exit(); }

    $audio = $_FILES['audio'];

    if ($audio['size'] < 100)              { echo json_encode(['error' => 'Audio file too small']); exit(); }
    if (!file_exists($audio['tmp_name'])) { echo json_encode(['error' => 'Temp file missing']);  exit(); }

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, 'https://api.proxyapi.ru/openai/v1/audio/transcriptions');
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, [
        'file'     => new CURLFile($audio['tmp_name'], 'audio/wav', 'audio.wav'),
        'model'    => 'whisper-1',
        'language' => 'ru'
    ]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer ' . PROXYAPI_TOKEN]);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);

    $response  = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    $data = json_decode($response, true);

    if ($http_code == 200 && isset($data['text'])) {
        echo json_encode(['success' => true, 'text' => $data['text']]);
    } elseif ($http_code == 200) {
        echo json_encode(['error' => 'Invalid response from Whisper', 'details' => $data]);
    } else {
        echo json_encode(['error' => 'Transcription failed', 'code' => $http_code, 'details' => $data]);
    }
    exit();
}

// ========== UNLINK ACCOUNT ==========

if ($method === 'unlinkAccount') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $provider = $input['provider'] ?? '';
    if (!$provider) badRequest('No provider specified');

    $columns = oauth_provider_id_columns();
    if (!isset($columns[$provider])) {
        badRequest('Invalid provider');
    }
    $field = $columns[$provider];

    try {
        $stmt = $pdo->prepare("UPDATE users SET `$field` = NULL WHERE id = ?");
        $stmt->execute([$user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== CREATE LIST ==========

if ($method === 'createList') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $name = $input['name'] ?? 'Новый список';
    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("SELECT MAX(position) FROM task_lists WHERE user_id = ?");
        $stmt->execute([$user_id]);
        $max = $stmt->fetchColumn();

        $stmt = $pdo->prepare("INSERT INTO task_lists (user_id, name, position) VALUES (?, ?, ?)");
        $stmt->execute([$user_id, $name, $max === null ? 0 : $max + 1]);

        echo json_encode(['success' => true, 'id' => $pdo->lastInsertId(), 'name' => $name]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== REORDER LISTS ==========

if ($method === 'reorderLists') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listIds = $input['listIds'] ?? [];
    if (empty($listIds)) badRequest('Missing listIds');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("UPDATE task_lists SET position = ? WHERE id = ? AND user_id = ?");
        foreach ($listIds as $position => $listId) {
            $stmt->execute([$position, $listId, $user_id]);
        }
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== DELETE LIST ==========

if ($method === 'deleteList') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listId = $input['listId'] ?? 0;
    if (!$listId) badRequest('Missing listId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("DELETE FROM task_lists WHERE id = ? AND user_id = ?");
        $stmt->execute([$listId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== GET LISTS ==========

if ($method === 'getLists') {
    $user_id       = null;
    $telegram_id   = normalize_telegram_id($input['telegram_id'] ?? 0);
    $userData      = null;

    if ($telegram_id === null) {
        $user_id = checkSession($pdo, $input);
        if ($user_id) {
            $stmt = $pdo->prepare("SELECT telegram_id, first_name, email, auth_provider, google_id, yandex_id FROM users WHERE id = ?");
            $stmt->execute([$user_id]);
            $user        = $stmt->fetch();
            $telegram_id = normalize_telegram_id($user['telegram_id'] ?? 0);
            $userData    = [
                'id'            => $user_id,
                'first_name'    => $user['first_name']    ?? '',
                'email'         => $user['email']         ?? '',
                'auth_provider' => $user['auth_provider'] ?? 'web',
                'telegram_id'   => $user['telegram_id']   ?? null,
                'google_id'     => $user['google_id']     ?? null,
                'yandex_id'     => $user['yandex_id']     ?? null
            ];
        }
    }

    if ($telegram_id === null && !$user_id) {
        echo json_encode(['lists' => [], 'user' => null, 'calendar_events' => []]);
        exit();
    }

    try {
        if ($telegram_id !== null) {
            $stmt = $pdo->prepare("SELECT id, first_name, email, auth_provider, telegram_id, google_id, yandex_id FROM users WHERE telegram_id = ?");
            $stmt->execute([$telegram_id]);
        } else {
            $stmt = $pdo->prepare("SELECT id, first_name, email, auth_provider, telegram_id, google_id, yandex_id FROM users WHERE id = ?");
            $stmt->execute([$user_id]);
        }

        $user = $stmt->fetch();
        if (!$user) {
            echo json_encode(['lists' => [], 'user' => null, 'calendar_events' => []]);
            exit();
        }

        $user_id  = $user['id'];
        $userData = [
            'id'            => $user_id,
            'first_name'    => $user['first_name']    ?? '',
            'email'         => $user['email']         ?? '',
            'auth_provider' => $user['auth_provider'] ?? 'web',
            'telegram_id'   => $user['telegram_id']   ?? null,
            'google_id'     => $user['google_id']     ?? null,
            'yandex_id'     => $user['yandex_id']     ?? null
        ];

        $stmt = $pdo->prepare("SELECT * FROM task_lists WHERE user_id = ? ORDER BY position, created_at");
        $stmt->execute([$user_id]);
        $lists = $stmt->fetchAll();

        // First-time user — create default list
        if (empty($lists)) {
            $stmt = $pdo->prepare("INSERT INTO task_lists (user_id, name, position) VALUES (?, 'Мой список', 0)");
            $stmt->execute([$user_id]);
            createWelcomeTasks($pdo, $pdo->lastInsertId());

            $stmt = $pdo->prepare("SELECT * FROM task_lists WHERE user_id = ? ORDER BY position, created_at");
            $stmt->execute([$user_id]);
            $lists = $stmt->fetchAll();
        }

        // Fetch tasks for each list
        $taskStmt = $pdo->prepare("
            SELECT t.*, GROUP_CONCAT(DISTINCT tg.name) as tags
            FROM tasks t
            LEFT JOIN task_tags tt ON t.id = tt.task_id
            LEFT JOIN tags tg ON tt.tag_id = tg.id
            WHERE t.list_id = ?
            GROUP BY t.id
            ORDER BY t.position, t.created_at DESC
        ");

        foreach ($lists as &$list) {
            $taskStmt->execute([$list['id']]);
            $tasks = $taskStmt->fetchAll();

            foreach ($tasks as &$task) {
                $task['tags']      = $task['tags'] ? explode(',', $task['tags']) : [];
                $task['completed'] = (bool)$task['completed'];
                $task['expanded']  = (bool)$task['expanded'];
            }

            $list['tasks']          = $tasks;
            $list['completed_open'] = (bool)$list['completed_open'];
        }

        $calendar_events = fetch_calendar_events_for_user($pdo, (int) $user_id);

        echo json_encode([
            'lists'             => $lists,
            'user'              => $userData,
            'calendar_events'   => $calendar_events,
        ]);

    } catch (Exception $e) {
        echo json_encode(['lists' => [], 'user' => null, 'calendar_events' => []]);
    }
    exit();
}

// ========== CALENDAR EVENTS ==========

if ($method === 'createCalendarEvent') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        badRequest('Title required');
    }

    $start_at = parse_event_datetime($input['start_at'] ?? null);
    $end_at   = parse_event_datetime($input['end_at'] ?? null);
    if (!$start_at || !$end_at) {
        badRequest('Invalid start_at or end_at');
    }
    if (strtotime($end_at) < strtotime($start_at)) {
        badRequest('end_at must be after start_at');
    }

    $description = trim((string) ($input['description'] ?? ''));
    $color       = trim((string) ($input['color'] ?? '#7BAFD4'));
    if (strlen($color) > 32) {
        $color = '#7BAFD4';
    }

    $reminder_at = parse_event_datetime($input['reminder_at'] ?? null);

    try {
        $stmt = $pdo->prepare('
            INSERT INTO calendar_events (user_id, title, description, color, start_at, end_at, reminder_at, reminder_sent)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)
        ');
        $stmt->execute([$user_id, $title, $description ?: null, $color, $start_at, $end_at, $reminder_at]);
        echo json_encode(['success' => true, 'id' => (int) $pdo->lastInsertId()]);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

if ($method === 'updateCalendarEvent') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $id = (int) ($input['id'] ?? 0);
    if (!$id) {
        badRequest('Missing id');
    }

    $stmt = $pdo->prepare('SELECT id, reminder_at FROM calendar_events WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $user_id]);
    $existing = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$existing) {
        notFound('Event not found');
    }

    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        badRequest('Title required');
    }

    $start_at = parse_event_datetime($input['start_at'] ?? null);
    $end_at   = parse_event_datetime($input['end_at'] ?? null);
    if (!$start_at || !$end_at) {
        badRequest('Invalid start_at or end_at');
    }
    if (strtotime($end_at) < strtotime($start_at)) {
        badRequest('end_at must be after start_at');
    }

    $description = trim((string) ($input['description'] ?? ''));
    $color       = trim((string) ($input['color'] ?? '#7BAFD4'));
    if (strlen($color) > 32) {
        $color = '#7BAFD4';
    }

    $reminder_at = parse_event_datetime($input['reminder_at'] ?? null);
    $oldR        = $existing['reminder_at'] ? strtotime($existing['reminder_at']) : null;
    $newR        = $reminder_at ? strtotime($reminder_at) : null;
    $resetSent   = ($oldR !== $newR) ? 1 : 0;

    try {
        if ($resetSent) {
            $stmt = $pdo->prepare('
                UPDATE calendar_events
                SET title = ?, description = ?, color = ?, start_at = ?, end_at = ?, reminder_at = ?, reminder_sent = 0
                WHERE id = ? AND user_id = ?
            ');
            $stmt->execute([$title, $description ?: null, $color, $start_at, $end_at, $reminder_at, $id, $user_id]);
        } else {
            $stmt = $pdo->prepare('
                UPDATE calendar_events
                SET title = ?, description = ?, color = ?, start_at = ?, end_at = ?, reminder_at = ?
                WHERE id = ? AND user_id = ?
            ');
            $stmt->execute([$title, $description ?: null, $color, $start_at, $end_at, $reminder_at, $id, $user_id]);
        }
        echo json_encode(['success' => true]);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

if ($method === 'deleteCalendarEvent') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $id = (int) ($input['id'] ?? 0);
    if (!$id) {
        badRequest('Missing id');
    }

    try {
        $stmt = $pdo->prepare('DELETE FROM calendar_events WHERE id = ? AND user_id = ?');
        $stmt->execute([$id, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== ADD TASK ==========

if ($method === 'addTask') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listId = $input['listId'] ?? 0;
    $text   = $input['text']   ?? '';
    if (!$listId || !$text) badRequest();

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("SELECT id FROM task_lists WHERE id = ? AND user_id = ?");
        $stmt->execute([$listId, $user_id]);
        if (!$stmt->fetch()) notFound('Access denied');

        $stmt = $pdo->prepare("INSERT INTO tasks (list_id, text) VALUES (?, ?)");
        $stmt->execute([$listId, $text]);

        echo json_encode(['success' => true, 'id' => $pdo->lastInsertId()]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== TOGGLE TASK ==========

if ($method === 'toggleTask') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskId = $input['taskId'] ?? 0;
    if (!$taskId) badRequest('Missing taskId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("
            UPDATE tasks SET completed = NOT completed
            WHERE id = ? AND list_id IN (SELECT id FROM task_lists WHERE user_id = ?)
        ");
        $stmt->execute([$taskId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== DELETE TASK ==========

if ($method === 'deleteTask') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskId = $input['taskId'] ?? 0;
    if (!$taskId) badRequest('Missing taskId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("
            DELETE FROM tasks
            WHERE id = ? AND list_id IN (SELECT id FROM task_lists WHERE user_id = ?)
        ");
        $stmt->execute([$taskId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== UPDATE TASK ==========

if ($method === 'updateTask') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskId = $input['taskId'] ?? 0;
    if (!$taskId) badRequest('Missing taskId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $updates = [];
        $params  = [];

    if (array_key_exists('text', $input)) {
        $updates[] = "text = ?";
        $params[] = $input['text'];
    }
    
    if (array_key_exists('deadline', $input)) {
        $updates[] = "deadline = ?";
        $params[] = $input['deadline'] ?: null;
    }
    
    if (array_key_exists('notes', $input)) {
        $updates[] = "notes = ?";
        $params[] = $input['notes'];
    }
    
    if (array_key_exists('expanded', $input)) {
        $updates[] = "expanded = ?";
        $params[] = $input['expanded'] ? 1 : 0;
    }
    
    if (array_key_exists('reminder', $input)) {
        $updates[] = "reminder = ?";
        $params[] = $input['reminder'] ?: null;
    }

        if (!empty($updates)) {
            $params[] = $taskId;
            $params[] = $user_id;
            $stmt = $pdo->prepare("
                UPDATE tasks SET " . implode(', ', $updates) . "
                WHERE id = ? AND list_id IN (SELECT id FROM task_lists WHERE user_id = ?)
            ");
            $stmt->execute($params);
        }

        // Sync reminders table
        if (isset($input['reminder'])) {
            $reminder = $input['reminder'] ? date('Y-m-d H:i:s', strtotime($input['reminder'])) : null;

            $stmt = $pdo->prepare("DELETE FROM reminders WHERE task_id = ?");
            $stmt->execute([$taskId]);

            if ($reminder) {
                $stmt = $pdo->prepare("SELECT text FROM tasks WHERE id = ?");
                $stmt->execute([$taskId]);
                $taskText = $stmt->fetchColumn();

                $stmt = $pdo->prepare("
                    INSERT INTO reminders (user_id, task_id, remind_at, reminder_text, status)
                    VALUES (?, ?, ?, ?, 'pending')
                ");
                $stmt->execute([$user_id, $taskId, $reminder, $taskText]);
            }
        }

        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== CLEAR COMPLETED ==========

if ($method === 'clearCompleted') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listId = $input['listId'] ?? 0;
    if (!$listId) badRequest('Missing listId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("
            DELETE FROM tasks
            WHERE list_id = ? AND completed = 1
            AND list_id IN (SELECT id FROM task_lists WHERE user_id = ?)
        ");
        $stmt->execute([$listId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== ADD TAG ==========

if ($method === 'addTag') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskId  = $input['taskId']  ?? 0;
    $tagName = $input['tagName'] ?? '';
    if (!$taskId || !$tagName) badRequest();

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("
            INSERT INTO tags (user_id, name) VALUES (?, ?)
            ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
        ");
        $stmt->execute([$user_id, $tagName]);
        $tagId = $pdo->lastInsertId();

        $stmt = $pdo->prepare("INSERT IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)");
        $stmt->execute([$taskId, $tagId]);

        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== REMOVE TAG ==========

if ($method === 'removeTag') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskId  = $input['taskId']  ?? 0;
    $tagName = $input['tagName'] ?? '';
    if (!$taskId || !$tagName) badRequest();

    try {
        $stmt = $pdo->prepare("
            DELETE tt FROM task_tags tt
            JOIN tags tg ON tt.tag_id = tg.id
            WHERE tt.task_id = ? AND tg.name = ? AND tg.user_id = ?
        ");
        $stmt->execute([$taskId, $tagName, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== GET SETTINGS ==========

if ($method === 'getSettings') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) { echo json_encode(['theme' => 'linen']); exit(); }

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) { echo json_encode(['theme' => 'linen']); exit(); }
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("SELECT * FROM user_settings WHERE user_id = ?");
        $stmt->execute([$user_id]);
        $settings = $stmt->fetch() ?: ['theme' => 'linen'];
        echo json_encode($settings);
    } catch (Exception $e) {
        echo json_encode(['theme' => 'linen']);
    }
    exit();
}

// ========== UPDATE SETTINGS ==========

if ($method === 'updateSettings') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        // Upsert settings row
        $stmt = $pdo->prepare("INSERT IGNORE INTO user_settings (user_id) VALUES (?)");
        $stmt->execute([$user_id]);

        if (isset($input['theme'])) {
            $stmt = $pdo->prepare("UPDATE user_settings SET theme = ? WHERE user_id = ?");
            $stmt->execute([$input['theme'], $user_id]);
        }

        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== MOVE TASKS ==========

if ($method === 'moveTasks') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $taskIds      = $input['taskIds']      ?? [];
    $targetListId = $input['targetListId'] ?? 0;
    if (empty($taskIds) || !$targetListId) badRequest();

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("SELECT id FROM task_lists WHERE id = ? AND user_id = ?");
        $stmt->execute([$targetListId, $user_id]);
        if (!$stmt->fetch()) notFound('Target list not found');

        $placeholders = implode(',', array_fill(0, count($taskIds), '?'));
        $params       = array_merge([$targetListId], $taskIds, [$user_id]);

        $stmt = $pdo->prepare("
            UPDATE tasks SET list_id = ?
            WHERE id IN ($placeholders)
            AND list_id IN (SELECT id FROM task_lists WHERE user_id = ?)
        ");
        $stmt->execute($params);

        echo json_encode(['success' => true, 'moved' => count($taskIds)]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== TOGGLE COMPLETED OPEN ==========

if ($method === 'toggleCompletedOpen') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listId = $input['listId'] ?? 0;
    $open   = $input['open']   ?? false;
    if (!$listId) badRequest('Missing listId');

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("UPDATE task_lists SET completed_open = ? WHERE id = ? AND user_id = ?");
        $stmt->execute([$open ? 1 : 0, $listId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== RENAME LIST ==========

if ($method === 'renameList') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $listId = $input['listId'] ?? 0;
    $name   = $input['name']   ?? '';
    $color  = $input['color']  ?? null;
    if (!$listId || !$name) badRequest();

    $user = resolveUser($pdo, $user_id, $input['telegram_id'] ?? 0);
    if (!$user) notFound();
    $user_id = $user['id'];

    try {
        $stmt = $pdo->prepare("UPDATE task_lists SET name = ?, color = ? WHERE id = ? AND user_id = ?");
        $stmt->execute([$name, $color, $listId, $user_id]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}
// ========== LOGIN WITH CODE ==========

if ($method === 'loginWithCode') {
    $code = $input['code'] ?? '';
    if (!$code) { echo json_encode(['error' => 'No code']); exit(); }

    try {
        $stmt = $pdo->prepare("SELECT * FROM auth_codes WHERE code = ? AND expires_at > NOW()");
        $stmt->execute([$code]);
        $auth = $stmt->fetch();

        if (!$auth || !$auth['user_id']) {
            echo json_encode(['error' => 'Invalid or expired code']);
            exit();
        }

        $user_id = $auth['user_id'];
        $token   = bin2hex(random_bytes(32));
        $expires = date('Y-m-d H:i:s', strtotime('+30 days'));

        $stmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (?, ?, ?)");
        $stmt->execute([$user_id, $token, $expires]);

        $stmt = $pdo->prepare("SELECT first_name FROM users WHERE id = ?");
        $stmt->execute([$user_id]);
        $user = $stmt->fetch();

        echo json_encode(['success' => true, 'token' => $token, 'name' => $user['first_name'] ?? '']);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit();
}

// ========== PUSH SUBSCRIPTIONS ==========

if ($method === 'savePushSubscription') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $rawSub = $input['subscription'] ?? ($_POST['subscription'] ?? '');
    $sub    = is_string($rawSub) ? json_decode($rawSub, true) : (is_array($rawSub) ? $rawSub : null);
    if (!$sub || !isset($sub['endpoint'])) {
        echo json_encode(['error' => 'Invalid subscription']);
        exit();
    }
    $keys  = $sub['keys'] ?? [];
    $stmt  = $pdo->prepare("
        INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth)
    ");
    $stmt->execute([$user_id, $sub['endpoint'], $keys['p256dh'] ?? '', $keys['auth'] ?? '']);
    echo json_encode(['ok' => true]);
    exit();
}

if ($method === 'deletePushSubscription') {
    $user_id = checkSession($pdo, $input);
    if (!$user_id) unauthorized();

    $endpoint = $input['endpoint'] ?? ($_POST['endpoint'] ?? '');
    $stmt     = $pdo->prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?');
    $stmt->execute([$user_id, $endpoint]);
    echo json_encode(['ok' => true]);
    exit();
}

// ========== METHOD NOT FOUND ==========

http_response_code(404);
echo json_encode(['error' => 'Method not found: ' . $method]);
?>