import { z } from 'zod';
import { ApiError } from '../../core/errors.js';
import { digest } from '../../core/session.js';
import { id, requestSchema, requestStatusFilter } from '../../core/validators.js';

const contactStatuses = "'accepted','contracted','en_route','arrived','in_progress','awaiting_confirmation'";
const requestSelect = `SELECT r.*,c.name category_name,u.name client_name,p.name professional_name,
 CASE WHEN r.status IN (${contactStatuses}) THEN u.phone ELSE '' END client_phone,
 CASE WHEN r.status IN (${contactStatuses}) THEN p.phone ELSE '' END professional_phone,
 EXISTS(SELECT 1 FROM reviews v WHERE v.request_id=r.id) has_review
 FROM requests r JOIN categories c ON c.id=r.category_id JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id`;

export async function requestExtras(pool, r) {
  const [quotes] = await pool.execute('SELECT * FROM quotes WHERE request_id=? ORDER BY id DESC', [r.id]);
  const [[review]] = await pool.execute('SELECT * FROM reviews WHERE request_id=?', [r.id]);
  return { ...r, quotes: quotes.map((q) => ({ ...q, amount: Number(q.amount) })), review: review || null };
}

export function createRequestOwnership(pool) {
  return async function owned(req) {
    const [[r]] = await pool.execute(`${requestSelect} WHERE r.id=?`, [id(req.params.id)]);
    if (!r || (r.client_id !== req.user.id && r.professional_id !== req.user.id)) {
      throw new ApiError(404, 'No encontramos esta solicitud en tu cuenta.');
    }
    return r;
  };
}

/**
 * Registra endpoints CRUD de solicitudes de servicio, adjuntos e idempotencia.
 */
