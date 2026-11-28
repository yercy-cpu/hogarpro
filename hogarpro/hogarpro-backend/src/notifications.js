import { z } from 'zod';
import { quoteDeclinedNote, quoteScheduleChangedNote } from './marketplace.js';

const pageSize = 24;
const eventId = z.coerce.number().int().positive().max(4_294_967_295);
const inboxQuery = z.object({ before: eventId.optional(), summary: z.literal('1').optional() });

const events = `FROM request_events e JOIN requests r ON r.id = e.request_id`;
const readReceipt = `LEFT JOIN request_notification_reads seen ON seen.event_id = e.id AND seen.user_id = ?`;

function recipientCondition(role) {
  const participant = role === 'professional' ? 'professional_id' : 'client_id';
  return `r.${participant} = ? AND e.actor_id <> ?`;
}

function notificationKind(event) {
  if (event.status === 'pending') return event.note === quoteDeclinedNote ? 'quote_declined' : 'new_request';
  if (event.status === 'quoted') return event.note === quoteScheduleChangedNote ? 'schedule_changed' : 'new_quote';
  return event.status;
}

export function registerNotifications(app, pool, { auth, ApiError }) {
  const hasInbox = (req, res, next) => {
    if (!['client', 'professional'].includes(req.user.role)) {
      return next(new ApiError(403, 'Tu cuenta no tiene acceso a la bandeja de avisos.'));
    }
    next();
  };

  app.get('/api/notifications', auth(), hasInbox, async (req, res) => {
    const { summary, before } = inboxQuery.parse(req.query);
    const { id, role } = req.user;
    const filter = recipientCondition(role);
    const [[count]] = await pool.execute(
      `SELECT COUNT(*) unread_count ${events} ${readReceipt} WHERE ${filter} AND seen.event_id IS NULL`,
      [id, id, id]
    );
    const unread = Number(count.unread_count);
    if (summary) return res.json({ unread });

    const [rows] = await pool.execute(`
      SELECT e.id, e.request_id, e.status, e.note, e.created_at, sender.name actor_name,
        c.slug category_slug, c.name category_name, seen.event_id IS NOT NULL AS read_flag
      ${events}
      JOIN categories c ON c.id = r.category_id
      JOIN users sender ON sender.id = e.actor_id
      ${readReceipt}
      WHERE ${filter} ${before ? 'AND e.id < ?' : ''}
      ORDER BY e.id DESC
      LIMIT ${pageSize + 1}
    `, before ? [id, id, id, before] : [id, id, id]);
    const items = rows.slice(0, pageSize).map(({ read_flag, ...event }) => ({
      ...event, kind: notificationKind(event), read: Boolean(read_flag)
    }));
    res.json({ unread, items, next: rows.length > pageSize ? items.at(-1).id : null });
  });

  async function markRead(req, res, targetId) {
    const { id, role } = req.user;
    const [result] = await pool.execute(`
      INSERT INTO request_notification_reads(user_id, event_id)
      SELECT ?, e.id ${events} WHERE ${recipientCondition(role)} ${targetId ? 'AND e.id = ?' : ''}
      ON DUPLICATE KEY UPDATE read_at = request_notification_reads.read_at
    `, targetId ? [id, id, id, targetId] : [id, id, id]);
    if (targetId && result.affectedRows === 0) {
      throw new ApiError(404, 'Aviso no encontrado.');
    }
    res.status(204).end();
  }

  app.patch('/api/notifications/read-all', auth(), hasInbox, (req, res) => markRead(req, res));
  app.patch('/api/notifications/:id/read', auth(), hasInbox, (req, res) => markRead(req, res, eventId.parse(req.params.id)));
}


