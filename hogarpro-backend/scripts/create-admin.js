import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { makePool } from '../src/db.js';

const schema = z.object({
 name: z.string().trim().min(3).max(100),
 email: z.string().trim().toLowerCase().email().max(190),
 password: z.string().min(12).refine(value => Buffer.byteLength(value) <= 72),
});
const credentials = schema.safeParse({
 name: process.env.HOGARPRO_ADMIN_NAME,
 email: process.env.HOGARPRO_ADMIN_EMAIL,
 password: process.env.HOGARPRO_ADMIN_PASSWORD,
});
if (!credentials.success) {
 console.error('Indica nombre, correo y una contraseña de 12 caracteres como mínimo y 72 bytes como máximo.');
 process.exitCode = 1;
} else {
 const pool = makePool();
 try {
  const { name, email, password } = credentials.data;
  const hash = await bcrypt.hash(password, 12);
  await pool.execute(
   "INSERT INTO users(name,email,phone,password_hash,role,district) VALUES(?,?,?,?,'admin',?)",
   [name, email, '', hash, ''],
  );
  console.log('Cuenta administrativa creada.');
 } catch (error) {
  console.error(error.code === 'ER_DUP_ENTRY'
   ? 'Ese correo ya está registrado. Usa un correo exclusivo para administración.'
   : 'No se pudo crear la cuenta. Comprueba la conexión y aplica la migración del rol.');
  process.exitCode = 1;
 } finally {
  await pool.end();
 }
}
