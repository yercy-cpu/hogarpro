import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export async function migrateRequestSubmissions(db){
 await db.query(`CREATE TABLE IF NOT EXISTS request_submissions (
  client_id INT UNSIGNED NOT NULL,
  submission_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id INT UNSIGNED DEFAULT NULL,
  PRIMARY KEY(client_id,submission_key),
  FOREIGN KEY(client_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(request_id) REFERENCES requests(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateRequestSubmissions(pool);console.log('Registro de envíos preparado.');}
 finally{await pool.end();}
}
