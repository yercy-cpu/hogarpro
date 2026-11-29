import {pathToFileURL} from 'node:url';
import {makePool} from '../src/db.js';

export async function migrateEmailVerification(db){
 const [columns]=await db.query("SHOW COLUMNS FROM users LIKE 'email_verified'");
 if(!columns.length)await db.query('ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT TRUE');
 await db.query(`CREATE TABLE IF NOT EXISTS email_verifications (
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

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateEmailVerification(pool);console.log('Esquema de verificación preparado.');}
 finally{await pool.end();}
}
