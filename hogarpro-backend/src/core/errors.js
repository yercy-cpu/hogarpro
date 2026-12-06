import { ZodError } from 'zod';

/**
 * Error de aplicación con código HTTP y campo de formulario opcional.
 */
export class ApiError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    if (field) this.fields = { [field]: message };
  }
}

/**
 * Registra la respuesta 404 de /api y el manejador global de errores Express.
 */
export function registerErrorHandlers(app) {
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
  app.use((err, req, res, next) => {
    if (err instanceof ZodError) {
      const fields = {};
      for (const issue of err.issues) fields[issue.path.join('.')] = issue.message;
      return res.status(422).json({ error: 'Revisa los campos y vuelve a intentarlo.', fields });
    }
    if (err instanceof ApiError && err.status === 503) {
      return res.status(503).json({ error: err.message });
    }
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        error:
          err.type === 'entity.too.large'
            ? 'Los archivos superan el tamaño permitido.'
            : err.type === 'entity.parse.failed'
              ? 'El formato de la solicitud no es válido.'
              : err.message,
        fields: err.fields,
      });
    }
    console.error('Error de API:', err.code || err.name);
    res.status(503).json({ error: 'No pudimos completar la operación. Inténtalo de nuevo en unos momentos.' });
  });
}
