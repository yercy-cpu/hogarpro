import { z } from 'zod';

const periods = z.enum(['7','30','all']).default('all');

const input = z.object({
 page: z.coerce.number().int().min(1).max(10000).default(1),
 q: z.string().trim().max(100).default(''),
 filter: z.string().max(32).default(''),
 period: periods,
 sort: z.enum(['newest','oldest']).default('newest'),
});
const pageSize = 25;
const active = "('contracted','en_route','arrived','in_progress','awaiting_confirmation')";
const requestStates = ['pending','accepted','rejected','cancelled','completed','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation'];
const quoteStates = ['pending','accepted','rejected','superseded'];
const localDate = 'DATE(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR))';
function dateRange(period) {
 if (period === 'all') return '';
 const days = period === '7' ? 6 : 29;
 return ` AND r.created_at >= DATE_ADD(DATE_SUB(${localDate}, INTERVAL ${days} DAY), INTERVAL 5 HOUR)
          AND r.created_at < DATE_ADD(DATE_ADD(${localDate}, INTERVAL 1 DAY), INTERVAL 5 HOUR)`;
}

export function registerAdmin(app, pool, auth) {
 const admin = auth('admin');
 app.get('/api/admin/overview', admin, async (req, res) => {
  const period = periods.parse(req.query.period);
  const localDay = 'DATE(DATE_SUB(r.created_at, INTERVAL 5 HOUR))';
  const bucket = period === 'all' ? `DATE_SUB(${localDay}, INTERVAL WEEKDAY(${localDay}) DAY)` : localDay;
  const [[current]] = await pool.query(`
   SELECT ${localDate} today,
    (SELECT COUNT(*) FROM professional_profiles p JOIN users u ON u.id=p.user_id
     WHERE p.available=1 AND u.role='professional') available,
    (SELECT COUNT(*) FROM service_incidents WHERE status<>'resolved') unresolved_incidents,
    (SELECT COUNT(*) FROM professional_credentials WHERE status='pending') pending_credentials`);
  const [groups] = await pool.query(`
   SELECT ${bucket} bucket,r.status,c.id category_id,c.name category,COUNT(*) total
   FROM requests r JOIN categories c ON c.id=r.category_id
   WHERE 1=1 ${dateRange(period)}
   GROUP BY bucket,r.status,c.id,c.name ORDER BY bucket`);
  const totals = {requests:0,completed:0,cancelled:0};
  const states = new Map();
  const categories = new Map();
  const series = new Map();
  for (const item of groups) {
   const count = Number(item.total);
   totals.requests += count;
   if (item.status === 'completed') totals.completed += count;
   if (item.status === 'cancelled') totals.cancelled += count;
   states.set(item.status,(states.get(item.status)||0)+count);
   categories.set(item.category_id,{name:item.category,total:(categories.get(item.category_id)?.total||0)+count});
   series.set(item.bucket,(series.get(item.bucket)||0)+count);
  }
  const [activity] = await pool.query(`
   SELECT e.id,e.request_id,e.status,e.created_at,c.name category
   FROM (
    SELECT re.id,re.request_id,re.status,re.created_at,
     ROW_NUMBER() OVER (PARTITION BY re.request_id ORDER BY re.created_at DESC,re.id DESC) position
    FROM request_events re
   ) e JOIN requests r ON r.id=e.request_id JOIN categories c ON c.id=r.category_id
   WHERE e.position=1 ${dateRange(period)}
   ORDER BY e.created_at DESC,e.id DESC LIMIT 5`);
  res.json({
   totals, available:Number(current.available), unresolvedIncidents:Number(current.unresolved_incidents), pendingCredentials:Number(current.pending_credentials), today:current.today,
   states:[...states].map(([status,total])=>({status,total})).sort((a,b)=>b.total-a.total||a.status.localeCompare(b.status)),
   categories:[...categories.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name)).slice(0,6),
   series:[...series].map(([date,total])=>({date,total})),
   activity,
  });
 });

 const listings = {
  users: {
   fields: 'u.id,u.name,u.email,u.phone,u.role,u.district,u.email_verified,p.available',
   from: 'users u LEFT JOIN professional_profiles p ON p.user_id=u.id',
   where: "u.role IN ('client','professional') AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.district LIKE ?)",
   order: 'u.id DESC',
  },
  categories: {
   fields: 'c.id,c.name,c.slug,c.description,c.enabled,(SELECT COUNT(*) FROM professional_categories pc WHERE pc.category_id=c.id) professionals',
   from: 'categories c',
   where: '(c.name LIKE ? OR c.slug LIKE ?)',
   order: 'c.name,c.id',
  },
  requests: {
   fields: 'r.id,c.name category,u.name client_name,p.name professional_name,r.status,r.created_at,r.booking_start',
   from: 'requests r JOIN categories c ON c.id=r.category_id JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id',
   where: '(c.name LIKE ? OR u.name LIKE ? OR p.name LIKE ? OR CAST(r.id AS CHAR) LIKE ?)',
   order: 'r.id DESC',
  },
  quotes: {
   fields: 'q.id,q.request_id,c.name category,q.status,q.amount,q.starts_at,q.created_at',
   from: 'quotes q JOIN requests r ON r.id=q.request_id JOIN categories c ON c.id=r.category_id',
   where: '(c.name LIKE ? OR CAST(q.id AS CHAR) LIKE ? OR CAST(q.request_id AS CHAR) LIKE ?)',
   order: 'q.id DESC',
  },
 };
 for (const [section, query] of Object.entries(listings)) {
  app.get('/api/admin/' + section, admin, async (req, res) => {
   const {page, q, filter, period, sort} = input.parse(req.query);
   const search = (section === 'requests' || section === 'quotes') && /^HP-0*\d+$/i.test(q)
    ? String(Number(q.slice(3))) : q;
   const term = '%' + search.replace(/[!%_]/g, '!$&') + '%';
   let where = query.where.replaceAll('LIKE ?', "LIKE ? ESCAPE '!'");
   if (section === 'requests') where += dateRange(period);
   const likeCount = (query.where.match(/LIKE \?/g) || []).length;
   const args = Array(likeCount).fill(term);
   if (search !== q) {
    where += section === 'requests' ? ' AND r.id=?' : ' AND q.request_id=?';
    args.push(search);
   }
   if (filter) {
    if (section === 'users') {
     const role = z.enum(['client','professional','available','verified','unverified']).parse(filter);
     if (role === 'verified' || role === 'unverified') {
      where += ' AND u.email_verified=?';
      args.push(role === 'verified' ? 1 : 0);
     } else {
      where += ' AND u.role=?';
      args.push(role === 'available' ? 'professional' : role);
      if (role === 'available') where += ' AND p.available=1';
     }
    } else if (section === 'requests' && filter === 'active') {
     where += ` AND r.status IN ${active}`;
    } else if (section === 'requests' || section === 'quotes') {
     where += section === 'requests' ? ' AND r.status=?' : ' AND q.status=?';
     args.push(z.enum(section === 'requests' ? requestStates : quoteStates).parse(filter));
    } else {
     z.literal('').parse(filter);
    }
   }
   const orderBy = section === 'requests' ? (sort === 'oldest' ? 'r.created_at ASC, r.id ASC' : 'r.created_at DESC, r.id DESC') : query.order;
   const [rows] = await pool.execute(
    `SELECT ${query.fields} FROM ${query.from} WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...args, pageSize + 1, (page - 1) * pageSize],
   );
   const [[{total}]] = await pool.execute(`SELECT COUNT(*) total FROM ${query.from} WHERE ${where}`,args);
   res.json({ rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize, total:Number(total) });
  });
 }

 app.patch('/api/admin/users/:id/availability', admin, async (req, res) => {
  const userId = z.coerce.number().int().positive().max(4294967295).parse(req.params.id);
  const { available } = z.object({ available: z.boolean() }).parse(req.body);
  const [[profile]] = await pool.execute('SELECT user_id FROM professional_profiles WHERE user_id=?', [userId]);
  if (!profile) {
   return res.status(404).json({ error: 'No encontramos este profesional.' });
  }
  await pool.execute('UPDATE professional_profiles SET available=? WHERE user_id=?', [available ? 1 : 0, userId]);
  res.json({ id: userId, available });
 });

 app.get('/api/admin/requests/:code', admin, async (req, res) => {
  const match = /^(?:HP-)?0*(\d{1,10})$/i.exec(String(req.params.code || '').trim());
  const requestId = match ? Number(match[1]) : 0;
  if (!Number.isSafeInteger(requestId) || requestId < 1) {
   return res.status(400).json({ error: 'Código de solicitud no válido.' });
  }
  const [[request]] = await pool.execute(
   `SELECT r.*,c.name category_name,
     u.name client_name,u.email client_email,u.phone client_phone,
     p.name professional_name,p.email professional_email,p.phone professional_phone
    FROM requests r
    JOIN categories c ON c.id=r.category_id
    JOIN users u ON u.id=r.client_id
    JOIN users p ON p.id=r.professional_id
    WHERE r.id=?`,
   [requestId],
  );
  if (!request) {
   return res.status(404).json({ error: 'No encontramos esta solicitud.' });
  }
  const [quotes] = await pool.execute(
   'SELECT id,amount,scope,conditions,starts_at,ends_at,status,created_at FROM quotes WHERE request_id=? ORDER BY id DESC',
   [requestId],
  );
  const [events] = await pool.execute(
   `SELECT e.id,e.status,e.note,e.created_at,u.name actor_name,u.role actor_role
    FROM request_events e JOIN users u ON u.id=e.actor_id
    WHERE e.request_id=? ORDER BY e.id`,
   [requestId],
  );
  const [incidents] = await pool.execute(
   `SELECT i.id,i.kind,i.status,i.description,i.created_at,i.updated_at,u.role reporter_role,u.name reporter_name
    FROM service_incidents i JOIN users u ON u.id=i.reporter_id
    WHERE i.request_id=? ORDER BY i.id DESC`,
   [requestId],
  );
  const [[review]] = await pool.execute(
   'SELECT id,rating,comment,created_at FROM reviews WHERE request_id=?',
   [requestId],
  );
  const [attachments] = await pool.execute(
   'SELECT id,filename,mime_type FROM request_attachments WHERE request_id=? ORDER BY id',
   [requestId],
  );
  res.json({
   request,
   quotes: quotes.map(q => ({ ...q, amount: Number(q.amount) })),
   events,
   incidents,
   review: review || null,
   attachments,
  });
 });
}
