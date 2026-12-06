import { z } from 'zod';
import { ApiError } from '../../core/errors.js';
import { id } from '../../core/validators.js';

export function computeRecognitionLevel({ approvedCredentials, rating, reviewCount }) {
  const creds = Number(approvedCredentials || 0);
  const score = Number(rating || 0);
  const reviews = Number(reviewCount || 0);
  if (creds < 1) return null;
  if (score >= 4.8 && reviews >= 15) return 'expert';
  if (score >= 4.5 && reviews >= 5) return 'featured';
  return 'verified';
}

const reviewsSummarySql =
  'LEFT JOIN (SELECT r.professional_id,ROUND(AVG(v.rating),1) rating,COUNT(*) review_count FROM reviews v JOIN requests r ON r.id=v.request_id GROUP BY r.professional_id) v ON v.professional_id=u.id';
const credentialsSummarySql =
  "LEFT JOIN (SELECT professional_id,COUNT(*) approved_credentials FROM professional_credentials WHERE status='approved' GROUP BY professional_id) cred ON cred.professional_id=u.id";

async function queryProfessionals(pool, where, args, sort = 'name', page = 1, limit = 12) {
  const offset = (page - 1) * limit;
  const orderSql =
    {
      name: 'u.name,u.id',
      rating: 'COALESCE(v.rating,0) DESC,COALESCE(v.review_count,0) DESC,u.id',
      experience: 'p.experience_years DESC,u.id',
    }[sort] || 'u.name,u.id';

  const [rows] = await pool.execute(
    `SELECT u.id,u.name,u.district,p.bio,p.experience_years,p.available,
     EXISTS(SELECT 1 FROM user_profile_extras e WHERE e.user_id=u.id AND e.photo_mime IS NOT NULL) has_photo,
     COALESCE(v.rating,0) rating,COALESCE(v.review_count,0) review_count,
     COALESCE(cred.approved_credentials,0) approved_credentials
     FROM users u
     JOIN professional_profiles p ON p.user_id=u.id
     ${reviewsSummarySql} ${credentialsSummarySql}
     WHERE u.email_verified=1 AND (${where})
     ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
    [...args, limit, offset],
  );
  if (!rows.length) return [];

  const [categories] = await pool.query(
    'SELECT pc.professional_id,c.id,c.name,c.slug FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE c.enabled=1 AND pc.professional_id IN (?)',
    [rows.map((x) => x.id)],
  );

  return rows.map((r) => {
    const rating = Number(r.rating);
    const reviewCount = Number(r.review_count);
    const approvedCredentials = Number(r.approved_credentials || 0);
    return {
      ...r,
      available: Boolean(r.available),
      has_photo: Boolean(r.has_photo),
      rating,
      review_count: reviewCount,
      approved_credentials: approvedCredentials,
      recognition_level: computeRecognitionLevel({ approvedCredentials, rating, reviewCount }),
      categories: categories.filter((c) => c.professional_id === r.id).map(({ professional_id, ...c }) => c),
    };
  });
}

/**
 * Registra endpoints públicos de categorías y búsqueda/detalle de profesionales.
 */
export function registerCatalogRoutes(app, pool) {
  app.get('/api/categories', async (req, res) => {
    const [categories] = await pool.query('SELECT id,name,slug,description FROM categories WHERE enabled=1 ORDER BY id');
    res.json({ categories });
  });

  app.get('/api/professionals', async (req, res) => {
    const q = z.string().max(100).parse(req.query.q || '').trim();
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    const limit = z.coerce.number().int().min(1).max(100).default(12).parse(req.query.limit);
    const args = [];
    let where =
      'u.role="professional" AND EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1)';

    if (req.query.category) {
      where +=
        ' AND EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1 AND c.slug=?)';
      args.push(z.string().max(80).parse(req.query.category));
    }
    if (q) {
      where +=
        ' AND (u.name LIKE ? OR p.bio LIKE ? OR EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1 AND c.name LIKE ?))';
      args.push(...Array(3).fill(`%${q}%`));
    }
    if (req.query.district) {
      where += ' AND u.district LIKE ?';
      args.push('%' + z.string().trim().max(100).parse(req.query.district) + '%');
    }
    if (req.query.available === 'true') where += ' AND p.available=1';

    let needsReviews = false;
    if (req.query.min_rating) {
      needsReviews = true;
      where += ' AND COALESCE(v.rating,0)>=?';
      args.push(z.coerce.number().min(0).max(5).parse(req.query.min_rating));
    }

    const sort = z.enum(['name', 'rating', 'experience']).default('name').parse(req.query.sort);
    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) total FROM users u JOIN professional_profiles p ON p.user_id=u.id ${needsReviews ? reviewsSummarySql : ''} WHERE u.email_verified=1 AND (${where})`,
      args,
    );
    const list = await queryProfessionals(pool, where, args, sort, page, limit);
    const totalCount = Number(total);
    res.json({ professionals: list, page, limit, total: totalCount, hasNext: (page - 1) * limit + list.length < totalCount });
  });

  app.get('/api/professionals/:id', async (req, res) => {
    const [professional] = await queryProfessionals(pool, 'u.id=? AND u.role="professional"', [id(req.params.id)], 'name', 1, 1);
    if (!professional) throw new ApiError(404, 'No encontramos este profesional.');
    res.json({ professional });
  });
}
