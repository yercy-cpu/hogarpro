import {pathToFileURL} from 'node:url';
import {makePool} from '../src/db.js';

export async function migrateCatalog(db){
 const [columns]=await db.query("SHOW COLUMNS FROM categories LIKE 'enabled'");
 if(!columns.length)await db.query('ALTER TABLE categories ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=makePool();
 try{await migrateCatalog(pool);console.log('Catálogo administrativo preparado.');}
 finally{await pool.end();}
}
