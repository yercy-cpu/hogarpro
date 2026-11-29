import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export async function migrateProfile(db) {
 await db.query(`CREATE TABLE IF NOT EXISTS user_profile_extras (
  user_id INT UNSIGNED PRIMARY KEY,
  service_address VARCHAR(200) NULL,
  photo_mime VARCHAR(32) NULL,
  photo_data MEDIUMBLOB NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateProfile(pool);console.log('Perfiles preparados.');}
 finally{await pool.end();}
}
