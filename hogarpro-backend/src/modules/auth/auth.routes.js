import bcrypt from 'bcryptjs';
import { ApiError } from '../../core/errors.js';
import { SESSION_COOKIE, digest, publicUser } from '../../core/session.js';
import { loginSchema, registerSchema } from '../../core/validators.js';
import { computeRecognitionLevel } from '../catalog/catalog.routes.js';

/**
 * Registra rutas de identidad y autenticación (/api/auth/*).
 */
export function registerAuthRoutes(app, pool, { email, session, clearSession, writeSessionCookie }) {
  app.get('/api/auth/me', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    let user = req.user ? publicUser(req.user) : null;
    if (user?.role === 'professional') {
      const [[p]] = await pool.execute(
        'SELECT bio,experience_years,available,rating,review_count FROM professional_profiles WHERE user_id=?',
        [user.id],
      );
      const [[scores]] = await pool.execute(
        'SELECT COALESCE(ROUND(AVG(v.rating),1),0) rating,COUNT(*) review_count FROM reviews v JOIN requests r ON r.id=v.request_id WHERE r.professional_id=?',
        [user.id],
      );
      const [[creds]] = await pool.execute(
        "SELECT COUNT(*) approved_credentials FROM professional_credentials WHERE professional_id=? AND status='approved'",
        [user.id],
      );
      const approvedCredentials = Number(creds?.approved_credentials || 0);
      user = {
        ...user,
        ...p,
        ...scores,
        available: Boolean(p?.available),
        approved_credentials: approvedCredentials,
        recognition_level: computeRecognitionLevel({
          approvedCredentials,
          rating: scores?.rating,
          reviewCount: scores?.review_count,
        }),
      };
    }
    if (user && req.query.migrateHomeCookie === '1') {
      writeSessionCookie(res, req.cookies[SESSION_COOKIE]);
      return res.json({ user, homeCookieMigrated: true });
    }
    res.json({ user });
  });

  app.post('/api/auth/register', async (req, res) => {
    const d = registerSchema.parse(req.body);
    email.ensureConfigured();

    async function resume() {
      const [[existing]] = await pool.execute('SELECT id,email,email_verified,password_hash FROM users WHERE email=?', [
        d.email,
      ]);
      if (!existing) return false;
      if (existing.email_verified || !(await bcrypt.compare(d.password, existing.password_hash))) {
        throw new ApiError(409, 'Este correo ya tiene una cuenta. Puedes iniciar sesión.');
      }
      await clearSession(req, res);
      email.open(res, existing.id);
      res.status(202).json({ pending: true, ...(await email.issue(existing)) });
      return true;
    }

    if (await resume()) return;

    const hash = await bcrypt.hash(d.password, 12);
    const cn = await pool.getConnection();
    let uid;
    try {
      await cn.beginTransaction();
      if (d.role === 'professional') {
        const [[c]] = await cn.execute('SELECT id FROM categories WHERE id=? AND enabled=1 FOR UPDATE', [d.category_id]);
        if (!c) throw new ApiError(422, 'Selecciona una categoría válida.');
      }
      const [[phoneOwner]] = await cn.execute('SELECT id,email,email_verified FROM users WHERE phone=? FOR UPDATE', [
        d.phone,
      ]);
      if (phoneOwner) {
        if (Number(phoneOwner.email_verified) === 1) {
          throw new ApiError(409, 'Este número de celular ya está registrado en otra cuenta.', 'phone');
        }
        if (phoneOwner.email !== d.email) {
          await cn.execute('DELETE FROM users WHERE id=? AND email_verified=0', [phoneOwner.id]);
        }
      }
      const [r] = await cn.execute(
        'INSERT INTO users(name,email,phone,password_hash,role,district,email_verified) VALUES(?,?,?,?,?,?,0)',
        [d.name, d.email, d.phone, hash, d.role, d.district],
      );
      uid = r.insertId;
      if (d.role === 'professional') {
        await cn.execute('INSERT INTO professional_profiles(user_id,bio,experience_years) VALUES(?,?,?)', [
          uid,
          d.bio,
          d.experience_years,
        ]);
        await cn.execute('INSERT INTO professional_categories(professional_id,category_id) VALUES(?,?)', [
          uid,
          d.category_id,
        ]);
      }
      await cn.commit();
    } catch (e) {
      await cn.rollback();
      if (e.code !== 'ER_DUP_ENTRY') throw e;
      uid = undefined;
    } finally {
      cn.release();
    }

    if (!uid) {
      if (await resume()) return;
      const [[phoneOwner]] = await pool.execute('SELECT id FROM users WHERE phone=?', [d.phone]);
      if (phoneOwner) throw new ApiError(409, 'Este número de celular ya está registrado en otra cuenta.', 'phone');
      throw new ApiError(409, 'No se pudo completar el registro. Vuelve a intentarlo.');
    }

    await clearSession(req, res);
    email.open(res, uid);
    res.status(201).json({ pending: true, ...(await email.issue({ id: uid, email: d.email })) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const d = loginSchema.parse(req.body);
    const [[u]] = await pool.execute('SELECT * FROM users WHERE email=?', [d.email]);
    const hash = u?.password_hash || '$2b$12$Vktc6YX3.tu8iQ0CP7ZkC.XkbuvMd8LMTzmVvONNpp7h8n8WbjICi';
    if (!(await bcrypt.compare(d.password, hash)) || !u) {
      throw new ApiError(401, 'El correo o la contraseña no son correctos.');
    }
    if (d.access === 'admin' && u.role !== 'admin') {
      throw new ApiError(403, 'Esta sección requiere una cuenta administradora.');
    }
    if (!u.email_verified) {
      email.ensureConfigured();
      await clearSession(req, res);
      email.open(res, u.id);
      return res.status(202).json({ pending: true, delivery: 'idle', retryAfter: 0 });
    }
    if (req.cookies[SESSION_COOKIE]) {
      await pool.execute('DELETE FROM sessions WHERE token_hash=?', [digest(req.cookies[SESSION_COOKIE])]);
    }
    await session(res, u.id);
    email.close(res);
    res.json({ user: publicUser(u) });
  });

  app.post('/api/auth/logout', async (req, res) => {
    await clearSession(req, res);
    email.close(res);
    res.status(204).end();
  });
}
