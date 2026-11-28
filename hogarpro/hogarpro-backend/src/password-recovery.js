import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { smtpSender } from './mail.js';

const genericMessage = 'Si el correo corresponde a una cuenta verificada, recibirás un código para cambiar tu contraseña.';
const invalidCode = 'El código no es válido o venció. Solicita uno nuevo si lo necesitas.';
const requestSchema = z.object({ email: z.string().trim().toLowerCase().email().max(190) });
const resetSchema = requestSchema.extend({
  code: z.string().regex(/^\d{8}$/, 'Ingresa los ocho dígitos del código.'),
  password: z.string().min(8, 'Usa al menos 8 caracteres.').refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'La contraseña es demasiado larga.'),
});
const messageFor = code => ({
  subject: 'Recupera tu contraseña de HogarPro',
  text: `Tu código de recuperación de HogarPro es ${code}. Vence en 20 minutos y sirve una sola vez. Si no solicitaste el cambio, ignora este correo.`,
});

export function registerPasswordRecovery(app, pool, ApiError, {
  secret = process.env.PASSWORD_RECOVERY_SECRET || process.env.EMAIL_VERIFICATION_SECRET,
  send = smtpSender(messageFor),
} = {}) {
  const configured = typeof secret === 'string' && Buffer.byteLength(secret) >= 32 && typeof send === 'function';
  const mac = (id, nonce, code) => createHmac('sha256', secret).update(`password-reset:${id}:${nonce}:${code}`).digest('hex');
  const equal = (left, right) => timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));

  async function transaction(work) {
    const db = await pool.getConnection();
    try { await db.beginTransaction(); const result = await work(db); await db.commit(); return result; }
    catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }
  }

  async function issue(email) {
    const challenge = await transaction(async db => {
      const [[user]] = await db.execute('SELECT id,email FROM users WHERE email=? AND email_verified=1 FOR UPDATE', [email]);
      if (!user) return null;
      const [[previous]] = await db.execute('SELECT nonce,code_mac,sends,TIMESTAMPDIFF(SECOND,sent_at,UTC_TIMESTAMP()) since_send,TIMESTAMPDIFF(SECOND,window_start,UTC_TIMESTAMP()) since_window FROM password_resets WHERE user_id=? FOR UPDATE', [user.id]);
      const withinWindow = previous && previous.since_window < 3600;
      if (previous && (previous.since_send < 60 || (withinWindow && previous.sends >= 5))) return null;
      const code = String(randomInt(100000000)).padStart(8, '0');
      const nonce = randomBytes(16).toString('hex');
      await db.execute('INSERT INTO password_resets(user_id,nonce,code_mac,expires_at,sent_at,window_start,sends,attempts) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 MINUTE),UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,0) ON DUPLICATE KEY UPDATE nonce=VALUES(nonce),code_mac=VALUES(code_mac),expires_at=VALUES(expires_at),sent_at=VALUES(sent_at),window_start=IF(?,window_start,VALUES(window_start)),sends=?,attempts=0', [user.id, nonce, mac(user.id, nonce, code), Boolean(withinWindow), withinWindow ? previous.sends + 1 : 1]);
      return { user, nonce, code };
    });
    if (!challenge) return;
    try { await send(challenge.user.email, challenge.code); }
    catch { await pool.execute('UPDATE password_resets SET code_mac=NULL WHERE user_id=? AND nonce=?', [challenge.user.id, challenge.nonce]); }
  }

  app.post('/api/auth/password/request', (req, res) => {
    const { email } = requestSchema.parse(req.body);
    if (!configured) throw new ApiError(503, 'La recuperación por correo no está disponible temporalmente.');
    res.status(202).json({ message: genericMessage, retryAfter: 60 });
    void issue(email).catch(error => console.error('Error de recuperación:', error.code || error.name));
  });

  app.post('/api/auth/password/reset', async (req, res) => {
    const { email, code, password } = resetSchema.parse(req.body);
    if (!configured) throw new ApiError(503, 'La recuperación por correo no está disponible temporalmente.');
    const changed = await transaction(async db => {
      const [[user]] = await db.execute('SELECT id FROM users WHERE email=? AND email_verified=1 FOR UPDATE', [email]);
      if (!user) return false;
      const [[challenge]] = await db.execute('SELECT nonce,code_mac,attempts,expires_at<=UTC_TIMESTAMP() expired FROM password_resets WHERE user_id=? FOR UPDATE', [user.id]);
      if (!challenge?.code_mac || challenge.expired || challenge.attempts >= 5) return false;
      if (!equal(challenge.code_mac, mac(user.id, challenge.nonce, code))) {
        await db.execute('UPDATE password_resets SET attempts=attempts+1 WHERE user_id=?', [user.id]);
        return false;
      }
      await db.execute('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(password, 12), user.id]);
      await db.execute('UPDATE password_resets SET code_mac=NULL WHERE user_id=?', [user.id]);
      await db.execute('DELETE FROM sessions WHERE user_id=?', [user.id]);
      return true;
    });
    if (!changed) throw new ApiError(422, invalidCode, 'code');
    res.json({ message: 'Tu contraseña cambió. Inicia sesión con la nueva contraseña.' });
  });
}
