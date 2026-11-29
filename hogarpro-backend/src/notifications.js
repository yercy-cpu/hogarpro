import { z } from 'zod';

const safeText = (value, max) => String(value || '').trim().slice(0, max);

export async function notifyUser(db, { userId, requestId = null, kind = 'system', title, body, link = '' }) {
  if (!userId || !title || !body) return null;
  const [res] = await db.execute(
    `INSERT INTO notifications(user_id, request_id, kind, title, body, link)
     VALUES(?,?,?,?,?,?)`,
    [userId, requestId, kind, safeText(title, 140), safeText(body, 400), safeText(link, 255)],
  );
  return res.insertId;
}

export function registerNotifications(app, pool, { auth, ApiError, id }) {
  app.get('/api/notifications', auth(), async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    const limit = z.coerce.number().int().min(1).max(50).default(15).parse(req.query.limit);
    const offset = (page - 1) * limit;

    const [[counts]] = await pool.execute(
      `SELECT COUNT(*) total, COALESCE(SUM(CASE WHEN is_read=0 THEN 1 ELSE 0 END), 0) unread
       FROM notifications WHERE user_id=?`,
      [req.user.id],
    );

    const [rows] = await pool.execute(
      `SELECT id, request_id, kind, title, body, link, is_read, created_at
       FROM notifications WHERE user_id=?
       ORDER BY id DESC LIMIT ? OFFSET ?`,
      [req.user.id, limit, offset],
    );

    const total = Number(counts.total);
    const notifications = rows.map((row) => ({
      ...row,
      is_read: Boolean(row.is_read),
    }));

    res.json({
      notifications,
      unreadCount: Number(counts.unread),
      page,
      limit,
      total,
      hasNext: offset + notifications.length < total,
    });
  });

  app.patch('/api/notifications/read-all', auth(), async (req, res) => {
    await pool.execute('UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0', [req.user.id]);
    res.json({ ok: true, unreadCount: 0 });
  });

  app.patch('/api/notifications/:id/read', auth(), async (req, res) => {
    const notifId = id(req.params.id);
    const [result] = await pool.execute(
      'UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?',
      [notifId, req.user.id],
    );
    if (!result.affectedRows) throw new ApiError(404, 'Notificación no encontrada.');
    const [[{ unread }]] = await pool.execute(
      'SELECT COUNT(*) unread FROM notifications WHERE user_id=? AND is_read=0',
      [req.user.id],
    );
    res.json({ ok: true, unreadCount: Number(unread) });
  });
}
