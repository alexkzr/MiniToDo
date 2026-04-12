<?php
// auth.php - ПОЛНАЯ РАБОЧАЯ ВЕРСИЯ С СОХРАНЕНИЕМ ПРОВАЙДЕРА
require_once 'config.php';
// Функция входа
// Функция входа
function loginUser($userId, $userName, $provider = 'web') {
    global $pdo;
    
    try {
        $sessionToken = bin2hex(random_bytes(32));
        $expires = date('Y-m-d H:i:s', strtotime('+30 days'));
        
        $stmt = $pdo->prepare("DELETE FROM user_sessions WHERE user_id = ? AND expires_at < NOW()");
        $stmt->execute([$userId]);

        $stmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (?, ?, ?)");
        $stmt->execute([$userId, $sessionToken, $expires]);
        
        // Обновляем провайдера при каждом входе
        $stmt = $pdo->prepare("UPDATE users SET auth_provider = ? WHERE id = ?");
        $stmt->execute([$provider, $userId]);
        
        // Куки для всего домена
        setcookie('session_token', $sessionToken, [
            'expires' => time() + 86400 * 30,
            'path' => '/',
            'domain' => 'askraft.ru',
            'secure' => true,
            'httponly' => false,
            'samesite' => 'Lax'
        ]);
        
        setcookie('user_name', urlencode($userName), [
            'expires' => time() + 86400 * 30,
            'path' => '/',
            'domain' => 'askraft.ru',
            'secure' => true,
            'httponly' => false,
            'samesite' => 'Lax'
        ]);
        
        $_SESSION['user_id'] = $userId;
        $_SESSION['user_name'] = $userName;
        
    } catch (Exception $e) {
        error_log("Login error: " . $e->getMessage());
    }
}

$provider = $_GET['provider'] ?? '';

// ========== TELEGRAM ==========
if ($provider === 'telegram') {
    
    $auth_data = $_GET;
    $bot_token = BOT_TOKEN;
    
    $check_hash = $auth_data['hash'];
    unset($auth_data['hash']);
    
    // Сортируем массив
    $data_check_arr = [];
    foreach ($auth_data as $key => $value) {
        if ($key !== 'provider') { // provider не участвует в подписи
            $data_check_arr[] = $key . '=' . $value;
        }
    }
    sort($data_check_arr);
    $data_check_string = implode("\n", $data_check_arr);
    
    // Создаем секретный ключ
    $secret_key = hash('sha256', $bot_token, true);
    $hash = hash_hmac('sha256', $data_check_string, $secret_key);
    
    // ВРЕМЕННО: пропускаем всех для теста
    if (hash_equals($hash, $check_hash)) {
        
        $telegram_id = $auth_data['id'];
        $first_name = $auth_data['first_name'] ?? '';
        
        // Ищем пользователя
        $stmt = $pdo->prepare("SELECT id FROM users WHERE telegram_id = ?");
        $stmt->execute([$telegram_id]);
        $user = $stmt->fetch();
        
        if (!$user) {
            $stmt = $pdo->prepare("INSERT INTO users (telegram_id, first_name, auth_provider) VALUES (?, ?, 'telegram')");
            $stmt->execute([$telegram_id, $first_name]);
            $user_id = $pdo->lastInsertId();
        } else {
            $user_id = $user['id'];
        }
        
        // Создаем сессию (очищаем старые сессии этого пользователя, чтобы не копились строки)
        $sessionToken = bin2hex(random_bytes(32));
        $expires = date('Y-m-d H:i:s', strtotime('+30 days'));

        $stmt = $pdo->prepare("DELETE FROM user_sessions WHERE user_id = ?");
        $stmt->execute([$user_id]);

        $stmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (?, ?, ?)");
        $stmt->execute([$user_id, $sessionToken, $expires]);
        
        // Устанавливаем куки
        setcookie('session_token', $sessionToken, [
            'expires' => time() + 86400 * 30,
            'path' => '/',
            'domain' => 'askraft.ru',
            'secure' => true,
            'httponly' => false,
            'samesite' => 'Lax'
        ]);
        
        setcookie('user_name', urlencode($first_name), [
            'expires' => time() + 86400 * 30,
            'path' => '/',
            'domain' => 'askraft.ru',
            'secure' => true,
            'httponly' => false,
            'samesite' => 'Lax'
        ]);
        
        
        header('Location: https://askraft.ru/');
        exit;
        
    } else {
        die('Ошибка аутентификации Telegram');
    }
}

