import {z} from 'zod';

const status=z.enum(['open','reviewing','resolved']);
const report=z.object({
 kind:z.enum(['service','conduct','payment','other']),
 description:z.string().trim().min(10).max(1500),
});
const decision=z.object({
 next:z.enum(['reviewing','resolved']),
 expected:status,
 note:z.string().trim().min(5).max(1000),
});
const incidentId=z.coerce.number().int().positive().max(4294967295);
const incidentFields='i.id,i.request_id,i.kind,i.description,i.status,i.created_at,i.updated_at';

export function registerIncidents(app,pool,{auth,owned,ApiError}) {
 const admin=auth('admin');
 function requireParticipant(req) {
  if(!['client','professional'].includes(req.user.role)){
   throw new ApiError(403,'Tu cuenta no tiene acceso a esta acción.');
  }
 }

 async function transaction(action) {
  const db=await pool.getConnection();
  try{
   await db.beginTransaction();
   const result=await action(db);
   await db.commit();
   return result;
  }catch(error){
   await db.rollback();
   throw error;
  }finally{
   db.release();
  }
 }

 app.get('/api/requests/:id/incidents',auth(),async(req,res)=>{
  requireParticipant(req);
  const request=await owned(req);
  const [incidents]=await pool.execute(`
   SELECT ${incidentFields},
    (SELECT e.note FROM service_incident_events e WHERE e.incident_id=i.id AND e.status<>'open' ORDER BY e.id DESC LIMIT 1) response
   FROM service_incidents i WHERE i.request_id=? AND i.reporter_id=? ORDER BY i.id DESC`,
  [request.id,req.user.id]);
  res.json({incidents});
 });

 app.post('/api/requests/:id/incidents',auth(),async(req,res)=>{
  requireParticipant(req);
  const request=await owned(req);
  const data=report.parse(req.body);
  const id=await transaction(async db=>{
   const [[current]]=await db.execute('SELECT id FROM requests WHERE id=? FOR UPDATE',[request.id]);
   if(!current)throw new ApiError(404,'No encontramos esta solicitud en tu cuenta.');
   const [[existing]]=await db.execute(
    "SELECT id FROM service_incidents WHERE request_id=? AND reporter_id=? AND status<>'resolved' LIMIT 1",
    [request.id,req.user.id]);
   if(existing)throw new ApiError(409,'Ya tienes un reporte abierto para esta solicitud.');
   const [result]=await db.execute(
    'INSERT INTO service_incidents(request_id,reporter_id,kind,description) VALUES(?,?,?,?)',
    [request.id,req.user.id,data.kind,data.description]);
   await db.execute(
    "INSERT INTO service_incident_events(incident_id,actor_id,status,note) VALUES(?,?,'open','')",
    [result.insertId,req.user.id]);
   return result.insertId;
  });
  res.status(201).json({id});
 });

 app.get('/api/admin/incidents',admin,async(req,res)=>{
  const {filter,page,q}=z.object({
   filter:z.enum(['all','open','reviewing','resolved']).default('all'),
   page:z.coerce.number().int().min(1).max(10000).default(1),
   q:z.string().trim().max(100).default(''),
  }).parse(req.query);
  const clauses=[];
  const args=[];
  if(filter!=='all'){clauses.push('i.status=?');args.push(filter);}
  if(q){
   if(/^IN-0*\d+$/i.test(q)){
    clauses.push('i.id=?');
    args.push(Number(q.slice(3)));
   }else if(/^HP-0*\d+$/i.test(q)){
    clauses.push('i.request_id=?');
    args.push(Number(q.slice(3)));
   }else{
    const term='%'+q.replace(/[!%_]/g,'!$&')+'%';
    clauses.push("(CAST(i.id AS CHAR) LIKE ? ESCAPE '!' OR CAST(i.request_id AS CHAR) LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!' OR cli.name LIKE ? ESCAPE '!' OR pro.name LIKE ? ESCAPE '!')");
    args.push(term,term,term,term,term);
   }
  }
  const where=clauses.length?'WHERE '+clauses.join(' AND '):'';
  const from='FROM service_incidents i JOIN users u ON u.id=i.reporter_id JOIN requests r ON r.id=i.request_id JOIN users cli ON cli.id=r.client_id JOIN users pro ON pro.id=r.professional_id';
  const [rows]=await pool.execute(`
   SELECT i.id,i.request_id,i.kind,i.status,i.created_at,i.updated_at,u.role reporter_role,u.name reporter_name,cli.name client_name,pro.name professional_name
   ${from} ${where}
   ORDER BY i.id DESC LIMIT 26 OFFSET ?`,[...args,(page-1)*25]);
  const [[totalRow]]=await pool.execute(`SELECT COUNT(*) total ${from} ${where}`,args);
  res.json({incidents:rows.slice(0,25),hasNext:rows.length>25,total:Number(totalRow.total)});
 });

 app.get('/api/admin/incidents/:incidentId',admin,async(req,res)=>{
  const id=incidentId.parse(req.params.incidentId);
  const [[incident]]=await pool.execute(`
   SELECT ${incidentFields},u.role reporter_role,u.name reporter_name,cli.name client_name,pro.name professional_name FROM service_incidents i
   JOIN users u ON u.id=i.reporter_id JOIN requests r ON r.id=i.request_id JOIN users cli ON cli.id=r.client_id JOIN users pro ON pro.id=r.professional_id WHERE i.id=?`,[id]);
  if(!incident)throw new ApiError(404,'No encontramos este reporte.');
  const [events]=await pool.execute(`
   SELECT e.id,e.status,e.note,e.created_at,u.role actor_role,
    CASE WHEN u.role='admin' THEN u.name ELSE NULL END actor_name
   FROM service_incident_events e JOIN users u ON u.id=e.actor_id
   WHERE e.incident_id=? ORDER BY e.id`,[id]);
  res.json({incident,events});
 });

 app.patch('/api/admin/incidents/:incidentId',admin,async(req,res)=>{
  const id=incidentId.parse(req.params.incidentId);
  const data=decision.parse(req.body);
  await transaction(async db=>{
   const [[incident]]=await db.execute('SELECT status FROM service_incidents WHERE id=? FOR UPDATE',[id]);
   if(!incident)throw new ApiError(404,'No encontramos este reporte.');
   if(incident.status!==data.expected||incident.status==='resolved'||incident.status===data.next){
    throw new ApiError(409,'El reporte cambió de estado. Actualiza antes de continuar.');
   }
   await db.execute('UPDATE service_incidents SET status=? WHERE id=?',[data.next,id]);
   await db.execute('INSERT INTO service_incident_events(incident_id,actor_id,status,note) VALUES(?,?,?,?)',
    [id,req.user.id,data.next,data.note]);
  });
  res.status(204).end();
 });
}
