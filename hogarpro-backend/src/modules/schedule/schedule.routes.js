import { z } from 'zod';
import {
  ACTIVE_BOOKING_STATUSES,
  dateSchema,
  failDomain,
  isFutureLima,
  minute,
  rangeSchema,
  time,
  weekday,
  withProfessionalLock,
} from './schedule.service.js';

/**
 * Registra endpoints de horario semanal, bloqueos, agenda personal y slots disponibles.
 */
export function registerScheduleRoutes(app, pool, { auth }) {
  app.get('/api/me/schedule', auth('professional'), async (req, res) => {
    const [weekly] = await pool.execute(
      'SELECT weekday,TIME_FORMAT(start_time,"%H:%i") start,TIME_FORMAT(end_time,"%H:%i") end FROM professional_schedule WHERE professional_id=? ORDER BY weekday,start_time',
      [req.user.id],
    );
    const [blocks] = await pool.execute(
      'SELECT day,TIME_FORMAT(start_time,"%H:%i") start,TIME_FORMAT(end_time,"%H:%i") end FROM schedule_blocks WHERE professional_id=? ORDER BY day,start_time',
      [req.user.id],
    );
    res.json({ weekly, blocks });
  });

  app.put('/api/me/schedule', auth('professional'), async (req, res) => {
    const d = z
      .object({
        weekly: z.array(rangeSchema.and(z.object({ weekday: z.number().int().min(0).max(6) }))).max(28),
        blocks: z.array(rangeSchema.and(z.object({ day: dateSchema }))).max(90),
      })
      .parse(req.body);

    for (let i = 0; i < d.weekly.length; i++) {
      for (let j = i + 1; j < d.weekly.length; j++) {
        const a = d.weekly[i];
        const b = d.weekly[j];
        if (a.weekday === b.weekday && a.start < b.end && a.end > b.start) {
          failDomain('Las franjas de disponibilidad no pueden superponerse.', 422);
        }
      }
    }

    await withProfessionalLock(pool, req.user.id, async (cn) => {
      const [booked] = await cn.execute(
        `SELECT booking_start,booking_end FROM requests WHERE professional_id=? AND status IN (${ACTIVE_BOOKING_STATUSES}) AND booking_end>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 HOUR)`,
        [req.user.id],
      );
      for (const b of booked) {
        const day = b.booking_start.slice(0, 10);
        const start = b.booking_start.slice(11, 16);
        const end = b.booking_end.slice(11, 16);
        if (
          !d.weekly.some((w) => w.weekday === weekday(day) && w.start <= start && w.end >= end) ||
          d.blocks.some((x) => x.day === day && x.start < end && x.end > start)
        ) {
          failDomain('El cambio afecta una contratación confirmada. Conserva ese horario.');
        }
      }
      await cn.execute('DELETE FROM professional_schedule WHERE professional_id=?', [req.user.id]);
      await cn.execute('DELETE FROM schedule_blocks WHERE professional_id=?', [req.user.id]);
      for (const w of d.weekly) {
        await cn.execute('INSERT INTO professional_schedule VALUES(?,?,?,?)', [req.user.id, w.weekday, w.start, w.end]);
      }
      for (const b of d.blocks) {
        await cn.execute('INSERT INTO schedule_blocks(professional_id,day,start_time,end_time) VALUES(?,?,?,?)', [
          req.user.id,
          b.day,
          b.start,
          b.end,
        ]);
      }
    });

    res.json({ message: 'Disponibilidad guardada.' });
  });

  app.get('/api/me/agenda', auth(), async (req, res) => {
    const field = req.user.role === 'professional' ? 'professional_id' : 'client_id';
    const [bookings] = await pool.execute(
      `SELECT r.id,r.description,r.status,r.booking_start,r.booking_end,r.preferred_date,r.preferred_time,u.name client_name,p.name professional_name
       FROM requests r
       JOIN users u ON u.id=r.client_id
       JOIN users p ON p.id=r.professional_id
       WHERE r.${field}=? AND r.status IN (${ACTIVE_BOOKING_STATUSES})
       ORDER BY COALESCE(r.booking_start,CONCAT(r.preferred_date,' ',r.preferred_time)),r.id`,
      [req.user.id],
    );
    res.json({ bookings });
  });

  app.get('/api/professionals/:id/slots', async (req, res) => {
    const pid = z.coerce.number().int().positive().parse(req.params.id);
    const day = dateSchema.parse(req.query.date);
    const duration = z.coerce.number().int().min(30).max(480).default(60).parse(req.query.duration);
    const [[p]] = await pool.execute('SELECT available FROM professional_profiles WHERE user_id=?', [pid]);
    if (!p) failDomain('Profesional no encontrado.', 404);
    if (!p.available) return res.json({ slots: [] });

    const [rules] = await pool.execute(
      'SELECT start_time,end_time FROM professional_schedule WHERE professional_id=? AND weekday=? ORDER BY start_time',
      [pid, weekday(day)],
    );
    const [blocks] = await pool.execute(
      'SELECT start_time,end_time FROM schedule_blocks WHERE professional_id=? AND day=?',
      [pid, day],
    );
    const [booked] = await pool.execute(
      `SELECT booking_start,booking_end FROM requests WHERE professional_id=? AND status IN (${ACTIVE_BOOKING_STATUSES}) AND booking_start<? AND booking_end>?`,
      [pid, day + ' 23:59:59', day + ' 00:00:00'],
    );
    const [[legacy]] = await pool.execute(
      "SELECT id FROM requests WHERE professional_id=? AND status='accepted' AND booking_start IS NULL AND preferred_date=? LIMIT 1",
      [pid, day],
    );

    const slots = [];
    if (!legacy) {
      for (const rule of rules) {
        for (let m = minute(rule.start_time); m + duration <= minute(rule.end_time); m += 30) {
          const start = day + ' ' + time(m) + ':00';
          const end = day + ' ' + time(m + duration) + ':00';
          if (
            isFutureLima(start) &&
            !blocks.some((b) => minute(b.start_time) < m + duration && minute(b.end_time) > m) &&
            !booked.some((b) => b.booking_start < end && b.booking_end > start)
          ) {
            slots.push(time(m));
          }
        }
      }
    }
    res.json({ slots });
  });
}