// ========== GOOGLE ==========
// ========== GOOGLE ==========
if ($provider === 'google') {
    if (!isset($_GET['code'])) {
        // Сохраняем merge параметр в URL
        $merge_param = isset($_GET['merge']) ? '&merge=1' : '';
        
        $auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" . http_build_query([
            'client_id' => GOOGLE_CLIENT_ID,
            'redirect_uri' => 'https://askraft.ru/auth.php?provider=google' . $merge_param,
            'response_type' => 'code',
            'scope' => 'email profile',
            'access_type' => 'online'
        ]);
        header('Location: ' . $auth_url);
        exit;
    } else {
        // Проверяем, был ли это merge запрос
        $is_merge = isset($_GET['merge']) && $_GET['merge'] == 1;
        
        $code = $_GET['code'];
        
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, 'https://oauth2.googleapis.com/token');
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query([
            'code' => $code,
            'client_id' => GOOGLE_CLIENT_ID,
            'client_secret' => GOOGLE_CLIENT_SECRET,
            'redirect_uri' => 'https://askraft.ru/auth.php?provider=google' . ($is_merge ? '&merge=1' : ''),
            'grant_type' => 'authorization_code'
        ]));
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        $response = curl_exec($ch);
        curl_close($ch);
        
        $token_data = json_decode($response, true);
        
        if (isset($token_data['access_token'])) {
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, 'https://www.googleapis.com/oauth2/v3/userinfo');
            curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer ' . $token_data['access_token']]);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            $userinfo = json_decode(curl_exec($ch), true);
            curl_close($ch);
            
            $google_id = $userinfo['sub'];
            $email = $userinfo['email'];
            $name = $userinfo['name'] ?? $userinfo['given_name'] ?? '';
            
            $stmt = $pdo->prepare("SELECT * FROM users WHERE google_id = ? OR email = ?");
            $stmt->execute([$google_id, $email]);
            $user = $stmt->fetch();
            
            if (!$user) {
                $stmt = $pdo->prepare("INSERT INTO users (google_id, email, first_name, auth_provider) VALUES (?, ?, ?, 'google')");
                $stmt->execute([$google_id, $email, $name]);
                $user_id = $pdo->lastInsertId();
            } else {
                $user_id = $user['id'];
                if (empty($user['google_id'])) {
                    $stmt = $pdo->prepare("UPDATE users SET google_id = ? WHERE id = ?");
                    $stmt->execute([$google_id, $user_id]);
                }
            }
            
            // Проверяем merge
            if ($is_merge) {
                // Создаем НОВУЮ сессию для второго аккаунта
                $sessionToken = bin2hex(random_bytes(32));
                $expires = date('Y-m-d H:i:s', strtotime('+30 days'));
                
                $stmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (?, ?, ?)");
                $stmt->execute([$user_id, $sessionToken, $expires]);
                
                ?>
                <script>
                    console.log('Google merge: sending new token');
                    if (window.opener) {
                        window.opener.postMessage({ 
                            type: 'auth-success', 
                            token: '<?php echo $sessionToken; ?>' 
                        }, '*');
                        setTimeout(() => window.close(), 1000);
                    } else {
                        window.location.href = 'https://askraft.ru/';
                    }
                </script>
                <?php
                exit;
            }
            
            // Обычный вход
            loginUser($user_id, $name, 'google');
            header('Location: https://askraft.ru/');
            exit;
        } else {
            die('Ошибка получения токена Google');
        }
    }
}

