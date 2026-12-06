import { clearTracking } from './tracking.js';
import { z } from 'zod';

const active="'contracted','en_route','arrived','in_progress','awaiting_confirmation','accepted'";
const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;});
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const range=z.object({start:clock,end:clock}).refine(v=>v.start<v.end);
const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
const time=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
const weekday=day=>new Date(day+'T12:00:00Z').getUTCDay();
const parseLimaMs=value=>new Date(String(value).replace(' ','T')+'-05:00').getTime();
const future=start=>parseLimaMs(start)>Date.now();

export async function requestExtras(pool,r){
 const [quotes]=await pool.execute('SELECT * FROM quotes WHERE request_id=? ORDER BY id DESC',[r.id]);
 const [[review]]=await pool.execute('SELECT * FROM reviews WHERE request_id=?',[r.id]);
 return {...r,quotes:quotes.map(q=>({...q,amount:Number(q.amount)})),review:review||null};
}

const statusNotice = {
 rejected: 'La solicitud fue rechazada.',
 cancelled: 'La solicitud fue cancelada.',
 en_route: 'El profesional está en camino al domicilio.',
 arrived: 'El profesional llegó al domicilio.',
 in_progress: 'El servicio inició.',
 awaiting_confirmation: 'El trabajo terminó; confirma la finalización.',
 completed: 'El cliente confirmó la finalización del servicio.',
};

