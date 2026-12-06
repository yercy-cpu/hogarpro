import mysql from 'mysql2/promise';
import { pathToFileURL } from 'node:url';
import { dbOptions } from '../src/db.js';

const DRY_RUN = process.argv.includes('--dry-run');
const TARGET_DB = process.env.DB_NAME || 'hogarpro';

function fmtUtc(date) {
 return date.toISOString().slice(0, 19).replace('T', ' ');
}

function fmtLimaDateTime(date) {
 const lima = new Date(date.getTime() - 5 * 3600000);
 return lima.toISOString().slice(0, 19).replace('T', ' ');
}

export async function fixChronology(database = TARGET_DB, { dryRun = DRY_RUN } = {}) {
 const cn = await mysql.createConnection(dbOptions(database));
 try {
  const [rows] = await cn.execute(
   `SELECT id, status, booking_start, booking_end, created_at
    FROM requests
    WHERE status IN ('en_route','arrived','in_progress','awaiting_confirmation')
      AND booking_start IS NOT NULL
      AND booking_start > DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 2 HOUR)
    ORDER BY id`
  );
  console.log(`Solicitudes con cronología incoherente detectadas: ${rows.length}`);
  if (!rows.length || dryRun) {
   if (rows.length) {
    console.log('Ejemplos:', rows.slice(0, 10).map(r => `HP-${String(r.id).padStart(4, '0')} (${r.status}, cita ${r.booking_start})`).join(', '));
   }
   return rows.length;
  }

  const nowMs = Date.now();
  await cn.beginTransaction();
  try {
   for (const r of rows) {
    const startMs = r.status === 'en_route' ? nowMs + 20 * 60000 : nowMs - 35 * 60000;
    const endMs = startMs + 60 * 60000;
    const newStart = fmtLimaDateTime(new Date(startMs));
    const newEnd = fmtLimaDateTime(new Date(endMs));

    await cn.execute(
     'UPDATE requests SET booking_start=?, booking_end=? WHERE id=?',
     [newStart, newEnd, r.id]
    );
    await cn.execute(
     "UPDATE quotes SET starts_at=?, ends_at=? WHERE request_id=? AND status='accepted'",
     [newStart, newEnd, r.id]
    );
    await cn.execute(
     `UPDATE request_events
      SET created_at=?
      WHERE request_id=? AND status IN ('en_route','arrived','in_progress','awaiting_confirmation')
        AND created_at > UTC_TIMESTAMP()`,
     [fmtUtc(new Date(nowMs - 60000)), r.id]
    );
   }
   await cn.commit();
   console.log(`Solicitudes corregidas cronológicamente: ${rows.length}`);
  } catch (e) {
   await cn.rollback();
   throw e;
  }
  return rows.length;
 } finally {
  await cn.end();
 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 fixChronology().catch(e => {
  console.error('Error al corregir cronología:', e.message);
  process.exitCode = 1;
 });
}
