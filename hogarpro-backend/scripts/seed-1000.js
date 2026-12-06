import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { pathToFileURL } from 'node:url';
import { dbOptions } from '../src/db.js';
import { initialize } from './init-db.js';

const TARGET_DB = process.env.DB_NAME || 'hogarpro';
const RESET = process.argv.includes('--reset');

function rngFactory(seed = 20261128) {
 let s = seed >>> 0;
 return () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
 };
}

const DISTRICTS = [
 'Tamburco, Abancay',
 'Abancay',
 'Patibamba, Abancay',
 'Las Américas, Abancay',
 'Villa Ampay, Abancay',
 'Pueblo Joven Centenario, Abancay',
 'Bellavista, Abancay',
 'Micaela Bastidas, Tamburco',
];

const STREETS = [
 'Av. Prado Alto',
 'Av. Núñez',
 'Av. Arenas',
 'Av. Seoane',
 'Av. Díaz Bárcenas',
 'Av. Micaela Bastidas',
 'Jr. Arequipa',
 'Jr. Lima',
 'Jr. Cusco',
 'Jr. Puno',
 'Jr. Junín',
 'Psj. Los Pinos',
 'Av. Elías',
 'Calle Universitaria',
];

const REFERENCES = [
 'Frente al parque central',
 'A media cuadra de la loza deportiva',
 'Portón verde de dos pisos',
 'Cerca al mercado Las Américas',
 'A dos cuadras del óvalo El Olivo',
 'Esquina con bodega San Martín',
 'Frente al colegio Micaela Bastidas',
 'Casa blanca con reja negra',
 'A una cuadra de la plaza de Tamburco',
 'Pasando el puente Pachachaca',
];

const FIRST_NAMES = [
 'Carlos', 'María', 'José', 'Luis', 'Ana', 'Lucía', 'Julio', 'Elena', 'Marco', 'Rosa',
 'Jorge', 'Patricia', 'Raúl', 'Carmen', 'Diego', 'Sofía', 'Miguel', 'Andrea', 'Pedro', 'Valeria',
 'Fernando', 'Claudia', 'Ricardo', 'Mónica', 'Hugo', 'Gabriela', 'César', 'Verónica', 'Óscar', 'Daniela',
 'Javier', 'Beatriz', 'Martín', 'Silvia', 'Andrés', 'Natalia', 'Víctor', 'Paola', 'Sergio', 'Roxana',
];

const LAST_NAMES = [
 'Quispe', 'Huamán', 'Flores', 'Ramos', 'Mendoza', 'Torres', 'Castillo', 'Vargas', 'Dávila', 'Sánchez',
 'Chávez', 'Rojas', 'Condori', 'Ccahuana', 'Paredes', 'Salazar', 'Cruz', 'Gutiérrez', 'Palomino', 'Pérez',
 'Bautista', 'Cárdenas', 'Aguilar', 'Morales', 'Tello', 'Arce', 'Núñez', 'Ortiz', 'Meza', 'Espinoza',
];

const BIOS_BY_SLUG = {
 gasfiteria: 'Técnico gasfitero con experiencia en detección de fugas, cambio de griferías, tuberías y mantenimiento sanitario residencial.',
 electricidad: 'Electricista residencial certificado. Diagnóstico de cortocircuitos, tableros térmicos, tomacorrientes y luminarias seguras.',
 limpieza: 'Especialista en limpieza integral del hogar. Desinfección de cocinas, baños, salas y limpieza profunda post-eventos.',
 carpinteria: 'Maestro carpintero dedicado a reparación de puertas, chapas, muebles de melamina, madera y acabados del hogar.',
 electrodomesticos: 'Técnico en línea blanca. Mantenimiento preventivo y reparación de lavadoras, refrigeradoras, cocinas y microondas.',
 'soporte-tecnico': 'Soporte informático a domicilio. Mantenimiento de laptops y PCs, redes Wi-Fi, impresoras y respaldo de información.',
};

