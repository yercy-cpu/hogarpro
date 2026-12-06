import bcrypt from 'bcryptjs';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { createMailSender } from '../../core/mailer.js';

const cooldownSeconds = 60;
const maxSendsPerHour = 5;
const maxVerifyAttempts = 5;
const requestResetSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(190),
});
const confirmResetSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(190),
  code: z.string().regex(/^\d{6}$/, 'Ingresa el código de 6 dígitos.'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(72),
});
const equal = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function registerPasswordReset(
  app,
  pool,
  {
    production,
    ApiError,
    secret = process.env.EMAIL_VERIFICATION_SECRET || (production ? '' : 'hogarpro-dev-password-reset-secret-32b!'),
    send = createMailSender(),
  },
) {
  const configured = typeof secret === 'string' && Buffer.byteLength(secret) >= 32;
  const codeMac = (userId, nonce, code) =>
    createHmac('sha256', secret).update(`password-reset:${userId}:${nonce}:${code}`).digest('hex');

  async function transaction(work) {
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      const res = await work(db);
      await db.commit();
      return res;
    } catch (err) {
      await db.rollback();
      throw err;
    } finally {
      db.release();
    }
  }

  app.post('/api/auth/password-reset/request', async (req, res) => {
    if (!configured) throw new ApiError(503, 'La recuperación de contraseña no está disponible temporalmente.');
    if (!send) throw new ApiError(503, 'El servicio de correo no está disponible temporalmente.');

    const { email } = requestResetSchema.parse(req.body);
    const genericMessage = 'Si el correo está registrado, enviaremos un código de recuperación.';

    const issuance = await transaction(async (db) => {
      const [[user]] = await db.execute(
        'SELECT id, email, name FROM users WHERE email=? AND email_verified=1 LIMIT 1',
        [email],
      );
      if (!user) return { status: 'missing' };

      const [[previous]] = await db.execute(
        `SELECT nonce, code_mac, sends,
                TIMESTAMPDIFF(SECOND, sent_at, UTC_TIMESTAMP()) since_send,
                TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()) since_window
         FROM password_resets WHERE user_id=? FOR UPDATE`,
        [user.id],
      );

      const withinWindow = previous && previous.since_window < 3600;
      const wait = Math.max(
        previous ? cooldownSeconds - previous.since_send : 0,
        withinWindow && previous.sends >= maxSendsPerHour ? 3600 - previous.since_window : 0,
      );
      if (wait > 0) return { status: 'limited', retryAfter: wait };

      let code;
      do {
        code = String(randomInt(1000000)).padStart(6, '0');
      } while (previous?.code_mac && equal(previous.code_mac, codeMac(user.id, previous.nonce, code)));

      const nonce = randomBytes(16).toString('hex');
      await db.execute(
        `INSERT INTO password_resets(user_id, nonce, code_mac, expires_at, sent_at, window_start, sends, attempts)
         VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE),UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,0)
         ON DUPLICATE KEY UPDATE
           nonce=VALUES(nonce), code_mac=VALUES(code_mac), expires_at=VALUES(expires_at),
           sent_at=VALUES(sent_at), window_start=IF(?,window_start,VALUES(window_start)), sends=?, attempts=0`,
        [user.id, nonce, codeMac(user.id, nonce, code), Boolean(withinWindow), withinWindow ? previous.sends + 1 : 1],
      );

      return { status: 'ready', userId: user.id, email: user.email, code, nonce };
    });

    if (issuance.status === 'missing') {
      return res.json({ message: genericMessage, retryAfter: cooldownSeconds });
    }
    if (issuance.status === 'limited') {
      return res.status(429).json({
        error: `Espera ${issuance.retryAfter} segundos antes de solicitar otro código.`,
        retryAfter: issuance.retryAfter,
      });
    }

    try {
      await send({
        to: issuance.email,
        subject: 'Código para restablecer tu contraseña · HogarPro',
        text: `Tu código para restablecer tu contraseña en HogarPro es ${issuance.code}. Vence en 15 minutos.`,
        code: issuance.code,
      });
    } catch {
      await pool.execute('UPDATE password_resets SET code_mac=NULL WHERE user_id=? AND nonce=?', [
        issuance.userId,
        issuance.nonce,
      ]);
      throw new ApiError(503, 'No se pudo enviar el código de recuperación. Inténtalo nuevamente.');
    }

    res.json({ message: genericMessage, retryAfter: cooldownSeconds });
  });

  app.post('/api/auth/password-reset/confirm', async (req, res) => {
    if (!configured) throw new ApiError(503, 'La recuperación de contraseña no está disponible temporalmente.');
    const { email, code, password } = confirmResetSchema.parse(req.body);

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await transaction(async (db) => {
      const [[user]] = await db.execute(
        'SELECT id FROM users WHERE email=? AND email_verified=1 LIMIT 1',
        [email],
      );
      if (!user) return { ok: false, reason: 'Solicita un código de recuperación vigente.', field: 'code' };

      const [[resetRow]] = await db.execute(
        `SELECT nonce, code_mac, attempts, expires_at > UTC_TIMESTAMP() active
         FROM password_resets WHERE user_id=? FOR UPDATE`,
        [user.id],
      );
      if (!resetRow || !resetRow.code_mac || !resetRow.active) {
        return { ok: false, reason: 'El código venció o ya fue usado. Solicita uno nuevo.', field: 'code' };
      }
      if (resetRow.attempts >= maxVerifyAttempts) {
        return { ok: false, reason: 'Superaste los intentos permitidos. Solicita un código nuevo.', field: 'code' };
      }

      const valid = equal(resetRow.code_mac, codeMac(user.id, resetRow.nonce, code));
      if (!valid) {
        await db.execute('UPDATE password_resets SET attempts=attempts+1 WHERE user_id=?', [user.id]);
        return { ok: false, reason: 'El código ingresado no es correcto.', field: 'code' };
      }

      await db.execute('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, user.id]);
      await db.execute('DELETE FROM password_resets WHERE user_id=?', [user.id]);
      await db.execute('DELETE FROM sessions WHERE user_id=?', [user.id]);
      return { ok: true };
    });

    if (!result.ok) throw new ApiError(422, result.reason, result.field);
    res.json({ message: 'Tu contraseña se actualizó correctamente. Ya puedes iniciar sesión.' });
  });
}
