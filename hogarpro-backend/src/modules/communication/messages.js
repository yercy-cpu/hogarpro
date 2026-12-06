import { z } from 'zod';

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Escribe un mensaje antes de enviar.').max(1000, 'El mensaje no puede superar los 1000 caracteres.'),
});

const CLOSED_STATUSES = new Set(['cancelled', 'rejected']);
const ACTIVE_STATES = "'pending','quoted','accepted','contracted','en_route','arrived','in_progress','awaiting_confirmation'";

export function registerMessages(app, pool, { auth, owned, ApiError, notifyUser }) {
  app.get('/api/messages/conversations', auth(), async (req, res) => {
    const uid = req.user.id;
    const [rows] = await pool.execute(
      `SELECT r.id request_id, r.status, r.updated_at,
              c.name category_name,
              CASE WHEN r.client_id = ? THEN p.id ELSE u.id END counterparty_id,
              CASE WHEN r.client_id = ? THEN p.name ELSE u.name END counterparty_name,
              CASE WHEN r.client_id = ? THEN 'professional' ELSE 'client' END counterparty_role,
              CASE WHEN r.client_id = ? THEN EXISTS(SELECT 1 FROM user_profile_extras e WHERE e.user_id=p.id AND e.photo_mime IS NOT NULL)
                   ELSE EXISTS(SELECT 1 FROM user_profile_extras e WHERE e.user_id=u.id AND e.photo_mime IS NOT NULL) END counterparty_has_photo,
              lm.body last_message,
              lm.created_at last_message_at,
              lm.sender_id last_sender_id,
              (SELECT COUNT(*) FROM request_messages um WHERE um.request_id = r.id AND um.sender_id <> ? AND um.read_at IS NULL) unread_count
       FROM requests r
       JOIN categories c ON c.id = r.category_id
       JOIN users u ON u.id = r.client_id
       JOIN users p ON p.id = r.professional_id
       LEFT JOIN request_messages lm ON lm.id = (
         SELECT id FROM request_messages m2 WHERE m2.request_id = r.id ORDER BY m2.id DESC LIMIT 1
       )
       WHERE (r.client_id = ? OR r.professional_id = ?)
         AND (lm.id IS NOT NULL OR r.status IN (${ACTIVE_STATES}))
       ORDER BY COALESCE(lm.created_at, r.updated_at) DESC, r.id DESC
       LIMIT 50`,
      [uid, uid, uid, uid, uid, uid, uid],
    );

    const conversations = rows.map((row) => ({
      request_id: row.request_id,
      status: row.status,
      category_name: row.category_name,
      counterparty_id: row.counterparty_id,
      counterparty_name: row.counterparty_name,
      counterparty_role: row.counterparty_role,
      counterparty_has_photo: Boolean(row.counterparty_has_photo),
      last_message: row.last_message || null,
      last_message_at: row.last_message_at || null,
      last_sender_id: row.last_sender_id || null,
      unread_count: Number(row.unread_count || 0),
      updated_at: row.updated_at,
    }));

    res.json({ conversations });
  });

  app.get('/api/requests/:id/messages', auth(), async (req, res) => {
    const r = await owned(req);
    await pool.execute(
      'UPDATE request_messages SET read_at=UTC_TIMESTAMP() WHERE request_id=? AND sender_id<>? AND read_at IS NULL',
      [r.id, req.user.id],
    );
    const [messages] = await pool.execute(
      `SELECT m.id, m.request_id, m.sender_id, u.name sender_name, u.role sender_role, m.body, m.read_at, m.created_at
       FROM request_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.request_id=?
       ORDER BY m.id ASC
       LIMIT 200`,
      [r.id],
    );
    res.json({ messages });
  });

  app.post('/api/requests/:id/messages', auth(), async (req, res) => {
    const r = await owned(req);
    if (CLOSED_STATUSES.has(r.status)) {
      throw new ApiError(409, 'Esta solicitud está cerrada y ya no admite nuevos mensajes.');
    }
    const { body } = messageSchema.parse(req.body);
    const recipientId = req.user.id === r.client_id ? r.professional_id : r.client_id;
    const ref = `HP-${String(r.id).padStart(4, '0')}`;

    const cn = await pool.getConnection();
    let messageId;
    try {
      await cn.beginTransaction();
      const [inserted] = await cn.execute(
        'INSERT INTO request_messages(request_id, sender_id, body) VALUES(?,?,?)',
        [r.id, req.user.id, body],
      );
      messageId = inserted.insertId;
      await notifyUser(cn, {
        userId: recipientId,
        requestId: r.id,
        kind: 'message',
        title: `Nuevo mensaje · ${ref}`,
        body: `${req.user.name}: ${body.slice(0, 120)}`,
        link: `/mensajes?solicitud=${r.id}`,
      });
      await cn.commit();
    } catch (err) {
      await cn.rollback();
      throw err;
    } finally {
      cn.release();
    }

    const [[message]] = await pool.execute(
      `SELECT m.id, m.request_id, m.sender_id, u.name sender_name, u.role sender_role, m.body, m.read_at, m.created_at
       FROM request_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.id=?`,
      [messageId],
    );
    res.status(201).json({ message });
  });
}