const DESCRIPTIONS_BY_SLUG = {
 gasfiteria: [
  'Fuga constante debajo del lavadero de la cocina, necesito cambio de trampa y empaquetaduras.',
  'El inodoro pierde agua por el tanque y suena continuamente durante la noche.',
  'Instalación de terma eléctrica en baño principal y revisión de presión de agua.',
  'Atoro en el desagüe de la ducha del segundo piso, el agua no baja con normalidad.',
 ],
 electricidad: [
  'Salta la llave térmica de la cocina cada vez que enciendo el microondas y la hervidora.',
  'Necesito instalar cuatro tomacorrientes dobles con línea a tierra en el estudio.',
  'El timbre y dos luminarias del pasadizo parpadean cuando llueve.',
  'Cambio de tablero eléctrico antiguo por uno con interruptores diferenciales.',
 ],
 limpieza: [
  'Limpieza profunda de cocina, campana extractora y dos baños antes de recibir visitas.',
  'Limpieza general de departamento de tres habitaciones luego de mudanza.',
  'Desinfección y lavado de sala, comedor y ventanas después de reunión familiar.',
  'Orden y limpieza semanal de casa de dos pisos en Tamburco.',
 ],
 carpinteria: [
  'La puerta principal roza con el marco y la chapa se traba al cerrar con llave.',
  'Reparación de bisagras de repostero de cocina y ajuste de cajones de melamina.',
  'Armado e instalación de ropero de seis puertas y repisas flotantes en dormitorio.',
  'Mantenimiento y barnizado de juego de comedor de madera de seis sillas.',
 ],
 electrodomesticos: [
  'La lavadora automática no centrifuga y muestra error al terminar el enjuague.',
  'La refrigeradora enfría en el congelador pero la parte inferior ya no conserva.',
  'Revisión de cocina a gas de cuatro hornillas con encendido eléctrico defectuoso.',
  'Mantenimiento preventivo de lavaseca que vibra demasiado durante el lavado.',
 ],
 'soporte-tecnico': [
  'La laptop está muy lenta al iniciar y necesito respaldo más optimización del sistema.',
  'Configuración de router Wi-Fi y repetidor para que llegue señal al tercer piso.',
  'La impresora multifuncional no conecta de forma inalámbrica con las computadoras de casa.',
  'Revisión de PC de escritorio que se apaga sola luego de diez minutos de uso.',
 ],
};

const REVIEW_COMMENTS = [
 'Trabajo muy limpio y puntual. Explicó el presupuesto antes de empezar y dejó todo ordenado.',
 'Excelente atención en Abancay, llegó a la hora acordada y resolvió el problema rápido.',
 'Muy amable y cuidadoso con las cosas del hogar. Cumplió exactamente lo cotizado.',
 'Buen servicio técnico, trajo sus propias herramientas y dio recomendaciones útiles.',
 'Atención clara y transparente. Volvería a contratarlo sin dudarlo.',
 'Resolvió la falla en menos de una hora y mostró cómo mantener el equipo en buen estado.',
 'Puntual y respetuoso, aunque la zona tenía poca señal coordinó todo sin problemas.',
 'Muy conforme con el acabado final y el precio justo acorde al trabajo realizado.',
];

const INCIDENT_NOTES = [
 'Se registró demora de 25 minutos por tráfico en la Av. Núñez sin aviso previo.',
 'Diferencia en el alcance respecto a materiales adicionales requeridos en sitio.',
 'Consulta sobre comprobante y confirmación del monto acordado en la cotización.',
 'Se solicita verificar la garantía del repuesto instalado durante la visita.',
];

function fmtUtc(date) {
 return date.toISOString().slice(0, 19).replace('T', ' ');
}

