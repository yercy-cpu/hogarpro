import { z } from 'zod';
import {
  clockSchema,
  dateSchema,
  failDomain,
  isFutureLima,
  minute,
  recordRequestEvent,
  scheduleFits,
  time,
  withProfessionalLock,
} from '../schedule/schedule.service.js';

const ref = (requestId) => `HP-${String(requestId).padStart(4, '0')}`;

/**
 * Registra endpoints de emisión y respuesta (aceptar/rechazar) de cotizaciones.
 */
export function registerQuoteRoutes(app, pool, { auth, owned, notifyUser }) {
  const notify = notifyUser || (async () => {});

  app.post('/api/requests/:id/quotes', auth('professional'), async (req, res) => {
    const r = await owned(req);
    const d = z
      .object({
        amount: z
          .number()
          .min(1)
          .max(100000)
          .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001),
        scope: z.string().trim().min(10).max(1500),
        conditions: z.string().trim().min(5).max(1000),
        date: dateSchema,
        time: clockSchema,
        duration: z.number().int().min(30).max(480),
      })
      .parse(req.body);

    const start = d.date + ' ' + d.time + ':00';
    const minutes = minute(d.time) + d.duration;
    if (minutes >= 1440 || !isFutureLima(start)) {
      failDomain('Elige una fecha y hora futuras válidas.', 422);
    }
    const end = d.date + ' ' + time(minutes) + ':00';

    const quote = await withProfessionalLock(pool, r.professional_id, async (cn) => {
      const [[current]] = await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE', [r.id]);
      if (!['pending', 'quoted'].includes(current.status)) {
        failDomain('Esta solicitud ya no admite cotizaciones.');
      }
      await scheduleFits(cn, r.professional_id, start, end, r.id);
      await cn.execute("UPDATE quotes SET status='superseded' WHERE request_id=? AND status='pending'", [r.id]);
      const [q] = await cn.execute(
        'INSERT INTO quotes(request_id,amount,scope,conditions,starts_at,ends_at) VALUES(?,?,?,?,?,?)',
        [r.id, d.amount, d.scope, d.conditions, start, end],
      );
      await recordRequestEvent(cn, r, req.user, 'quoted', 'Cotización enviada.');
      await notify(cn, {
        userId: r.client_id,
        requestId: r.id,
        kind: 'quote',
        title: `Cotización recibida · ${ref(r.id)}`,
        body: `${req.user.name} envió una propuesta por S/ ${d.amount.toFixed(2)}.`,
        link: `/solicitud?id=${r.id}#cotizacion`,
      });
      return q.insertId;
    });

    res.status(201).json({ id: quote });
  });

  app.post('/api/requests/:id/quotes/:quoteId/respond', auth('client'), async (req, res) => {
    const r = await owned(req);
    const qid = z.coerce.number().int().positive().parse(req.params.quoteId);
    const d = z.object({ accept: z.boolean() }).parse(req.body);

    await withProfessionalLock(pool, r.professional_id, async (cn) => {
      const [[current]] = await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE', [r.id]);
      const [[q]] = await cn.execute('SELECT * FROM quotes WHERE id=? AND request_id=? FOR UPDATE', [qid, r.id]);
      if (current.status !== 'quoted' || q?.status !== 'pending') {
        failDomain('La cotización cambió. Actualiza la solicitud.');
      }
      if (d.accept) {
        if (!isFutureLima(q.starts_at)) {
          failDomain('El horario de la cotización ya pasó. Solicita una nueva propuesta.');
        }
        const [[p]] = await cn.execute('SELECT available FROM professional_profiles WHERE user_id=?', [
          r.professional_id,
        ]);
        if (!p.available) failDomain('El profesional pausó su disponibilidad.');
        await scheduleFits(cn, r.professional_id, q.starts_at, q.ends_at, r.id);
        await cn.execute('UPDATE requests SET booking_start=?,booking_end=? WHERE id=?', [
          q.starts_at,
          q.ends_at,
          r.id,
        ]);
      }
      await cn.execute('UPDATE quotes SET status=? WHERE id=?', [d.accept ? 'accepted' : 'rejected', qid]);
      await recordRequestEvent(
        cn,
        r,
        req.user,
        d.accept ? 'contracted' : 'pending',
        d.accept
          ? 'Cotización aceptada y contratación confirmada.'
          : 'El cliente rechazó la cotización. Puede recibir una nueva propuesta.',
      );
      await notify(cn, {
        userId: r.professional_id,
        requestId: r.id,
        kind: 'status',
        title: `${d.accept ? 'Cotización aceptada' : 'Cotización rechazada'} · ${ref(r.id)}`,
        body: `${req.user.name} ${d.accept ? 'aceptó tu cotización y confirmó la contratación.' : 'rechazó la cotización. Puedes enviar una nueva propuesta.'}`,
        link: `/solicitud?id=${r.id}`,
      });
    });

    res.json({ message: 'Respuesta guardada.' });
  });
}