// ========== ЯНДЕКС ==========
// ========== ЯНДЕКС ==========
if ($provider === 'yandex') {
    if (!isset($_GET['code'])) {
        // Сохраняем merge параметр в URL
        $merge_param = isset($_GET['merge']) ? '&merge=1' : '';
        
        $auth_url = "https://oauth.yandex.ru/authorize?" . http_build_query([
            'response_type' => 'code',
            'client_id' => YANDEX_CLIENT_ID,
            'redirect_uri' => 'https://askraft.ru/auth.php?provider=yandex' . $merge_param
        ]);
        header('Location: ' . $auth_url);
        exit;
    } else {
        // Проверяем, был ли это merge запрос
        $is_merge = isset($_GET['merge']) && $_GET['merge'] == 1;
        
        $code = $_GET['code'];
        
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, 'https://oauth.yandex.ru/token');
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query([
            'grant_type' => 'authorization_code',
            'code' => $code,
            'client_id' => YANDEX_CLIENT_ID,
            'client_secret' => YANDEX_CLIENT_SECRET
        ]));
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        $response = curl_exec($ch);
        curl_close($ch);
        
        $token_data = json_decode($response, true);
        
        if (isset($token_data['access_token'])) {
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, 'https://login.yandex.ru/info?format=json');
            curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: OAuth ' . $token_data['access_token']]);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            $userinfo = json_decode(curl_exec($ch), true);
            curl_close($ch);
            
            $yandex_id = $userinfo['id'];
            $email = $userinfo['default_email'] ?? '';
            $name = $userinfo['real_name'] ?? $userinfo['display_name'] ?? '';
            
            $stmt = $pdo->prepare("SELECT * FROM users WHERE yandex_id = ? OR email = ?");
            $stmt->execute([$yandex_id, $email]);
            $user = $stmt->fetch();
            
            if (!$user) {
                $stmt = $pdo->prepare("INSERT INTO users (yandex_id, email, first_name, auth_provider) VALUES (?, ?, ?, 'yandex')");
                $stmt->execute([$yandex_id, $email, $name]);
                $user_id = $pdo->lastInsertId();
            } else {
                $user_id = $user['id'];
                if (empty($user['yandex_id'])) {
                    $stmt = $pdo->prepare("UPDATE users SET yandex_id = ? WHERE id = ?");
                    $stmt->execute([$yandex_id, $user_id]);
                }
            }
            
            // Проверяем merge
            if ($is_merge) {
                // Создаем НОВУЮ сессию для второго аккаунта
                $sessionToken = bin2hex(random_bytes(32));
                $expires = date('Y-m-d H:i:s', strtotime('+30 days'));
                
                $stmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (?, ?, ?)");
                $stmt->execute([$user_id, $sessionToken, $expires]);
                
                // Логируем
                file_put_contents(__DIR__ . '/auth_debug.log', 
                    date('Y-m-d H:i:s') . " - YANDEX MERGE: created NEW session token: $sessionToken for user_id: $user_id\n", 
                    FILE_APPEND);
                
                ?>
                <script>
                    console.log('Yandex merge: sending new token');
                    if (window.opener) {
                        window.opener.postMessage({ 
                            type: 'auth-success', 
                            token: '<?php echo $sessionToken; ?>' 
                        }, '*');
                        setTimeout(() => window.close(), 1000);
                    } else {
                        window.location.href = 'https://askraft.ru/';
                    }
                </script>
                <?php
                exit;
            }
            
            // Обычный вход
            loginUser($user_id, $name, 'yandex');
            header('Location: https://askraft.ru/');
            exit;
        } else {
            die('Ошибка получения токена Яндекса');
        }
    }
}

// Если провайдер не указан
header('Location: https://askraft.ru/');
exit;
?>