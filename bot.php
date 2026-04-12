<?php
// bot.php
require_once 'config.php';

$token   = BOT_TOKEN;
$content = file_get_contents('php://input');
$update  = json_decode($content, true);

if (!$update) exit;

// ==================== HELPERS ====================

function sendMessage($chat_id, $text, $keyboard = null) {
    global $token;

    $data = [
        'chat_id'    => $chat_id,
        'text'       => $text,
        'parse_mode' => 'HTML'
    ];

    if ($keyboard) {
        $data['reply_markup'] = json_encode($keyboard);
    }

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, "https://api.telegram.org/bot{$token}/sendMessage");
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $data);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    $response  = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    return $http_code == 200;
}

function recognizeSpeech($file_path) {
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, 'https://api.proxyapi.ru/openai/v1/audio/transcriptions');
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, [
        'file'     => new CURLFile($file_path, 'audio/ogg', 'voice.ogg'),
        'model'    => 'whisper-1',
        'language' => 'ru'
    ]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Authorization: Bearer ' . PROXYAPI_TOKEN
    ]);

    $response  = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($http_code == 200) {
        $data = json_decode($response, true);
        return $data['text'] ?? null;
    }
    return null;
}

function createTask($telegram_id, $text, $source = 'голосовое') {
    $prefix    = $source === 'голосовое' ? '🎤 ' : '📝 ';
    $task_text = $prefix . $text;

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, 'https://askraft.ru/api.php?method=bot_add_task');
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
        'telegram_id' => $telegram_id,
        'text'        => $task_text
    ]));
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);

    $response = curl_exec($ch);
    curl_close($ch);

    return json_decode($response, true);
}

// ==================== MESSAGES ====================

