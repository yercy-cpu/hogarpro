import { pathToFileURL } from 'node:url';
import { makePool } from '../src/db.js';

export async function migrateAdmin(db) {
 const [[role]] = await db.query("SHOW COLUMNS FROM users LIKE 'role'");
 if (role.Type === "enum('client','professional','admin')") return;
 if (role.Type !== "enum('client','professional')") {
  throw new Error('El esquema de roles es distinto al esperado. Revisa la columna users.role.');
 }
 await db.query("ALTER TABLE users MODIFY role ENUM('client','professional','admin') NOT NULL");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const pool = makePool();
 try {
  await migrateAdmin(pool);
  console.log('Esquema de administración preparado.');
 } finally {
  await pool.end();
 }
}
