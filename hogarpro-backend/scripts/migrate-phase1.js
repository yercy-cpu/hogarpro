import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

async function ensureIndex(db, table, indexName, ddl) {
 const [rows] = await db.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [indexName]);
 if (!rows.length) {
  await db.query(`ALTER TABLE \`${table}\` ADD INDEX \`${indexName}\` ${ddl}`);
 }
}

async function ensureUniquePhoneIndex(db) {
 const [rows] = await db.query("SHOW INDEX FROM users WHERE Column_name = 'phone' AND Non_unique = 0");
 if (rows.length) return;
 await db.query(`
  DELETE u1 FROM users u1
  JOIN users u2 ON u1.phone = u2.phone AND u1.id <> u2.id
  WHERE u1.email_verified = 0
    AND (u2.email_verified = 1 OR u1.id < u2.id)
 `);
 await db.query('ALTER TABLE users ADD UNIQUE INDEX uq_users_phone (phone)');
}

/**
 * Aplica las tablas nuevas del Primer Avance (password_resets, notifications, request_messages),
 * unifica collation utf8mb4_unicode_ci en tablas nuevas/existentes y añade índices de paginación.
 */
export async function migratePhase1(db) {
 await db.query(`CREATE TABLE IF NOT EXISTS password_resets (
  user_id INT UNSIGNED PRIMARY KEY,
  nonce CHAR(32) NOT NULL,
  code_mac CHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  sent_at DATETIME NOT NULL,
  window_start DATETIME NOT NULL,
  sends TINYINT UNSIGNED NOT NULL DEFAULT 1,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_resets_expires (expires_at)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

 await db.query(`CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  request_id INT UNSIGNED NULL,
  kind ENUM('request','quote','status','review','message','credential','incident','system') NOT NULL DEFAULT 'system',
  title VARCHAR(140) NOT NULL,
  body VARCHAR(400) NOT NULL,
  link VARCHAR(255) NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  INDEX idx_notifications_user_read (user_id, is_read, id),
  INDEX idx_notifications_user_created (user_id, created_at)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

 await db.query(`CREATE TABLE IF NOT EXISTS request_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  body VARCHAR(1000) NOT NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id),
  INDEX idx_messages_request (request_id, id),
  INDEX idx_messages_unread (request_id, sender_id, read_at)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

 await ensureIndex(db, 'users', 'idx_users_role_verified_district', '(role, email_verified, district)');
 await ensureIndex(db, 'professional_profiles', 'idx_pro_available_exp', '(available, experience_years)');
 await ensureIndex(db, 'requests', 'idx_requests_client_status', '(client_id, status, created_at, id)');
 await ensureIndex(db, 'requests', 'idx_requests_status_created', '(status, created_at)');
 await ensureUniquePhoneIndex(db);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const pool = makePool();
 try {
  await migratePhase1(pool);
  console.log('Migración de Fase 1 (tablas RF-03, RF-05, RF-13 e índices) aplicada correctamente.');
 } finally {
  await pool.end();
 }
}
