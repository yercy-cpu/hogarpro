import { randomBytes, createHash } from 'node:crypto';
import { ApiError } from './errors.js';

export const SESSION_COOKIE = 'hogarpro_session';

export const digest = (token) => createHash('sha256').update(token).digest('hex');

export const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  role: row.role,
  district: row.district,
});

/**
 * Registra el middleware de resolución de sesión por cookie HttpOnly opaca
 * y expone utilidades de autenticación y ciclo de vida de sesión.
 */
export function createSessionManager(app, pool, { production }) {
  const sessionCookie = { httpOnly: true, sameSite: 'lax', secure: production };
  const cookieOptions = { ...sessionCookie, path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 };

  app.use('/api', async (req, res, next) => {
    const token = req.cookies[SESSION_COOKIE];
    req.user = null;
    if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) {
      const [[u]] = await pool.execute(
        'SELECT u.id,u.name,u.email,u.phone,u.role,u.district FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.email_verified=1',
        [digest(token)],
      );
      req.user = u || null;
    }
    next();
  });

  const auth = (role) => (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Inicia sesión para continuar.'));
    if (role && req.user.role !== role) return next(new ApiError(403, 'Tu cuenta no tiene acceso a esta acción.'));
    next();
  };

  function writeSessionCookie(res, token) {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookie, path: '/api' });
    res.cookie(SESSION_COOKIE, token, cookieOptions);
  }

  async function session(res, userId) {
    const token = randomBytes(32).toString('hex');
    await pool.execute(
      'INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))',
      [digest(token), userId],
    );
    writeSessionCookie(res, token);
  }

  async function clearSession(req, res) {
    if (typeof req.cookies[SESSION_COOKIE] === 'string') {
      await pool.execute('DELETE FROM sessions WHERE token_hash=?', [digest(req.cookies[SESSION_COOKIE])]);
    }
    res.clearCookie(SESSION_COOKIE, { ...sessionCookie, path: '/api' });
    res.clearCookie(SESSION_COOKIE, { ...sessionCookie, path: '/' });
  }

  return { auth, session, clearSession, writeSessionCookie, cookieName: SESSION_COOKIE };
}
