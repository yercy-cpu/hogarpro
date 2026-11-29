import { z } from 'zod';

const periods = z.enum(['7','30','all']).default('all');

const input = z.object({
 page: z.coerce.number().int().min(1).max(10000).default(1),
 q: z.string().trim().max(100).default(''),
 filter: z.string().max(32).default(''),
 period: periods,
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
    (SELECT COUNT(*) FROM service_incidents WHERE status<>'resolved') unresolved_incidents`);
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
   totals, available:Number(current.available), unresolvedIncidents:Number(current.unresolved_incidents), today:current.today,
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
   fields: 'r.id,c.name category,r.status,r.created_at,r.booking_start',
   from: 'requests r JOIN categories c ON c.id=r.category_id',
   where: '(c.name LIKE ? OR CAST(r.id AS CHAR) LIKE ?)',
   order: 'r.id DESC',
  },
  quotes: {
   fields: 'q.id,q.request_id,c.name category,q.status,q.amount,q.starts_at,q.created_at',
   from: 'quotes q JOIN requests r ON r.id=q.request_id JOIN categories c ON c.id=r.category_id',
   where: '(c.name LIKE ? OR CAST(q.request_id AS CHAR) LIKE ?)',
   order: 'q.id DESC',
  },
 };
 for (const [section, query] of Object.entries(listings)) {
  app.get('/api/admin/' + section, admin, async (req, res) => {
   const {page, q, filter, period} = input.parse(req.query);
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
   const [rows] = await pool.execute(
    `SELECT ${query.fields} FROM ${query.from} WHERE ${where} ORDER BY ${query.order} LIMIT ? OFFSET ?`,
    [...args, pageSize + 1, (page - 1) * pageSize],
   );
   const [[{total}]] = await pool.execute(`SELECT COUNT(*) total FROM ${query.from} WHERE ${where}`,args);
   res.json({ rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize, total:Number(total) });
  });
 }
}
