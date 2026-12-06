import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';

/**
 * Aplica middlewares transversales de seguridad HTTP, parsing, orígenes permitidos y rate limiting.
 */
export function applySecurityMiddleware(app, { origins }) {
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) {
    const tp = process.env.TRUST_PROXY.trim();
    app.set('trust proxy', /^\d+$/.test(tp) ? Number(tp) : tp === 'true' ? true : tp === 'false' ? false : tp);
  }
  app.use(helmet());
  app.use(express.json({ limit: '9mb' }));
  app.use(cookieParser());
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin && !origins.includes(req.headers.origin)) {
      return res.status(403).json({ error: 'Origen de solicitud no permitido.' });
    }
    next();
  });
  app.use(
    '/api/auth',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 80,
      skip: (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Demasiados intentos. Espera unos minutos antes de volver a intentar.' },
    }),
  );
}
