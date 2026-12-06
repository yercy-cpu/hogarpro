import express from 'express';
import { ApiError, registerErrorHandlers } from './core/errors.js';
import { applySecurityMiddleware } from './core/security.js';
import { publicUser, createSessionManager } from './core/session.js';
import { id } from './core/validators.js';
import { emailVerification } from './modules/auth/email-verification.js';
import { registerPasswordReset } from './modules/auth/password-reset.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { computeRecognitionLevel, registerCatalogRoutes } from './modules/catalog/catalog.routes.js';
import { registerCatalogManagement } from './modules/catalog/admin-catalog.js';
import { registerProfileRoutes } from './modules/account/profile.routes.js';
import { registerCredentials } from './modules/account/credentials.js';
import { createRequestOwnership, registerRequestRoutes } from './modules/requests/requests.routes.js';
import { registerQuoteRoutes } from './modules/requests/quotes.routes.js';
import { registerLifecycleRoutes } from './modules/requests/lifecycle.routes.js';
import { registerTracking } from './modules/requests/tracking.js';
import { registerScheduleRoutes } from './modules/schedule/schedule.routes.js';
import { registerMessages } from './modules/communication/messages.js';
import { notifyUser, registerNotifications } from './modules/communication/notifications.js';
import { registerIncidents } from './modules/incidents/incidents.js';
import { registerAdmin } from './modules/admin/admin.routes.js';

export { computeRecognitionLevel };

/**
 * Construye la aplicación Express ensamblando infraestructura transversal (core/)
 * y módulos de dominio (modules/), manteniendo compatibilidad con server.js y tests.
 */
export function createApp(
  pool,
  {
    origins = (process.env.FRONTEND_ORIGINS || 'http://localhost:4321,http://127.0.0.1:4321').split(','),
    production = process.env.NODE_ENV === 'production',
    verification = {},
    passwordReset = {},
  } = {},
) {
  const app = express();
  applySecurityMiddleware(app, { origins });

  const { auth, session, clearSession, writeSessionCookie } = createSessionManager(app, pool, { production });
  const email = emailVerification(pool, { production, ApiError, session, publicUser, ...verification });
  const owned = createRequestOwnership(pool);

  app.get('/api/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  });

  // Identidad, verificación y recuperación de cuenta
  email.register(app);
  registerPasswordReset(app, pool, { production, ApiError, ...passwordReset });
  registerAuthRoutes(app, pool, { email, session, clearSession, writeSessionCookie });

  // Catálogo público y perfil/credenciales de cuenta
  registerCatalogRoutes(app, pool);
  registerProfileRoutes(app, pool, { auth });
  registerCredentials(app, pool, { auth, ApiError });

  // Solicitudes, cotizaciones, seguimiento, agenda y ciclo de vida
  registerRequestRoutes(app, pool, { auth, owned, notifyUser });
  registerScheduleRoutes(app, pool, { auth });
  registerQuoteRoutes(app, pool, { auth, owned, notifyUser });
  registerLifecycleRoutes(app, pool, { auth, owned, notifyUser });
  registerTracking(app, pool, { auth, owned, ApiError });

  // Comunicación, incidencias y administración
  registerNotifications(app, pool, { auth, ApiError, id });
  registerMessages(app, pool, { auth, owned, ApiError, notifyUser });
  registerIncidents(app, pool, { auth, owned, ApiError });
  registerAdmin(app, pool, auth);
  registerCatalogManagement(app, pool, { auth, ApiError });

  registerErrorHandlers(app);
  return app;
}
