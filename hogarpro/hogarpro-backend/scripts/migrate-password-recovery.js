import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export async function migratePasswordRecovery(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS password_resets (
    user_id INT UNSIGNED PRIMARY KEY,
    nonce CHAR(32) NOT NULL,
    code_mac CHAR(64) NULL,
    expires_at DATETIME NOT NULL,
    sent_at DATETIME NOT NULL,
    window_start DATETIME NOT NULL,
    sends TINYINT UNSIGNED NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = makePool();
  try { await migratePasswordRecovery(pool); console.log('Esquema de recuperación preparado.'); }
  finally { await pool.end(); }
}
