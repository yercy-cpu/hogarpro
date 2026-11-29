import {pathToFileURL} from 'node:url';
import {makePool} from '../src/db.js';

export async function migrateIncidents(db) {
 await db.query(`CREATE TABLE IF NOT EXISTS service_incidents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  reporter_id INT UNSIGNED NOT NULL,
  kind ENUM('service','conduct','payment','other') NOT NULL,
  description VARCHAR(1500) NOT NULL,
  status ENUM('open','reviewing','resolved') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id) REFERENCES requests(id),
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  INDEX (request_id,reporter_id,id),
  INDEX (status,id)
 ) ENGINE=InnoDB`);
 await db.query(`CREATE TABLE IF NOT EXISTS service_incident_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  incident_id INT UNSIGNED NOT NULL,
  actor_id INT UNSIGNED NOT NULL,
  status ENUM('open','reviewing','resolved') NOT NULL,
  note VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (incident_id) REFERENCES service_incidents(id),
  FOREIGN KEY (actor_id) REFERENCES users(id),
  INDEX (incident_id,id)
 ) ENGINE=InnoDB`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateIncidents(pool);console.log('Esquema de incidencias preparado.');}
 finally{await pool.end();}
}