if (isset($update['message'])) {
    $message  = $update['message'];
    $chat_id  = $message['chat']['id'];
    $text     = $message['text'] ?? '';
    $username = $message['from']['first_name'] ?? 'друг';

    // /getcode
    if ($text === '/getcode') {
        $telegram_id = $message['from']['id'];

        $stmt = $pdo->prepare("SELECT id FROM users WHERE telegram_id = ?");
        $stmt->execute([$telegram_id]);
        $user = $stmt->fetch();

        if (!$user) {
            $stmt = $pdo->prepare("INSERT INTO users (telegram_id, first_name) VALUES (?, ?)");
            $stmt->execute([$telegram_id, $message['from']['first_name'] ?? '']);
            $user_id = $pdo->lastInsertId();
        } else {
            $user_id = $user['id'];
        }

        $code    = strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $expires = date('Y-m-d H:i:s', strtotime('+10 minutes'));

        $stmt = $pdo->prepare("INSERT INTO auth_codes (code, user_id, expires_at) VALUES (?, ?, ?)");
        $stmt->execute([$code, $user_id, $expires]);

        sendMessage($chat_id, "🔑 Твой код: <b>$code</b>\nВведи его в приложении в течение 10 минут.");
    }

    // /start (no params)
    elseif ($text === '/start') {
        $keyboard = [
            'inline_keyboard' => [
                [['text' => '📋 Открыть Mini Todo', 'web_app' => ['url' => 'https://askraft.ru/']]],
                [
                    ['text' => '🎤 Голосовое', 'callback_data' => 'voice_help'],
                    ['text' => '📝 Текстовое', 'callback_data' => 'text_help']
                ]
            ]
        ];

        sendMessage($chat_id,
            "👋 Привет, $username!\n\n" .
            "📋 Нажми кнопку, чтобы открыть приложение\n" .
            "🎤 Отправь голосовое — я создам задачу\n" .
            "📝 Или просто напиши текст — тоже создам задачу!",
            $keyboard
        );
    }

    // /start merge_XXX (account linking)
    elseif (strpos($text, '/start merge_') === 0) {
        $merge_state = substr($text, 13);
        $telegram_id = $message['from']['id'];

        $code    = strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
        $expires = date('Y-m-d H:i:s', strtotime('+5 minutes'));

        try {
            $stmt = $pdo->prepare("DELETE FROM auth_codes WHERE telegram_id = ?");
            $stmt->execute([$telegram_id]);

            $stmt = $pdo->prepare("INSERT INTO auth_codes (code, telegram_id, state, expires_at) VALUES (?, ?, ?, ?)");
            $stmt->execute([$code, $telegram_id, $merge_state, $expires]);
        } catch (Exception $e) {
            error_log("bot.php merge error: " . $e->getMessage());
        }

        sendMessage($chat_id,
            "🔐 Подтверждение объединения аккаунтов\n\n" .
            "👋 Привет, $username!\n\n" .
            "Ты хочешь объединить этот Telegram аккаунт с другим аккаунтом в Mini Todo.\n\n" .
            "🔑 Твой код подтверждения: <b>$code</b>\n\n" .
            "⏳ Код действителен 5 минут.\n\n" .
            "Вернись в браузер и введи этот код в открывшемся окне."
        );
    }

    // Plain text → create task
    elseif ($text && $text[0] !== '/') {
        sendMessage($chat_id, "📝 Создаю задачу: \"$text\"");

        $result = createTask($message['from']['id'], $text, 'текст');

        if ($result && !empty($result['success'])) {
            sendMessage($chat_id,
                "✅ Задача создана из текста!\n\n" .
                "📌 <b>" . htmlspecialchars($text) . "</b>\n\n" .
                "🔗 Открыть в приложении: https://askraft.ru/"
            );
        } else {
            sendMessage($chat_id, "❌ Не удалось создать задачу. Ошибка API.");
        }
    }

    // Voice message
    elseif (isset($message['voice'])) {
        $file_id = $message['voice']['file_id'];

        sendMessage($chat_id, "🎤 Распознаю голосовое...");

        $file_info = json_decode(file_get_contents(
            "https://api.telegram.org/bot{$token}/getFile?file_id={$file_id}"
        ), true);

        if ($file_info['ok']) {
            $file_path  = $file_info['result']['file_path'];
            $local_file = tempnam(sys_get_temp_dir(), 'voice') . '.ogg';
            file_put_contents($local_file, file_get_contents(
                "https://api.telegram.org/file/bot{$token}/{$file_path}"
            ));

            $recognized_text = recognizeSpeech($local_file);
            unlink($local_file);

            if ($recognized_text) {
                sendMessage($chat_id, "🎤 Распознано: \"$recognized_text\"");

                $result = createTask($message['from']['id'], $recognized_text, 'голосовое');

                if ($result && !empty($result['success'])) {
                    sendMessage($chat_id,
                        "✅ Задача создана из голосового!\n\n" .
                        "📌 <b>" . htmlspecialchars($recognized_text) . "</b>\n\n" .
                        "🔗 Открыть в приложении: https://askraft.ru/"
                    );
                } else {
                    sendMessage($chat_id, "❌ Не удалось создать задачу.");
                }
            } else {
                sendMessage($chat_id, "❌ Не удалось распознать речь.");
            }
        }
    }
}

// ==================== CALLBACKS ====================

if (isset($update['callback_query'])) {
    $callback = $update['callback_query'];
    $chat_id  = $callback['message']['chat']['id'];
    $data     = $callback['data'];

    if ($data === 'voice_help') {
        sendMessage($chat_id,
            "🎤 <b>Голосовые сообщения:</b>\n\n" .
            "1. Нажми на микрофон 🎤\n" .
            "2. Скажи задачу\n" .
            "3. Отправь\n\n" .
            "✨ Я создам задачу со значком 🎤"
        );
    } elseif ($data === 'text_help') {
        sendMessage($chat_id,
            "📝 <b>Текстовые сообщения:</b>\n\n" .
            "Просто напиши любую задачу, например:\n" .
            "• Купить молоко\n" .
            "• Позвонить маме\n" .
            "• Сделать отчет\n\n" .
            "✨ Я создам задачу со значком 📝"
        );
    }
}
?>