import {pathToFileURL} from 'node:url';
import {makePool} from '../src/db.js';

export async function migrateCredentials(db){
 await db.query(`CREATE TABLE IF NOT EXISTS professional_credentials (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  professional_id INT UNSIGNED NOT NULL,
  kind ENUM('identity','experience','certificate') NOT NULL,
  mime_type VARCHAR(30) NOT NULL,
  file_data MEDIUMBLOB NOT NULL,
  status ENUM('pending','approved','rejected','correction') NOT NULL DEFAULT 'pending',
  note VARCHAR(1000) NOT NULL DEFAULT '',
  reviewer_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id),
  FOREIGN KEY (reviewer_id) REFERENCES users(id),
  INDEX (professional_id,kind,id),
  INDEX (status,id)
 ) ENGINE=InnoDB`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateCredentials(pool);console.log('Esquema de credenciales preparado.');}
 finally{await pool.end();}
}
