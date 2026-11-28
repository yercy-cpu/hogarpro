export async function migrateNotificationReads(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS request_notification_reads (
    user_id INT UNSIGNED NOT NULL,
    event_id INT UNSIGNED NOT NULL,
    read_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, event_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES request_events(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
}

