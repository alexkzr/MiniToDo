<?php
// config.php
session_start();

// ========== LOAD .env ==========
$env_file = __DIR__ . '/.env';
if (!file_exists($env_file)) {
    die('.env file not found');
}

foreach (file($env_file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) continue;
    [$key, $value] = explode('=', $line, 2);
    $_ENV[trim($key)] = trim($value);
}

// ========== CONSTANTS ==========
define('DB_HOST',             $_ENV['DB_HOST']);
define('DB_NAME',             $_ENV['DB_NAME']);
define('DB_USER',             $_ENV['DB_USER']);
define('DB_PASS',             $_ENV['DB_PASS']);

define('BOT_TOKEN',           $_ENV['BOT_TOKEN']);
define('BOT_USERNAME',        $_ENV['BOT_USERNAME']);

define('GOOGLE_CLIENT_ID',    $_ENV['GOOGLE_CLIENT_ID']);
define('GOOGLE_CLIENT_SECRET',$_ENV['GOOGLE_CLIENT_SECRET']);

define('YANDEX_CLIENT_ID',    $_ENV['YANDEX_CLIENT_ID']);
define('YANDEX_CLIENT_SECRET',$_ENV['YANDEX_CLIENT_SECRET']);

define('PROXYAPI_TOKEN',      $_ENV['PROXYAPI_TOKEN']);

define('VAPID_PUBLIC_KEY', $_ENV['VAPID_PUBLIC_KEY'] ?? '');
define('VAPID_PRIVATE_KEY', $_ENV['VAPID_PRIVATE_KEY'] ?? '');
// ========== DATABASE ==========
try {
    $pdo = new PDO(
        "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=utf8mb4",
        DB_USER,
        DB_PASS,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false
        ]
    );
} catch (PDOException $e) {
    die("Connection failed: " . $e->getMessage());
}

// ========== HELPERS ==========

function checkTelegramAuthorization($auth_data) {
    if (time() - $auth_data['auth_date'] > 86400) return false;

    $check_hash = $auth_data['hash'];
    unset($auth_data['hash']);

    $data_check_arr = [];
    foreach ($auth_data as $key => $value) {
        $data_check_arr[] = $key . '=' . $value;
    }
    sort($data_check_arr);

    $secret_key = hash('sha256', BOT_TOKEN, true);
    $hash = hash_hmac('sha256', implode("\n", $data_check_arr), $secret_key);

    return hash_equals($hash, $check_hash);
}

function createUserSession($user_id, $pdo) {
    $token   = bin2hex(random_bytes(32));
    $expires = date('Y-m-d H:i:s', strtotime('+30 days'));

    $stmt = $pdo->prepare("
        INSERT INTO user_sessions (user_id, session_token, ip_address, user_agent, expires_at)
        VALUES (?, ?, ?, ?, ?)
    ");
    $stmt->execute([
        $user_id,
        $token,
        $_SERVER['REMOTE_ADDR']     ?? null,
        $_SERVER['HTTP_USER_AGENT'] ?? null,
        $expires
    ]);

    return $token;
}

function getCurrentUser($pdo) {
    if (!isset($_COOKIE['session_token'])) return null;

    $stmt = $pdo->prepare("
        SELECT u.* FROM users u
        JOIN user_sessions s ON u.id = s.user_id
        WHERE s.session_token = ? AND s.expires_at > NOW()
    ");
    $stmt->execute([$_COOKIE['session_token']]);

    return $stmt->fetch();
}