function fmtLimaDate(date) {
 return new Date(date.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

function fmtLimaDateTime(date) {
 return new Date(date.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

async function batchInsert(cn, sqlPrefix, rows, chunkSize = 200) {
 if (!rows.length) return;
 for (let i = 0; i < rows.length; i += chunkSize) {
  const chunk = rows.slice(i, i + chunkSize);
  const placeholders = chunk.map(row => `(${row.map(() => '?').join(',')})`).join(',');
  const flat = chunk.flat();
  await cn.query(`${sqlPrefix} VALUES ${placeholders}`, flat);
 }
}

export async function seedDatabase(database = TARGET_DB, { reset = RESET } = {}) {
 if (!/^[a-zA-Z0-9_]+$/.test(database)) throw new Error('Nombre de base de datos no válido.');
 const t0 = Date.now();
 const rand = rngFactory(20261128);
 const pick = arr => arr[Math.floor(rand() * arr.length)];

 if (reset) {
  const rootConn = await mysql.createConnection({ ...dbOptions(database), database: undefined });
  try {
   await rootConn.query(`DROP DATABASE IF EXISTS \`${database}\``);
  } finally {
   await rootConn.end();
  }
 }

 await initialize(database, { seedDemo: true, createDatabase: true });

 const pool = mysql.createPool({ ...dbOptions(database), connectionLimit: 4 });
 try {
  const [[existing]] = await pool.query('SELECT COUNT(*) total FROM requests');
  if (!reset && Number(existing.total) >= 1000) {
   console.log(`La base ${database} ya cuenta con ${existing.total} solicitudes (>= 1000). Usa --reset para regenerar.`);
   return;
  }

  const [categories] = await pool.query('SELECT id, slug, name FROM categories WHERE enabled=1 ORDER BY id');
  const [existingUsers] = await pool.query('SELECT id, email, role, name FROM users ORDER BY id');
  const demoClient = existingUsers.find(u => u.email === 'cliente@hogarpro.local');
  const demoPros = existingUsers.filter(u => u.role === 'professional');

  const adminHash = await bcrypt.hash('AdminHogarPro2026!', 12);
  const userHash = await bcrypt.hash('HogarPro2026!', 10);

  const cn = await pool.getConnection();
  try {
   await cn.beginTransaction();

   // 1. Cuenta administrativa limpia
   await cn.execute(
    "INSERT IGNORE INTO users(name,email,phone,password_hash,role,district,email_verified) VALUES(?,?,?,?,'admin',?,1)",
    ['Administración HogarPro', 'admin@hogarpro.local', '980000001', adminHash, 'Abancay']
   );
   const [[adminUser]] = await cn.execute("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");

   // 2. 60 profesionales sintéticos (65 en total con los 5 demo)
   const proRows = [];
   for (let i = 1; i <= 60; i++) {
    const fn = FIRST_NAMES[(i * 3) % FIRST_NAMES.length];
    const ln1 = LAST_NAMES[(i * 5) % LAST_NAMES.length];
    const ln2 = LAST_NAMES[(i * 7 + 4) % LAST_NAMES.length];
    const phone = String(983000000 + i);
    const district = DISTRICTS[i % DISTRICTS.length];
    proRows.push([`${fn} ${ln1} ${ln2}`, `pro.abancay.${i}@hogarpro.local`, phone, userHash, 'professional', district, 1]);
   }
   await batchInsert(cn, 'INSERT IGNORE INTO users(name,email,phone,password_hash,role,district,email_verified)', proRows);

   // 3. 200 clientes sintéticos (201 en total con Lucía Huamán)
   const clientRows = [];
   for (let i = 1; i <= 200; i++) {
    const fn = FIRST_NAMES[(i * 7 + 1) % FIRST_NAMES.length];
    const ln1 = LAST_NAMES[(i * 3 + 2) % LAST_NAMES.length];
    const ln2 = LAST_NAMES[(i * 11 + 5) % LAST_NAMES.length];
    const phone = String(984000000 + i);
    const district = DISTRICTS[(i + 2) % DISTRICTS.length];
    clientRows.push([`${fn} ${ln1} ${ln2}`, `cliente.abancay.${i}@hogarpro.local`, phone, userHash, 'client', district, 1]);
   }
   await batchInsert(cn, 'INSERT IGNORE INTO users(name,email,phone,password_hash,role,district,email_verified)', clientRows);

   const [allProsUsers] = await cn.query("SELECT id, name, email, district FROM users WHERE role='professional' ORDER BY id");
   const [allClients] = await cn.query("SELECT id, name, email, district FROM users WHERE role='client' ORDER BY id");

   // 4. Perfiles, categorías y horarios para los 65 profesionales
   const proProfileRows = [];
   const proCatRows = [];
   const proScheduleRows = [];
   const scheduleBlockRows = [];
   const credentialRows = [];
   const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
   const nowMs = Date.now();

   const proCategoriesMap = new Map();
   for (const demo of demoPros) {
    const [cats] = await cn.execute('SELECT category_id FROM professional_categories WHERE professional_id=?', [demo.id]);
    proCategoriesMap.set(demo.id, cats.map(c => c.category_id));
    for (let wd = 1; wd <= 6; wd++) {
     proScheduleRows.push([demo.id, wd, '08:00:00', '18:00:00']);
    }
    credentialRows.push([demo.id, 'identity', 'application/pdf', samplePdf, 'approved', 'Documento de identidad verificado.', adminUser.id, fmtUtc(new Date(nowMs - 15 * 86400000))]);
    credentialRows.push([demo.id, 'certificate', 'application/pdf', samplePdf, 'approved', 'Certificado técnico validado.', adminUser.id, fmtUtc(new Date(nowMs - 14 * 86400000))]);
   }

   let synIdx = 0;
   for (const u of allProsUsers) {
    if (proCategoriesMap.has(u.id)) continue;
    synIdx++;
    const mainCat = categories[(synIdx - 1) % categories.length];
    const secondCat = synIdx % 4 === 0 ? categories[(synIdx + 1) % categories.length] : null;
    const catIds = secondCat && secondCat.id !== mainCat.id ? [mainCat.id, secondCat.id] : [mainCat.id];
    proCategoriesMap.set(u.id, catIds);

    const exp = 2 + (synIdx % 14);
    const available = synIdx % 10 === 0 ? 0 : 1;
    proProfileRows.push([u.id, BIOS_BY_SLUG[mainCat.slug], exp, available, 0.0, 0]);
    for (const cid of catIds) proCatRows.push([u.id, cid]);

    const startH = synIdx % 2 === 0 ? '08:00:00' : '07:30:00';
    const endH = synIdx % 3 === 0 ? '19:00:00' : '18:00:00';
    for (let wd = 1; wd <= 6; wd++) {
     proScheduleRows.push([u.id, wd, startH, endH]);
    }
    if (synIdx % 5 === 0) proScheduleRows.push([u.id, 0, '09:00:00', '13:00:00']);

    if (synIdx <= 25) {
     const blockDate = fmtLimaDate(new Date(nowMs + (2 + synIdx) * 86400000));
     scheduleBlockRows.push([u.id, blockDate, '13:00:00', '15:00:00']);
    }

    const credStatus = synIdx <= 43 ? 'approved' : synIdx <= 55 ? 'pending' : 'correction';
    const note = credStatus === 'approved'
     ? 'Documento verificado conforme.'
     : credStatus === 'correction'
      ? 'Adjunta una copia más nítida donde se distingan todos los datos.'
      : '';
    credentialRows.push([
     u.id,
     synIdx % 2 === 0 ? 'identity' : 'experience',
     'application/pdf',
     samplePdf,
     credStatus,
     note,
     credStatus === 'pending' ? null : adminUser.id,
     credStatus === 'pending' ? null : fmtUtc(new Date(nowMs - (synIdx % 12) * 86400000)),
    ]);
   }

   await batchInsert(cn, 'INSERT IGNORE INTO professional_profiles(user_id,bio,experience_years,available,rating,review_count)', proProfileRows);
   await batchInsert(cn, 'INSERT IGNORE INTO professional_categories(professional_id,category_id)', proCatRows);
   await batchInsert(cn, 'INSERT IGNORE INTO professional_schedule(professional_id,weekday,start_time,end_time)', proScheduleRows);
   await batchInsert(cn, 'INSERT INTO schedule_blocks(professional_id,day,start_time,end_time)', scheduleBlockRows);
   await batchInsert(cn, 'INSERT INTO professional_credentials(professional_id,kind,mime_type,file_data,status,note,reviewer_id,reviewed_at)', credentialRows);

   // 5. Direcciones habituales en user_profile_extras para ~120 clientes
   const extraRows = [];
   for (let i = 0; i < Math.min(120, allClients.length); i++) {
    const c = allClients[i];
    extraRows.push([c.id, `${STREETS[i % STREETS.length]} ${110 + i * 7}`]);
   }
   await batchInsert(cn, 'INSERT IGNORE INTO user_profile_extras(user_id,service_address)', extraRows);

   // 6. Generar 1,080 solicitudes en requests con distribución realista
   const STATUS_POOL = [
    ...Array(44).fill('completed'),
    ...Array(12).fill('cancelled'),
    ...Array(8).fill('rejected'),
    ...Array(10).fill('pending'),
    ...Array(8).fill('quoted'),
    ...Array(6).fill('contracted'),
    ...Array(3).fill('en_route'),
    ...Array(2).fill('arrived'),
    ...Array(4).fill('in_progress'),
    ...Array(3).fill('awaiting_confirmation'),
   ]; // 100 elementos exactos -> distribución porcentual

   const TOTAL_REQUESTS = 1080;
   const requestRows = [];
   const metaList = [];
   const catById = new Map(categories.map(c => [c.id, c]));

   for (let i = 1; i <= TOTAL_REQUESTS; i++) {
    // Asegurar ~35 solicitudes para cliente demo (Lucía) y buena carga en profesionales demo
    const client = i <= 35 && demoClient
     ? demoClient
     : allClients[(i * 13) % allClients.length];

    const pro = i <= 150 && demoPros.length
     ? demoPros[i % demoPros.length]
     : allProsUsers[(i * 7 + Math.floor(rand() * 11)) % allProsUsers.length];

    const catIds = proCategoriesMap.get(pro.id) || [categories[0].id];
    const catId = catIds[i % catIds.length];
    const catSlug = catById.get(catId).slug;
    const descList = DESCRIPTIONS_BY_SLUG[catSlug];
    const description = descList[i % descList.length];
    const address = `${STREETS[(i * 3) % STREETS.length]} ${102 + (i % 450)}`;
    const district = client.district || DISTRICTS[i % DISTRICTS.length];
    const reference = i % 3 === 0 ? REFERENCES[i % REFERENCES.length] : '';

    const status = STATUS_POOL[((i - 1) * 17) % STATUS_POOL.length];
    const daysAgo = status === 'completed' || status === 'cancelled' || status === 'rejected'
     ? 2 + Math.floor(rand() * 88)
     : Math.floor(rand() * 6);
    const createdAtDate = new Date(nowMs - daysAgo * 86400000 - Math.floor(rand() * 36000000));
    const createdAt = fmtUtc(createdAtDate);

    const isScheduled = i % 2 === 0;
    const preferredWhen = isScheduled ? 'scheduled' : 'soon';
    const prefBase = new Date(createdAtDate.getTime() + (status === 'completed' ? 86400000 : 2 * 86400000));
    const preferredDate = isScheduled ? fmtLimaDate(prefBase) : null;
    const hourSlot = 8 + (i % 9);
    const preferredTime = isScheduled ? `${String(hourSlot).padStart(2, '0')}:00:00` : null;

    let bookingStart = null;
    let bookingEnd = null;
    if (status === 'contracted') {
     const offsetDays = 2 + (i % 10);
     const bookDate = new Date(nowMs + offsetDays * 86400000);
     const dayStr = fmtLimaDate(bookDate);
     const startHour = 8 + (i % 9);
     bookingStart = `${dayStr} ${String(startHour).padStart(2, '0')}:00:00`;
     bookingEnd = `${dayStr} ${String(startHour + 1).padStart(2, '0')}:00:00`;
    } else if (['en_route', 'arrived', 'in_progress', 'awaiting_confirmation'].includes(status)) {
     const offsetMs = status === 'en_route' ? 20 * 60000 : -35 * 60000;
     const startObj = new Date(nowMs + offsetMs);
     const endObj = new Date(startObj.getTime() + 60 * 60000);
     bookingStart = fmtLimaDateTime(startObj);
     bookingEnd = fmtLimaDateTime(endObj);
    } else if (status === 'completed') {
     const bookDate = new Date(createdAtDate.getTime() + 86400000);
     const dayStr = fmtLimaDate(bookDate);
     const startHour = 8 + (i % 9);
     bookingStart = `${dayStr} ${String(startHour).padStart(2, '0')}:00:00`;
     bookingEnd = `${dayStr} ${String(startHour + 1).padStart(2, '0')}:00:00`;
    }

    requestRows.push([
     client.id, pro.id, catId, description, address, district, reference,
     preferredWhen, preferredDate, preferredTime, status, bookingStart, bookingEnd, createdAt, createdAt,
    ]);
    metaList.push({ clientId: client.id, proId: pro.id, catName: catById.get(catId).name, status, createdAtDate, bookingStart, bookingEnd, proName: pro.name, clientName: client.name });
   }

   await batchInsert(
    cn,
    'INSERT INTO requests(client_id,professional_id,category_id,description,address,district,reference,preferred_when,preferred_date,preferred_time,status,booking_start,booking_end,created_at,updated_at)',
    requestRows,
    200
   );

   const [insertedReqs] = await cn.query('SELECT id FROM requests ORDER BY id');
   const eventRows = [];
   const quoteRows = [];
   const reviewRows = [];
   const trackingRows = [];
   const notificationRows = [];
   const messageRows = [];
   const incidentCandidates = [];

   for (let idx = 0; idx < insertedReqs.length; idx++) {
    const reqId = insertedReqs[idx].id;
    const m = metaList[idx];
    const baseTime = m.createdAtDate.getTime();
    const step = mins => fmtUtc(new Date(baseTime + mins * 60000));

    eventRows.push([reqId, m.clientId, 'pending', 'Solicitud enviada al profesional.', step(0)]);

    if (m.status === 'pending') {
     if (idx < 250) {
      notificationRows.push([
       m.proId, reqId, 'request',
       `Nueva solicitud HP-${String(reqId).padStart(4, '0')}`,
       `${m.clientName} solicita apoyo en ${m.catName}.`,
       `/solicitud?id=${reqId}`, 0, step(1),
      ]);
     }
    } else if (m.status === 'rejected') {
     eventRows.push([reqId, m.proId, 'rejected', 'No cuento con disponibilidad en la franja solicitada.', step(45)]);
     notificationRows.push([
      m.clientId, reqId, 'status',
      `Solicitud HP-${String(reqId).padStart(4, '0')} rechazada`,
      `${m.proName} indicó que no puede atender en el horario propuesto.`,
      `/solicitud?id=${reqId}`, idx % 2, step(46),
     ]);
    } else if (m.status === 'cancelled') {
     if (idx % 2 === 0) {
      const qStart = m.bookingStart || fmtLimaDateTime(new Date(baseTime + 86400000));
      const qEnd = m.bookingEnd || fmtLimaDateTime(new Date(baseTime + 90000000));
      quoteRows.push([reqId, 45 + (idx % 80), 'Revisión técnica y reparación inicial.', 'Incluye diagnóstico y mano de obra.', qStart, qEnd, 'superseded', step(30)]);
      eventRows.push([reqId, m.proId, 'quoted', 'Cotización enviada.', step(30)]);
     }
     eventRows.push([reqId, m.clientId, 'cancelled', 'El cliente reprogramó la atención para otra fecha.', step(90)]);
    } else {
     const quoteStart = m.bookingStart || fmtLimaDateTime(new Date(nowMs + 2 * 86400000));
     const quoteEnd = m.bookingEnd || fmtLimaDateTime(new Date(nowMs + 2 * 86400000 + 3600000));
     const amount = 35 + ((idx * 15) % 210);
     const quoteStatus = m.status === 'quoted' ? 'pending' : 'accepted';

     quoteRows.push([
      reqId, amount.toFixed(2),
      `Atención de ${m.catName.toLowerCase()} según diagnóstico descrito.`,
      idx % 2 === 0 ? 'Incluye mano de obra; materiales mayores se coordinan en sitio.' : 'Incluye mano de obra y herramientas completas.',
      quoteStart, quoteEnd, quoteStatus, step(25),
     ]);
     eventRows.push([reqId, m.proId, 'quoted', 'Cotización enviada.', step(25)]);

     if (m.status === 'quoted') {
      notificationRows.push([
       m.clientId, reqId, 'quote',
       `Cotización recibida · HP-${String(reqId).padStart(4, '0')}`,
       `${m.proName} envió una propuesta por S/ ${amount.toFixed(2)}.`,
       `/solicitud?id=${reqId}#cotizacion`, idx % 3 === 0 ? 1 : 0, step(26),
      ]);
     } else {
      eventRows.push([reqId, m.clientId, 'contracted', 'Cotización aceptada y contratación confirmada.', step(60)]);
      if (['en_route', 'arrived', 'in_progress', 'awaiting_confirmation', 'completed'].includes(m.status)) {
       eventRows.push([reqId, m.proId, 'en_route', 'Profesional en camino al domicilio.', step(120)]);
      }
      if (['arrived', 'in_progress', 'awaiting_confirmation', 'completed'].includes(m.status)) {
       eventRows.push([reqId, m.proId, 'arrived', 'Profesional llegó al domicilio.', step(140)]);
      }
      if (['in_progress', 'awaiting_confirmation', 'completed'].includes(m.status)) {
       eventRows.push([reqId, m.proId, 'in_progress', 'Trabajo iniciado.', step(145)]);
      }
      if (['awaiting_confirmation', 'completed'].includes(m.status)) {
       eventRows.push([reqId, m.proId, 'awaiting_confirmation', 'Trabajo finalizado; esperando confirmación del cliente.', step(205)]);
      }
      if (m.status === 'completed') {
       eventRows.push([reqId, m.clientId, 'completed', 'El cliente confirmó la finalización del servicio.', step(215)]);
       if (idx % 10 !== 0) {
        const rating = m.proId === 2 ? 5 : (idx % 17 === 0 ? 3 : idx % 4 === 0 ? 4 : 5);
        reviewRows.push([reqId, rating, REVIEW_COMMENTS[idx % REVIEW_COMMENTS.length], step(230)]);
       }
      }

      // Mensajes de coordinación en solicitudes contratadas / en curso / completadas
      if (idx % 2 === 0 || (demoClient && m.clientId === demoClient.id)) {
       messageRows.push([reqId, m.clientId, 'Buenas tardes, ¿me confirma si necesitará alguna llave o acceso especial al medidor?', step(70)]);
       messageRows.push([reqId, m.proId, 'Buenas tardes, llevo todas mis herramientas. Llegaré en el horario acordado.', step(75)]);
       if (demoClient && m.clientId === demoClient.id && idx % 3 === 0) {
        notificationRows.push([
         m.clientId, reqId, 'message',
         `Nuevo mensaje · HP-${String(reqId).padStart(4, '0')}`,
         `${m.proName}: Llevo todas mis herramientas. Llegaré en el horario acordado.`,
         `/solicitud?id=${reqId}#chat`, 0, step(76),
        ]);
       }
      }

      notificationRows.push([
       m.proId, reqId, 'status',
       `Estado actualizado · HP-${String(reqId).padStart(4, '0')}`,
       `La atención pasó a ${m.status}.`,
       `/solicitud?id=${reqId}`, 1, step(65),
      ]);
     }
    }

    // Seguimiento geográfico (Abancay y Tamburco: aprox -13.635, -72.880)
    if (idx % 2 === 0 || m.status === 'en_route') {
     const dLat = -13.639 + (idx % 22) * 0.0009;
     const dLng = -72.889 + (idx % 24) * 0.0009;
     const isLive = m.status === 'en_route';
     trackingRows.push([
      reqId, dLat, dLng,
      isLive ? dLat - 0.0025 : null,
      isLive ? dLng + 0.0022 : null,
      isLive ? 14.5 : null,
      isLive ? fmtUtc(new Date(nowMs - 8000)) : null,
     ]);
    }

    if (m.status === 'completed' && incidentCandidates.length < 30 && idx % 15 === 0) {
     incidentCandidates.push({ reqId, clientId: m.clientId, proId: m.proId, baseTime });
    }
   }

   await batchInsert(cn, 'INSERT INTO request_events(request_id,actor_id,status,note,created_at)', eventRows, 300);
   await batchInsert(cn, 'INSERT INTO quotes(request_id,amount,scope,conditions,starts_at,ends_at,status,created_at)', quoteRows, 250);
   await batchInsert(cn, 'INSERT INTO reviews(request_id,rating,comment,created_at)', reviewRows, 250);
   await batchInsert(cn, 'INSERT INTO request_tracking(request_id,destination_lat,destination_lng,live_lat,live_lng,live_accuracy,live_updated_at)', trackingRows, 250);
   await batchInsert(cn, 'INSERT INTO notifications(user_id,request_id,kind,title,body,link,is_read,created_at)', notificationRows, 250);
   await batchInsert(cn, 'INSERT INTO request_messages(request_id,sender_id,body,created_at)', messageRows, 250);

   // 7. Incidencias de servicio
   const incKinds = ['service', 'conduct', 'payment', 'other'];
   const incStatuses = ['open', 'reviewing', 'resolved'];
   const incRows = incidentCandidates.map((c, i) => [
    c.reqId,
    i % 3 === 0 ? c.proId : c.clientId,
    incKinds[i % incKinds.length],
    INCIDENT_NOTES[i % INCIDENT_NOTES.length],
    incStatuses[i % incStatuses.length],
    fmtUtc(new Date(c.baseTime + 300 * 60000)),
   ]);
   await batchInsert(cn, 'INSERT INTO service_incidents(request_id,reporter_id,kind,description,status,created_at)', incRows);

   const [insertedIncs] = await cn.query('SELECT id, reporter_id, status, created_at FROM service_incidents ORDER BY id');
   const incEventRows = [];
   for (const inc of insertedIncs) {
    incEventRows.push([inc.id, inc.reporter_id, 'open', '', inc.created_at]);
    if (inc.status === 'reviewing' || inc.status === 'resolved') {
     incEventRows.push([inc.id, adminUser.id, 'reviewing', 'Caso tomado por administración para verificación con ambas partes.', inc.created_at]);
    }
    if (inc.status === 'resolved') {
     incEventRows.push([inc.id, adminUser.id, 'resolved', 'Caso cerrado tras acuerdo y confirmación de conformidad.', inc.created_at]);
    }
   }
   await batchInsert(cn, 'INSERT INTO service_incident_events(incident_id,actor_id,status,note,created_at)', incEventRows);

   // 8. Sincronizar caché de rating y review_count en professional_profiles
   await cn.query(`
    UPDATE professional_profiles p
    LEFT JOIN (
     SELECT r.professional_id, ROUND(AVG(v.rating), 1) avg_rating, COUNT(*) total_reviews
     FROM reviews v JOIN requests r ON r.id = v.request_id
     GROUP BY r.professional_id
    ) s ON s.professional_id = p.user_id
    SET p.rating = COALESCE(s.avg_rating, 0.0),
        p.review_count = COALESCE(s.total_reviews, 0)
   `);

   await cn.commit();
  } catch (err) {
   await cn.rollback();
   throw err;
  } finally {
   cn.release();
  }

  // Reporte de conteo por tabla
  const tables = [
   'categories', 'users', 'user_profile_extras', 'professional_profiles',
   'professional_categories', 'professional_schedule', 'schedule_blocks',
   'professional_credentials', 'requests', 'request_events', 'quotes',
   'reviews', 'request_tracking', 'notifications', 'request_messages',
   'service_incidents', 'service_incident_events',
  ];
  const counts = {};
  for (const table of tables) {
   const [[{ total }]] = await pool.query(`SELECT COUNT(*) total FROM \`${table}\``);
   counts[table] = Number(total);
  }
  console.log(`Seeding completado en ${Date.now() - t0} ms sobre ${database}:`);
  console.table(counts);
 } finally {
  await pool.end();
 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 seedDatabase().catch(err => {
  console.error('Error al poblar la base de datos:', err.message || err.code || err);
  process.exitCode = 1;
 });
}
