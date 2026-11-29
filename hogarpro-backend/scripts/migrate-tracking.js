import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export async function migrateTracking(db) {
 await db.query(`CREATE TABLE IF NOT EXISTS request_tracking (
  request_id INT UNSIGNED NOT NULL PRIMARY KEY,
  destination_lat DOUBLE NOT NULL,
  destination_lng DOUBLE NOT NULL,
  live_lat DOUBLE NULL,
  live_lng DOUBLE NULL,
  live_accuracy DOUBLE NULL,
  live_updated_at DATETIME(3) NULL,
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const pool = makePool();
 try {
  await migrateTracking(pool);
  console.log('Esquema de seguimiento preparado.');
 } finally {
  await pool.end();
 }
}
