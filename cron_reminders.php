<?php
// cron_reminders.php - запускать каждую минуту через cron
require_once 'config.php';

// Находим все напоминания, которые пора отправить
$stmt = $pdo->prepare("
    SELECT r.*, u.telegram_id, t.text as task_text, tl.name as list_name
    FROM reminders r
    JOIN users u ON r.user_id = u.id
    JOIN tasks t ON r.task_id = t.id
    JOIN task_lists tl ON t.list_id = tl.id
    WHERE r.remind_at <= NOW() 
      AND r.status = 'pending'
      AND u.telegram_id IS NOT NULL
    LIMIT 50
");
$stmt->execute();
$reminders = $stmt->fetchAll();

foreach ($reminders as $reminder) {
    // Отправляем сообщение в Telegram
    $message = "⏰ *Напоминание о задаче*\n\n";
    $message .= "📌 *" . htmlspecialchars($reminder['task_text']) . "*\n";
    $message .= "📋 Список: " . htmlspecialchars($reminder['list_name']) . "\n";
    $message .= "\n🔗 [Открыть в приложении](https://askraft.ru/)";
    
    $sent = sendTelegramMessage($reminder['telegram_id'], $message);
    
    // Обновляем статус
    $status = $sent ? 'sent' : 'failed';
    $stmt = $pdo->prepare("UPDATE reminders SET status = ? WHERE id = ?");
    $stmt->execute([$status, $reminder['id']]);
}

function sendTelegramMessage($chat_id, $message) {
    $token = BOT_TOKEN;
    $url = "https://api.telegram.org/bot{$token}/sendMessage";
    
    $data = [
        'chat_id' => $chat_id,
        'text' => $message,
        'parse_mode' => 'Markdown',
        'disable_web_page_preview' => true
    ];
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $data);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    $response = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    return $http_code == 200;
}