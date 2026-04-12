-- Запусти один раз на сервере БД Mini Todo (MySQL/MariaDB).
CREATE TABLE IF NOT EXISTS calendar_events (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    title VARCHAR(500) NOT NULL,
    description TEXT NULL,
    color VARCHAR(32) NOT NULL DEFAULT '#7BAFD4',
    start_at DATETIME NOT NULL,
    end_at DATETIME NOT NULL,
    reminder_at DATETIME NULL DEFAULT NULL,
    reminder_sent TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_cal_ev_user_start (user_id, start_at),
    KEY idx_cal_ev_user_remind (user_id, reminder_at, reminder_sent),
    CONSTRAINT fk_cal_ev_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
