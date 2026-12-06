import { z } from 'zod';
import { ApiError } from '../../core/errors.js';
import { id, profileSchema } from '../../core/validators.js';
import { registerProfileExtras, saveProfileExtras } from './account-profile.js';

/**
 * Registra endpoints de perfil de usuario, extras y disponibilidad profesional.
 */
export function registerProfileRoutes(app, pool, { auth }) {
  registerProfileExtras(app, pool, auth, ApiError, id);

  app.put('/api/me', auth(), async (req, res) => {
    const d = profileSchema.parse(req.body);
    const cn = await pool.getConnection();
    try {
      await cn.beginTransaction();
      const [[phoneOwner]] = await cn.execute('SELECT id,email_verified FROM users WHERE phone=? AND id<>? FOR UPDATE', [
        d.phone,
        req.user.id,
      ]);
      if (phoneOwner) {
        if (Number(phoneOwner.email_verified) === 1) {
          throw new ApiError(409, 'Este número de celular ya está registrado en otra cuenta.', 'phone');
        }
        await cn.execute('DELETE FROM users WHERE id=? AND email_verified=0', [phoneOwner.id]);
      }
      await cn.execute('UPDATE users SET name=?,phone=?,district=? WHERE id=?', [
        d.name,
        d.phone,
        d.district,
        req.user.id,
      ]);
      if (req.user.role === 'professional' && d.bio !== undefined && d.experience_years !== undefined) {
        await cn.execute('UPDATE professional_profiles SET bio=?,experience_years=? WHERE user_id=?', [
          d.bio,
          d.experience_years,
          req.user.id,
        ]);
      }
      if (req.user.role === 'professional' && d.category_ids !== undefined) {
        const uniqueIds = [...new Set(d.category_ids)];
        const [validCats] = await cn.query('SELECT id FROM categories WHERE enabled=1 AND id IN (?)', [uniqueIds]);
        if (validCats.length !== uniqueIds.length) {
          throw new ApiError(422, 'Selecciona especialidades válidas.', 'category_ids');
        }
        await cn.execute('DELETE FROM professional_categories WHERE professional_id=?', [req.user.id]);
        for (const catId of uniqueIds) {
          await cn.execute('INSERT INTO professional_categories(professional_id,category_id) VALUES(?,?)', [
            req.user.id,
            catId,
          ]);
        }
      }
      await saveProfileExtras(cn, req.user, d, ApiError);
      await cn.commit();
    } catch (e) {
      await cn.rollback();
      if (e.code === 'ER_DUP_ENTRY') {
        throw new ApiError(409, 'Este número de celular ya está registrado en otra cuenta.', 'phone');
      }
      throw e;
    } finally {
      cn.release();
    }
    res.json({ message: 'Tu perfil se actualizó correctamente.' });
  });

  app.patch('/api/me/availability', auth('professional'), async (req, res) => {
    const d = z.object({ available: z.boolean() }).parse(req.body);
    await pool.execute('UPDATE professional_profiles SET available=? WHERE user_id=?', [d.available, req.user.id]);
    res.json(d);
  });
}