export function registerRequestRoutes(app, pool, { auth, owned, notifyUser }) {
  app.get('/api/requests', auth(), async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    const limit = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.limit);
    const status = requestStatusFilter.parse(req.query.status || 'all');
    const q = z.string().trim().max(100).parse(req.query.q || '');
    const field = req.user.role === 'client' ? 'client_id' : 'professional_id';

    const [grouped] = await pool.execute(`SELECT status,COUNT(*) total FROM requests WHERE ${field}=? GROUP BY status`, [
      req.user.id,
    ]);
    const counts = Object.fromEntries(grouped.map((row) => [row.status, Number(row.total)]));
    const totalAll = grouped.reduce((sum, row) => sum + Number(row.total), 0);

    let where = status === 'all' ? `r.${field}=?` : `r.${field}=? AND r.status=?`;
    const args = status === 'all' ? [req.user.id] : [req.user.id, status];
    if (q) {
      if (/^HP-0*\d+$/i.test(q)) {
        where += ' AND r.id=?';
        args.push(Number(q.slice(3)));
      } else {
        const term = '%' + q.replace(/[!%_]/g, '!$&') + '%';
        where +=
          " AND (CAST(r.id AS CHAR) LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!' OR c.name LIKE ? ESCAPE '!')";
        args.push(term, term, term, term);
      }
    }

    let total = status === 'all' ? totalAll : counts[status] || 0;
    if (q) {
      const [[countRow]] = await pool.execute(
        `SELECT COUNT(*) total FROM requests r JOIN categories c ON c.id=r.category_id JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id WHERE ${where}`,
        args,
      );
      total = Number(countRow.total);
    }

    const [requests] = await pool.execute(`${requestSelect} WHERE ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`, [
      ...args,
      limit,
      (page - 1) * limit,
    ]);
    res.json({ requests, page, limit, total, hasNext: (page - 1) * limit + requests.length < total, totalAll, counts });
  });

  app.get('/api/requests/:id', auth(), async (req, res) => {
    const r = await owned(req);
    const [events] = await pool.execute(
      'SELECT e.id,e.status,e.note,e.created_at,u.name actor_name FROM request_events e JOIN users u ON u.id=e.actor_id WHERE e.request_id=? ORDER BY e.id',
      [r.id],
    );
    const [attachments] = await pool.execute('SELECT id,filename,mime_type FROM request_attachments WHERE request_id=?', [
      r.id,
    ]);
    res.json({ request: { ...(await requestExtras(pool, r)), events, attachments } });
  });

  app.get('/api/requests/:id/attachments/:attachmentId', auth(), async (req, res) => {
    const r = await owned(req);
    const [[a]] = await pool.execute('SELECT mime_type,data FROM request_attachments WHERE request_id=? AND id=?', [
      r.id,
      id(req.params.attachmentId),
    ]);
    if (!a) throw new ApiError(404, 'Archivo no encontrado.');
    res.type(a.mime_type).send(a.data);
  });

  app.post('/api/requests', auth('client'), async (req, res) => {
    const { submission_key: key, ...d } = requestSchema.parse(req.body);
    const fingerprint = key ? digest(JSON.stringify(d)) : null;
    const cn = await pool.getConnection();
    let requestId;
    try {
      await cn.beginTransaction();
      if (key) {
        await cn.execute(
          `INSERT INTO request_submissions(client_id,submission_key,payload_hash) VALUES(?,?,?)
           ON DUPLICATE KEY UPDATE submission_key=submission_key`,
          [req.user.id, key, fingerprint],
        );
        const [[submission]] = await cn.execute(
          'SELECT payload_hash,request_id FROM request_submissions WHERE client_id=? AND submission_key=? FOR UPDATE',
          [req.user.id, key],
        );
        if (submission.payload_hash !== fingerprint) {
          throw new ApiError(409, 'Este envío ya se usó con otros datos. Vuelve a abrir el formulario.');
        }
        if (submission.request_id) {
          await cn.commit();
          return res.status(200).json({ id: submission.request_id, message: 'Tu solicitud fue enviada.' });
        }
      }

      const [[professional]] = await cn.execute(
        `SELECT pp.user_id,pp.available FROM professional_profiles pp
         JOIN users u ON u.id=pp.user_id AND u.email_verified=1 JOIN professional_categories pc ON pc.professional_id=pp.user_id
         WHERE pp.user_id=? AND pc.category_id=?`,
        [d.professional_id, d.category_id],
      );
      if (!professional) throw new ApiError(422, 'El profesional no atiende la categoría seleccionada.', 'professional_id');
      if (!professional.available) {
        throw new ApiError(409, 'El profesional pausó sus solicitudes. Elige otra opción.', 'professional_id');
      }

      if (d.preferred_when === 'scheduled') {
        const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });
        const date = new Date(`${d.preferred_date}T${d.preferred_time}:00-05:00`);
        const calendar = new Date(`${d.preferred_date}T12:00:00Z`);
        if (
          !Number.isFinite(date.getTime()) ||
          !Number.isFinite(calendar.getTime()) ||
          calendar.toISOString().slice(0, 10) !== d.preferred_date ||
          d.preferred_date < day ||
          date.getTime() < Date.now()
        ) {
          throw new ApiError(422, 'Elige una fecha y hora futuras válidas.', 'preferred_date');
        }
      }

      const files = d.attachments.map((attachment) => {
        const match = attachment.data.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) throw new ApiError(422, 'Adjunta imágenes JPG, PNG o WebP.', 'attachments');
        const data = Buffer.from(match[2], 'base64');
        const valid =
          match[1] === 'image/png'
            ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : match[1] === 'image/jpeg'
              ? data[0] === 255 && data[1] === 216 && data[2] === 255
              : data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP';
        if (!valid || !data.length || data.length > 2 * 1024 * 1024) {
          throw new ApiError(422, 'Cada imagen debe ser válida y pesar como máximo 2 MB.', 'attachments');
        }
        return { name: attachment.name, mime: match[1], data };
      });

      const [[category]] = await cn.execute('SELECT id FROM categories WHERE id=? AND enabled=1 FOR UPDATE', [
        d.category_id,
      ]);
      if (!category) throw new ApiError(409, 'Esta categoría ya no recibe nuevas solicitudes.', 'category_id');

      const [inserted] = await cn.execute(
        `INSERT INTO requests(client_id,professional_id,category_id,description,address,district,reference,preferred_when,preferred_date,preferred_time)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
        [
          req.user.id,
          d.professional_id,
          d.category_id,
          d.description,
          d.address,
          d.district,
          d.reference,
          d.preferred_when,
          d.preferred_when === 'scheduled' ? d.preferred_date : null,
          d.preferred_when === 'scheduled' ? d.preferred_time : null,
        ],
      );
      requestId = inserted.insertId;

      if (d.destination) {
        await cn.execute('INSERT INTO request_tracking(request_id,destination_lat,destination_lng) VALUES(?,?,?)', [
          requestId,
          d.destination.lat,
          d.destination.lng,
        ]);
      }
      await cn.execute('INSERT INTO request_events(request_id,actor_id,status,note) VALUES(?,?,?,?)', [
        requestId,
        req.user.id,
        'pending',
        'Solicitud enviada al profesional.',
      ]);
      await notifyUser(cn, {
        userId: d.professional_id,
        requestId,
        kind: 'request',
        title: `Nueva solicitud · HP-${String(requestId).padStart(4, '0')}`,
        body: `${req.user.name} solicita atención en ${d.district}.`,
        link: `/solicitud?id=${requestId}`,
      });
      for (const file of files) {
        await cn.execute('INSERT INTO request_attachments(request_id,filename,mime_type,data) VALUES(?,?,?,?)', [
          requestId,
          file.name,
          file.mime,
          file.data,
        ]);
      }
      if (key) {
        await cn.execute('UPDATE request_submissions SET request_id=? WHERE client_id=? AND submission_key=?', [
          requestId,
          req.user.id,
          key,
        ]);
      }
      await cn.commit();
    } catch (error) {
      await cn.rollback();
      throw error;
    } finally {
      cn.release();
    }
    res.status(201).json({ id: requestId, message: 'Tu solicitud fue enviada.' });
  });
}
