import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export const requestStates = ['pending','accepted','rejected','cancelled','completed','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation'];
export async function migrateMarketplace(pool) {
 const states=requestStates.map(s=>`'${s}'`).join(',');
 for(const table of ['requests','request_events']) {
  const [[column]]=await pool.query(`SHOW COLUMNS FROM ${table} LIKE 'status'`);
  if(!column.Type.includes('awaiting_confirmation'))await pool.query(`ALTER TABLE ${table} MODIFY status ENUM(${states}) NOT NULL${table==='requests'?" DEFAULT 'pending'":''}`);
 }
 const [columns]=await pool.query('SHOW COLUMNS FROM requests');
 for(const name of ['booking_start','booking_end'])if(!columns.some(c=>c.Field===name))await pool.query(`ALTER TABLE requests ADD COLUMN ${name} DATETIME NULL`);
 await pool.query(`CREATE TABLE IF NOT EXISTS professional_schedule (
  professional_id INT UNSIGNED NOT NULL, weekday TINYINT UNSIGNED NOT NULL,
  start_time TIME NOT NULL, end_time TIME NOT NULL,
  PRIMARY KEY(professional_id,weekday,start_time),
  FOREIGN KEY(professional_id) REFERENCES professional_profiles(user_id) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
 await pool.query(`CREATE TABLE IF NOT EXISTS schedule_blocks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, professional_id INT UNSIGNED NOT NULL,
  day DATE NOT NULL, start_time TIME NOT NULL, end_time TIME NOT NULL,
  FOREIGN KEY(professional_id) REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
  INDEX(professional_id,day)
 ) ENGINE=InnoDB`);
 await pool.query(`CREATE TABLE IF NOT EXISTS quotes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_id INT UNSIGNED NOT NULL,
  amount DECIMAL(10,2) NOT NULL, scope TEXT NOT NULL, conditions VARCHAR(1000) NOT NULL,
  starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL,
  status ENUM('pending','accepted','rejected','superseded') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(request_id) REFERENCES requests(id) ON DELETE CASCADE, INDEX(request_id,id)
 ) ENGINE=InnoDB`);
 await pool.query(`CREATE TABLE IF NOT EXISTS reviews (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_id INT UNSIGNED NOT NULL UNIQUE,
  rating TINYINT UNSIGNED NOT NULL, comment VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(request_id) REFERENCES requests(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const pool=makePool();try{await migrateMarketplace(pool);console.log('Migración de contratación aplicada sin borrar registros.');}finally{await pool.end();}}
