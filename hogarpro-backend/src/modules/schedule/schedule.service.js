import { z } from 'zod';
import { ApiError } from '../../core/errors.js';

export const ACTIVE_BOOKING_STATUSES =
  "'contracted','en_route','arrived','in_progress','awaiting_confirmation','accepted'";

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + 'T12:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  });

export const clockSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export const rangeSchema = z.object({ start: clockSchema, end: clockSchema }).refine((v) => v.start < v.end);

export const minute = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

export const time = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

export const weekday = (day) => new Date(day + 'T12:00:00Z').getUTCDay();

export const parseLimaMs = (value) => new Date(String(value).replace(' ', 'T') + '-05:00').getTime();

export const isFutureLima = (start) => parseLimaMs(start) > Date.now();

export function failDomain(message, status = 409) {
  throw new ApiError(status, message);
}

/**
 * Ejecuta una transacción bloqueando la fila de perfil del profesional para evitar reservas concurrentes.
 */
export async function withProfessionalLock(pool, professionalId, run) {
  const cn = await pool.getConnection();
  try {
    await cn.beginTransaction();
    await cn.execute('SELECT user_id FROM professional_profiles WHERE user_id=? FOR UPDATE', [professionalId]);
    const result = await run(cn);
    await cn.commit();
    return result;
  } catch (e) {
    await cn.rollback();
    throw e;
  } finally {
    cn.release();
  }
}

export async function recordRequestEvent(cn, request, user, status, note) {
  await cn.execute('UPDATE requests SET status=? WHERE id=?', [status, request.id]);
  await cn.execute('INSERT INTO request_events(request_id,actor_id,status,note) VALUES(?,?,?,?)', [
    request.id,
    user.id,
    status,
    note,
  ]);
}

/**
 * Verifica que un intervalo [start, end] encaja en la disponibilidad semanal del profesional,
 * sin bloqueos ni traslapes con otras contrataciones activas.
 */
export async function scheduleFits(cn, pid, start, end, exclude = 0) {
  const day = start.slice(0, 10);
  const s = start.slice(11, 16);
  const e = end.slice(11, 16);
  if (day !== end.slice(0, 10) || s >= e) {
    failDomain('El servicio debe iniciar y terminar el mismo día.', 422);
  }
  const [[rule]] = await cn.execute(
    'SELECT weekday FROM professional_schedule WHERE professional_id=? AND weekday=? AND start_time<=? AND end_time>=? LIMIT 1',
    [pid, weekday(day), s, e],
  );
  if (!rule) failDomain('El horario está fuera de la disponibilidad del profesional.');

  const [[block]] = await cn.execute(
    'SELECT id FROM schedule_blocks WHERE professional_id=? AND day=? AND start_time<? AND end_time>? LIMIT 1',
    [pid, day, e, s],
  );
  if (block) failDomain('El profesional bloqueó ese horario.');

  const [[overlap]] = await cn.execute(
    `SELECT id FROM requests WHERE professional_id=? AND id<>? AND status IN (${ACTIVE_BOOKING_STATUSES}) AND booking_start<? AND booking_end>? LIMIT 1`,
    [pid, exclude, end, start],
  );
  if (overlap) failDomain('Ese horario acaba de ocuparse. Elige otro horario.');

  // Legacy accepted requests have no known duration: reserve their proposed day conservatively.
  const [[legacy]] = await cn.execute(
    "SELECT id FROM requests WHERE professional_id=? AND id<>? AND status='accepted' AND booking_start IS NULL AND preferred_date=? LIMIT 1",
    [pid, exclude, day],
  );
  if (legacy) failDomain('Hay una atención anterior aceptada para ese día. Coordina antes de contratar.');
}
