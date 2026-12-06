import { z } from 'zod';
import { clearTracking } from './tracking.js';
import {
  failDomain,
  parseLimaMs,
  recordRequestEvent,
  withProfessionalLock,
} from '../schedule/schedule.service.js';

const ref = (requestId) => `HP-${String(requestId).padStart(4, '0')}`;

const statusNotice = {
  rejected: 'La solicitud fue rechazada.',
  cancelled: 'La solicitud fue cancelada.',
  en_route: 'El profesional está en camino al domicilio.',
  arrived: 'El profesional llegó al domicilio.',
  in_progress: 'El servicio inició.',
  awaiting_confirmation: 'El trabajo terminó; confirma la finalización.',
  completed: 'El cliente confirmó la finalización del servicio.',
};

/**
 * Registra endpoints de transiciones cronológicas de estado y reseñas de servicio.
 */
export function registerLifecycleRoutes(app, pool, { auth, owned, notifyUser }) {
  const notify = notifyUser || (async () => {});

  app.patch('/api/requests/:id/status', auth(), async (req, res) => {
    const r = await owned(req);
    const d = z
      .object({
        status: z.enum([
          'rejected',
          'cancelled',
          'en_route',
          'arrived',
          'in_progress',
          'awaiting_confirmation',
          'completed',
        ]),
        note: z.string().trim().max(300).default(''),
      })
      .parse(req.body);

    const rules =
      req.user.role === 'client'
        ? {
            pending: ['cancelled'],
            quoted: ['cancelled'],
            accepted: ['cancelled'],
            contracted: ['cancelled'],
            awaiting_confirmation: ['completed'],
          }
        : {
            pending: ['rejected'],
            quoted: ['rejected'],
            accepted: ['en_route', 'cancelled'],
            contracted: ['en_route', 'cancelled'],
            en_route: ['arrived'],
            arrived: ['in_progress'],
            in_progress: ['awaiting_confirmation'],
          };

    if (['rejected', 'cancelled'].includes(d.status) && d.note.length < 5) {
      failDomain('Indica brevemente el motivo.', 422);
    }

    await withProfessionalLock(pool, r.professional_id, async (cn) => {
      const [[current]] = await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE', [r.id]);
      if (!rules[current.status]?.includes(d.status)) {
        failDomain('Esta acción ya no está disponible para el estado actual. Actualiza la solicitud.');
      }
      if (current.booking_start) {
        const startMs = parseLimaMs(current.booking_start);
        if (Number.isFinite(startMs)) {
          if (d.status === 'en_route' && Date.now() < startMs - 2 * 60 * 60 * 1000) {
            failDomain(
              'Aún no es la fecha del horario confirmado. Podrás iniciar el desplazamiento desde 2 horas antes de la cita.',
            );
          }
          if (['arrived', 'in_progress', 'awaiting_confirmation'].includes(d.status) && Date.now() < startMs - 60 * 60 * 1000) {
            failDomain('No puedes registrar la llegada ni iniciar el trabajo antes del horario confirmado.');
          }
        }
      }
      await recordRequestEvent(cn, r, req.user, d.status, d.note);
      if (current.status === 'en_route') await clearTracking(cn, r.id);
      if (['cancelled', 'rejected'].includes(d.status)) {
        await cn.execute("UPDATE quotes SET status='superseded' WHERE request_id=? AND status='pending'", [r.id]);
      }
      const recipientId = req.user.id === r.client_id ? r.professional_id : r.client_id;
      await notify(cn, {
        userId: recipientId,
        requestId: r.id,
        kind: 'status',
        title: `Estado actualizado · ${ref(r.id)}`,
        body: statusNotice[d.status] || `${req.user.name} actualizó la solicitud.`,
        link: `/solicitud?id=${r.id}`,
      });
    });

    res.json({ message: 'El estado de la solicitud se actualizó.' });
  });

  app.post('/api/requests/:id/review', auth('client'), async (req, res) => {
    const r = await owned(req);
    const d = z
      .object({
        rating: z.number().int().min(1).max(5),
        comment: z.string().trim().max(1000).optional().default(''),
      })
      .parse(req.body);

    await withProfessionalLock(pool, r.professional_id, async (cn) => {
      const [[current]] = await cn.execute('SELECT status FROM requests WHERE id=? FOR UPDATE', [r.id]);
      if (current.status !== 'completed') failDomain('Solo puedes calificar servicios finalizados.');
      const [[existing]] = await cn.execute('SELECT id FROM reviews WHERE request_id=?', [r.id]);
      if (existing) failDomain('Ya registraste una reseña para este servicio.');
      await cn.execute('INSERT INTO reviews(request_id,rating,comment) VALUES(?,?,?)', [r.id, d.rating, d.comment]);
      await notify(cn, {
        userId: r.professional_id,
        requestId: r.id,
        kind: 'review',
        title: `Nueva reseña (${d.rating}/5) · ${ref(r.id)}`,
        body: `${req.user.name} calificó tu servicio con ${d.rating} de 5 estrellas.`,
        link: `/solicitud?id=${r.id}`,
      });
    });

    res.status(201).json({ message: 'Gracias por compartir tu experiencia.' });
  });

  app.get('/api/professionals/:id/reviews', async (req, res) => {
    const pid = z.coerce.number().int().positive().parse(req.params.id);
    const [reviews] = await pool.execute(
      'SELECT v.id,v.rating,v.comment,v.created_at,SUBSTRING_INDEX(u.name," ",1) client_name FROM reviews v JOIN requests r ON r.id=v.request_id JOIN users u ON u.id=r.client_id WHERE r.professional_id=? ORDER BY v.id DESC LIMIT 50',
      [pid],
    );
    res.json({ reviews });
  });
}