export function registerMarketplace(app,pool,{auth,owned,ApiError,notifyUser}){
 const fail=(message,status=409)=>{throw new ApiError(status,message);};
 const notify = notifyUser || (async()=>{});
 const ref = id => `HP-${String(id).padStart(4,'0')}`;
 async function transaction(professionalId,run){
  const cn=await pool.getConnection();try{await cn.beginTransaction();await cn.execute('SELECT user_id FROM professional_profiles WHERE user_id=? FOR UPDATE',[professionalId]);const result=await run(cn);await cn.commit();return result;}catch(e){await cn.rollback();throw e;}finally{cn.release();}
 }
 async function event(cn,r,user,status,note){await cn.execute('UPDATE requests SET status=? WHERE id=?',[status,r.id]);await cn.execute('INSERT INTO request_events(request_id,actor_id,status,note) VALUES(?,?,?,?)',[r.id,user.id,status,note]);}
 async function scheduleFits(cn,pid,start,end,exclude=0){
  const day=start.slice(0,10),s=start.slice(11,16),e=end.slice(11,16);
  if(day!==end.slice(0,10)||s>=e)fail('El servicio debe iniciar y terminar el mismo día.',422);
  const [[rule]]=await cn.execute('SELECT weekday FROM professional_schedule WHERE professional_id=? AND weekday=? AND start_time<=? AND end_time>=? LIMIT 1',[pid,weekday(day),s,e]);
  if(!rule)fail('El horario está fuera de la disponibilidad del profesional.');
  const [[block]]=await cn.execute('SELECT id FROM schedule_blocks WHERE professional_id=? AND day=? AND start_time<? AND end_time>? LIMIT 1',[pid,day,e,s]);
  if(block)fail('El profesional bloqueó ese horario.');
  const [[overlap]]=await cn.execute(`SELECT id FROM requests WHERE professional_id=? AND id<>? AND status IN (${active}) AND booking_start<? AND booking_end>? LIMIT 1`,[pid,exclude,end,start]);
  if(overlap)fail('Ese horario acaba de ocuparse. Elige otro horario.');
  // Legacy accepted requests have no known duration: reserve their proposed day conservatively.
  const [[legacy]]=await cn.execute("SELECT id FROM requests WHERE professional_id=? AND id<>? AND status='accepted' AND booking_start IS NULL AND preferred_date=? LIMIT 1",[pid,exclude,day]);
  if(legacy)fail('Hay una atención anterior aceptada para ese día. Coordina antes de contratar.');
 }
 app.get('/api/me/schedule',auth('professional'),async(req,res)=>{
  const [weekly]=await pool.execute('SELECT weekday,TIME_FORMAT(start_time,"%H:%i") start,TIME_FORMAT(end_time,"%H:%i") end FROM professional_schedule WHERE professional_id=? ORDER BY weekday,start_time',[req.user.id]);
  const [blocks]=await pool.execute('SELECT day,TIME_FORMAT(start_time,"%H:%i") start,TIME_FORMAT(end_time,"%H:%i") end FROM schedule_blocks WHERE professional_id=? ORDER BY day,start_time',[req.user.id]);res.json({weekly,blocks});
 });
 app.put('/api/me/schedule',auth('professional'),async(req,res)=>{
  const d=z.object({weekly:z.array(range.and(z.object({weekday:z.number().int().min(0).max(6)}))).max(28),blocks:z.array(range.and(z.object({day:dateSchema}))).max(90)}).parse(req.body);
  for(let i=0;i<d.weekly.length;i++)for(let j=i+1;j<d.weekly.length;j++){const a=d.weekly[i],b=d.weekly[j];if(a.weekday===b.weekday&&a.start<b.end&&a.end>b.start)fail('Las franjas de disponibilidad no pueden superponerse.',422);}
  await transaction(req.user.id,async cn=>{
   const [booked]=await cn.execute(`SELECT booking_start,booking_end FROM requests WHERE professional_id=? AND status IN (${active}) AND booking_end>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 HOUR)`,[req.user.id]);
   for(const b of booked){const day=b.booking_start.slice(0,10),start=b.booking_start.slice(11,16),end=b.booking_end.slice(11,16);if(!d.weekly.some(w=>w.weekday===weekday(day)&&w.start<=start&&w.end>=end)||d.blocks.some(x=>x.day===day&&x.start<end&&x.end>start))fail('El cambio afecta una contratación confirmada. Conserva ese horario.');}
   await cn.execute('DELETE FROM professional_schedule WHERE professional_id=?',[req.user.id]);await cn.execute('DELETE FROM schedule_blocks WHERE professional_id=?',[req.user.id]);
   for(const w of d.weekly)await cn.execute('INSERT INTO professional_schedule VALUES(?,?,?,?)',[req.user.id,w.weekday,w.start,w.end]);
   for(const b of d.blocks)await cn.execute('INSERT INTO schedule_blocks(professional_id,day,start_time,end_time) VALUES(?,?,?,?)',[req.user.id,b.day,b.start,b.end]);
  });res.json({message:'Disponibilidad guardada.'});
 });
 app.get('/api/me/agenda',auth(),async(req,res)=>{
  const field=req.user.role==='professional'?'professional_id':'client_id';
  const [bookings]=await pool.execute(`SELECT r.id,r.description,r.status,r.booking_start,r.booking_end,r.preferred_date,r.preferred_time,u.name client_name,p.name professional_name FROM requests r JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id WHERE r.${field}=? AND r.status IN (${active}) ORDER BY COALESCE(r.booking_start,CONCAT(r.preferred_date,' ',r.preferred_time)),r.id`,[req.user.id]);res.json({bookings});
 });
 app.get('/api/professionals/:id/slots',async(req,res)=>{
  const pid=z.coerce.number().int().positive().parse(req.params.id),day=dateSchema.parse(req.query.date),duration=z.coerce.number().int().min(30).max(480).default(60).parse(req.query.duration);
  const [[p]]=await pool.execute('SELECT available FROM professional_profiles WHERE user_id=?',[pid]);if(!p)fail('Profesional no encontrado.',404);if(!p.available)return res.json({slots:[]});
  const [rules]=await pool.execute('SELECT start_time,end_time FROM professional_schedule WHERE professional_id=? AND weekday=? ORDER BY start_time',[pid,weekday(day)]);
  const [blocks]=await pool.execute('SELECT start_time,end_time FROM schedule_blocks WHERE professional_id=? AND day=?',[pid,day]);
  const [booked]=await pool.execute(`SELECT booking_start,booking_end FROM requests WHERE professional_id=? AND status IN (${active}) AND booking_start<? AND booking_end>?`,[pid,day+' 23:59:59',day+' 00:00:00']);
  const [[legacy]]=await pool.execute("SELECT id FROM requests WHERE professional_id=? AND status='accepted' AND booking_start IS NULL AND preferred_date=? LIMIT 1",[pid,day]);
  const slots=[];if(!legacy)for(const rule of rules)for(let m=minute(rule.start_time);m+duration<=minute(rule.end_time);m+=30){const start=day+' '+time(m)+':00',end=day+' '+time(m+duration)+':00';if(future(start)&&!blocks.some(b=>minute(b.start_time)<m+duration&&minute(b.end_time)>m)&&!booked.some(b=>b.booking_start<end&&b.booking_end>start))slots.push(time(m));}res.json({slots});
 });
 app.post('/api/requests/:id/quotes',auth('professional'),async(req,res)=>{
  const r=await owned(req);const d=z.object({amount:z.number().min(1).max(100000).refine(n=>Math.abs(n*100-Math.round(n*100))<0.00001),scope:z.string().trim().min(10).max(1500),conditions:z.string().trim().min(5).max(1000),date:dateSchema,time:clock,duration:z.number().int().min(30).max(480)}).parse(req.body);
  const start=d.date+' '+d.time+':00',minutes=minute(d.time)+d.duration;if(minutes>=1440||!future(start))fail('Elige una fecha y hora futuras válidas.',422);const end=d.date+' '+time(minutes)+':00';
  const quote=await transaction(r.professional_id,async cn=>{const [[current]]=await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE',[r.id]);if(!['pending','quoted'].includes(current.status))fail('Esta solicitud ya no admite cotizaciones.');await scheduleFits(cn,r.professional_id,start,end,r.id);await cn.execute("UPDATE quotes SET status='superseded' WHERE request_id=? AND status='pending'",[r.id]);const [q]=await cn.execute('INSERT INTO quotes(request_id,amount,scope,conditions,starts_at,ends_at) VALUES(?,?,?,?,?,?)',[r.id,d.amount,d.scope,d.conditions,start,end]);await event(cn,r,req.user,'quoted','Cotización enviada.');await notify(cn,{userId:r.client_id,requestId:r.id,kind:'quote',title:`Cotización recibida · ${ref(r.id)}`,body:`${req.user.name} envió una propuesta por S/ ${d.amount.toFixed(2)}.`,link:`/solicitud?id=${r.id}#cotizacion`});return q.insertId;});res.status(201).json({id:quote});
 });
 app.post('/api/requests/:id/quotes/:quoteId/respond',auth('client'),async(req,res)=>{
  const r=await owned(req),qid=z.coerce.number().int().positive().parse(req.params.quoteId),d=z.object({accept:z.boolean()}).parse(req.body);
  await transaction(r.professional_id,async cn=>{const [[current]]=await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE',[r.id]);const [[q]]=await cn.execute('SELECT * FROM quotes WHERE id=? AND request_id=? FOR UPDATE',[qid,r.id]);if(current.status!=='quoted'||q?.status!=='pending')fail('La cotización cambió. Actualiza la solicitud.');
   if(d.accept){if(!future(q.starts_at))fail('El horario de la cotización ya pasó. Solicita una nueva propuesta.');const [[p]]=await cn.execute('SELECT available FROM professional_profiles WHERE user_id=?',[r.professional_id]);if(!p.available)fail('El profesional pausó su disponibilidad.');await scheduleFits(cn,r.professional_id,q.starts_at,q.ends_at,r.id);await cn.execute('UPDATE requests SET booking_start=?,booking_end=? WHERE id=?',[q.starts_at,q.ends_at,r.id]);}
   await cn.execute('UPDATE quotes SET status=? WHERE id=?',[d.accept?'accepted':'rejected',qid]);await event(cn,r,req.user,d.accept?'contracted':'pending',d.accept?'Cotización aceptada y contratación confirmada.':'El cliente rechazó la cotización. Puede recibir una nueva propuesta.');
   await notify(cn,{userId:r.professional_id,requestId:r.id,kind:'status',title:`${d.accept?'Cotización aceptada':'Cotización rechazada'} · ${ref(r.id)}`,body:`${req.user.name} ${d.accept?'aceptó tu cotización y confirmó la contratación.':'rechazó la cotización. Puedes enviar una nueva propuesta.'}`,link:`/solicitud?id=${r.id}`});
  });res.json({message:'Respuesta guardada.'});
 });
 app.patch('/api/requests/:id/status',auth(),async(req,res)=>{
  const r=await owned(req),d=z.object({status:z.enum(['rejected','cancelled','en_route','arrived','in_progress','awaiting_confirmation','completed']),note:z.string().trim().max(300).default('')}).parse(req.body);
  const rules=req.user.role==='client'?{pending:['cancelled'],quoted:['cancelled'],accepted:['cancelled'],contracted:['cancelled'],awaiting_confirmation:['completed']}:{pending:['rejected'],quoted:['rejected'],accepted:['en_route','cancelled'],contracted:['en_route','cancelled'],en_route:['arrived'],arrived:['in_progress'],in_progress:['awaiting_confirmation']};
  if(['rejected','cancelled'].includes(d.status)&&d.note.length<5)fail('Indica brevemente el motivo.',422);
  await transaction(r.professional_id,async cn=>{const [[current]]=await cn.execute('SELECT * FROM requests WHERE id=? FOR UPDATE',[r.id]);if(!rules[current.status]?.includes(d.status))fail('Esta acción ya no está disponible para el estado actual. Actualiza la solicitud.');if(current.booking_start){const startMs=parseLimaMs(current.booking_start);if(Number.isFinite(startMs)){if(d.status==='en_route'&&Date.now()<startMs-2*60*60*1000)fail('Aún no es la fecha del horario confirmado. Podrás iniciar el desplazamiento desde 2 horas antes de la cita.');if(['arrived','in_progress','awaiting_confirmation'].includes(d.status)&&Date.now()<startMs-60*60*1000)fail('No puedes registrar la llegada ni iniciar el trabajo antes del horario confirmado.');}}await event(cn,r,req.user,d.status,d.note);if(current.status==='en_route')await clearTracking(cn,r.id);if(['cancelled','rejected'].includes(d.status))await cn.execute("UPDATE quotes SET status='superseded' WHERE request_id=? AND status='pending'",[r.id]);const recipientId=req.user.id===r.client_id?r.professional_id:r.client_id;await notify(cn,{userId:recipientId,requestId:r.id,kind:'status',title:`Estado actualizado · ${ref(r.id)}`,body:statusNotice[d.status]||`${req.user.name} actualizó la solicitud.`,link:`/solicitud?id=${r.id}`});});res.json({message:'El estado de la solicitud se actualizó.'});
 });
 app.post('/api/requests/:id/review',auth('client'),async(req,res)=>{
  const r=await owned(req),d=z.object({rating:z.number().int().min(1).max(5),comment:z.string().trim().max(1000).optional().default('')}).parse(req.body);
  await transaction(r.professional_id,async cn=>{const [[current]]=await cn.execute('SELECT status FROM requests WHERE id=? FOR UPDATE',[r.id]);if(current.status!=='completed')fail('Solo puedes calificar servicios finalizados.');const [[existing]]=await cn.execute('SELECT id FROM reviews WHERE request_id=?',[r.id]);if(existing)fail('Ya registraste una reseña para este servicio.');await cn.execute('INSERT INTO reviews(request_id,rating,comment) VALUES(?,?,?)',[r.id,d.rating,d.comment]);await notify(cn,{userId:r.professional_id,requestId:r.id,kind:'review',title:`Nueva reseña (${d.rating}/5) · ${ref(r.id)}`,body:`${req.user.name} calificó tu servicio con ${d.rating} de 5 estrellas.`,link:`/solicitud?id=${r.id}`});});res.status(201).json({message:'Gracias por compartir tu experiencia.'});
 });
 app.get('/api/professionals/:id/reviews',async(req,res)=>{const pid=z.coerce.number().int().positive().parse(req.params.id);const [reviews]=await pool.execute('SELECT v.id,v.rating,v.comment,v.created_at,SUBSTRING_INDEX(u.name," ",1) client_name FROM reviews v JOIN requests r ON r.id=v.request_id JOIN users u ON u.id=r.client_id WHERE r.professional_id=? ORDER BY v.id DESC LIMIT 50',[pid]);res.json({reviews});});
}
