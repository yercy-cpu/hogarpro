import { registerMarketplace, requestExtras } from './marketplace.js';
import express from 'express';
import {emailVerification} from './email-verification.js';
import { registerPasswordReset } from './password-reset.js';
import { notifyUser, registerNotifications } from './notifications.js';
import { registerMessages } from './messages.js';
import { pointSchema, registerTracking } from './tracking.js';
import { registerAdmin } from './admin.js';
import { registerCatalogManagement } from './admin-catalog.js';
import { registerCredentials } from './credentials.js';
import { registerIncidents } from './incidents.js';
import { profileExtrasSchema, registerProfileExtras, saveProfileExtras } from './account-profile.js';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'node:crypto';
import { z, ZodError } from 'zod';

const text = (min,max) => z.string().trim().min(min).max(max);
const phone = z.string().regex(/^9[0-9]{8}$/, 'Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');
const profileSchema = profileExtrasSchema.extend({name:text(3,100),phone,district:text(3,100),bio:text(10,1500).optional(),experience_years:z.number().int().min(0).max(60).optional(),category_ids:z.array(z.number().int().positive()).min(1).max(6).optional()});

export function computeRecognitionLevel({ approvedCredentials, rating, reviewCount }) {
 const creds = Number(approvedCredentials || 0);
 const score = Number(rating || 0);
 const reviews = Number(reviewCount || 0);
 if (creds < 1) return null;
 if (score >= 4.8 && reviews >= 15) return 'expert';
 if (score >= 4.5 && reviews >= 5) return 'featured';
 return 'verified';
}
const registerSchema = z.object({name:text(3,100),email:z.string().trim().toLowerCase().email().max(190),phone,password:z.string().min(8).max(72),role:z.enum(['client','professional']),district:text(3,100),category_id:z.number().int().positive().optional(),experience_years:z.number().int().min(0).max(60).optional(),bio:text(10,1500).optional()}).superRefine((d,c)=>{if(d.role==='professional'&&(!d.category_id||d.experience_years===undefined||!d.bio))c.addIssue({code:'custom',path:['category_id'],message:'Completa tu especialidad, experiencia y descripción.'});});
const requestSchema = z.object({submission_key:z.uuid().optional(),destination:pointSchema.optional().nullable(),category_id:z.number().int().positive(),professional_id:z.number().int().positive(),description:text(10,1500),address:text(5,200),district:text(3,100),reference:z.string().trim().max(250).default(''),preferred_when:z.enum(['soon','scheduled']),preferred_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),preferred_time:z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),attachments:z.array(z.object({name:text(1,100),data:z.string().max(2800000)})).max(3).default([])}).superRefine((d,c)=>{if(d.preferred_when==='scheduled'&&(!d.preferred_date||!d.preferred_time))c.addIssue({code:'custom',path:['preferred_date'],message:'Selecciona fecha y hora.'});});
class ApiError extends Error {
 constructor(status,message,field){super(message);this.status=status;if(field)this.fields={[field]:message};}
}
const digest = token => createHash('sha256').update(token).digest('hex');
const publicUser = row => ({id:row.id,name:row.name,email:row.email,phone:row.phone,role:row.role,district:row.district});
const cookie='hogarpro_session';
const loginSchema=z.object({email:z.string().trim().toLowerCase().email().max(190),password:z.string().min(1).max(72),access:z.literal('admin').optional()});
function id(value){if(!/^\d{1,10}$/.test(String(value))||Number(value)<1)throw new ApiError(400,'Identificador no válido.');return Number(value);}
const contactStatuses="'accepted','contracted','en_route','arrived','in_progress','awaiting_confirmation'";
const requestSelect=`SELECT r.*,c.name category_name,u.name client_name,p.name professional_name,
 CASE WHEN r.status IN (${contactStatuses}) THEN u.phone ELSE '' END client_phone,
 CASE WHEN r.status IN (${contactStatuses}) THEN p.phone ELSE '' END professional_phone,
 EXISTS(SELECT 1 FROM reviews v WHERE v.request_id=r.id) has_review
 FROM requests r JOIN categories c ON c.id=r.category_id JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id`;

export function createApp(pool,{origins=(process.env.FRONTEND_ORIGINS||'http://localhost:4321,http://127.0.0.1:4321').split(','),production=process.env.NODE_ENV==='production',verification={},passwordReset={}}={}) {
 const app=express();app.disable('x-powered-by');
 if(process.env.TRUST_PROXY){
  const tp=process.env.TRUST_PROXY.trim();
  app.set('trust proxy',/^\d+$/.test(tp)?Number(tp):tp==='true'?true:tp==='false'?false:tp);
 }
 app.use(helmet());app.use(express.json({limit:'9mb'}));app.use(cookieParser());
 const sessionCookie={httpOnly:true,sameSite:'lax',secure:production};
 const cookieOptions={...sessionCookie,path:'/',maxAge:7*24*60*60*1000};
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin&&!origins.includes(req.headers.origin))return res.status(403).json({error:'Origen de solicitud no permitido.'});next();});
 app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:80,skip:req=>['GET','HEAD','OPTIONS'].includes(req.method),standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Demasiados intentos. Espera unos minutos antes de volver a intentar.'}}));
 app.use('/api',async(req,res,next)=>{const token=req.cookies[cookie];req.user=null;if(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)){const [[u]]=await pool.execute('SELECT u.id,u.name,u.email,u.phone,u.role,u.district FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.email_verified=1',[digest(token)]);req.user=u||null;}next();});
 const auth=(role)=>(req,res,next)=>{if(!req.user)return next(new ApiError(401,'Inicia sesión para continuar.'));if(role&&req.user.role!==role)return next(new ApiError(403,'Tu cuenta no tiene acceso a esta acción.'));next();};
 function writeSessionCookie(res,token){res.clearCookie(cookie,{...sessionCookie,path:'/api'});res.cookie(cookie,token,cookieOptions);}
 async function session(res,userId){const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))',[digest(token),userId]);writeSessionCookie(res,token);}
 async function clearSession(req,res){if(typeof req.cookies[cookie]==='string')await pool.execute('DELETE FROM sessions WHERE token_hash=?',[digest(req.cookies[cookie])]);res.clearCookie(cookie,{...sessionCookie,path:'/api'});res.clearCookie(cookie,{...sessionCookie,path:'/'});}
 const email=emailVerification(pool,{production,ApiError,session,publicUser,...verification});
 email.register(app);
 registerPasswordReset(app,pool,{production,ApiError,...passwordReset});
 registerNotifications(app,pool,{auth,ApiError,id});
 app.get('/api/health',async(req,res)=>{await pool.query('SELECT 1');res.json({status:'ok',database:'connected'});});
 app.get('/api/auth/me',async(req,res)=>{res.set('Cache-Control','private, no-store');let user=req.user?publicUser(req.user):null;if(user?.role==='professional'){const [[p]]=await pool.execute('SELECT bio,experience_years,available,rating,review_count FROM professional_profiles WHERE user_id=?',[user.id]);const [[scores]]=await pool.execute('SELECT COALESCE(ROUND(AVG(v.rating),1),0) rating,COUNT(*) review_count FROM reviews v JOIN requests r ON r.id=v.request_id WHERE r.professional_id=?',[user.id]);const [[creds]]=await pool.execute("SELECT COUNT(*) approved_credentials FROM professional_credentials WHERE professional_id=? AND status='approved'",[user.id]);const approvedCredentials=Number(creds?.approved_credentials||0);user={...user,...p,...scores,available:Boolean(p?.available),approved_credentials:approvedCredentials,recognition_level:computeRecognitionLevel({approvedCredentials,rating:scores?.rating,reviewCount:scores?.review_count})};}
  if(user&&req.query.migrateHomeCookie==='1'){
   writeSessionCookie(res,req.cookies[cookie]);
   return res.json({user,homeCookieMigrated:true});
  }
  res.json({user});
 });
 app.post('/api/auth/register',async(req,res)=>{
  const d=registerSchema.parse(req.body);
  email.ensureConfigured();
  async function resume(){
   const [[existing]]=await pool.execute('SELECT id,email,email_verified,password_hash FROM users WHERE email=?',[d.email]);
   if(!existing)return false;
   if(existing.email_verified||!await bcrypt.compare(d.password,existing.password_hash)){
    throw new ApiError(409,'Este correo ya tiene una cuenta. Puedes iniciar sesión.');
   }
   await clearSession(req,res);email.open(res,existing.id);
   res.status(202).json({pending:true,...await email.issue(existing)});
   return true;
  }
  if(await resume())return;
  const hash=await bcrypt.hash(d.password,12);const cn=await pool.getConnection();let uid;
  try{await cn.beginTransaction();if(d.role==='professional'){const [[c]]=await cn.execute('SELECT id FROM categories WHERE id=? AND enabled=1 FOR UPDATE',[d.category_id]);if(!c)throw new ApiError(422,'Selecciona una categoría válida.');}const [[phoneOwner]]=await cn.execute('SELECT id,email,email_verified FROM users WHERE phone=? FOR UPDATE',[d.phone]);if(phoneOwner){if(Number(phoneOwner.email_verified)===1)throw new ApiError(409,'Este número de celular ya está registrado en otra cuenta.','phone');if(phoneOwner.email!==d.email)await cn.execute('DELETE FROM users WHERE id=? AND email_verified=0',[phoneOwner.id]);}const [r]=await cn.execute('INSERT INTO users(name,email,phone,password_hash,role,district,email_verified) VALUES(?,?,?,?,?,?,0)',[d.name,d.email,d.phone,hash,d.role,d.district]);uid=r.insertId;if(d.role==='professional'){await cn.execute('INSERT INTO professional_profiles(user_id,bio,experience_years) VALUES(?,?,?)',[uid,d.bio,d.experience_years]);await cn.execute('INSERT INTO professional_categories(professional_id,category_id) VALUES(?,?)',[uid,d.category_id]);}await cn.commit();}catch(e){await cn.rollback();if(e.code!=='ER_DUP_ENTRY')throw e;uid=undefined;}finally{cn.release();}
  if(!uid){
   if(await resume())return;
   const [[phoneOwner]]=await pool.execute('SELECT id FROM users WHERE phone=?',[d.phone]);
   if(phoneOwner)throw new ApiError(409,'Este número de celular ya está registrado en otra cuenta.','phone');
   throw new ApiError(409,'No se pudo completar el registro. Vuelve a intentarlo.');
  }
  await clearSession(req,res);email.open(res,uid);
  res.status(201).json({pending:true,...await email.issue({id:uid,email:d.email})});
 });
 app.post('/api/auth/login',async(req,res)=>{const d=loginSchema.parse(req.body);const [[u]]=await pool.execute('SELECT * FROM users WHERE email=?',[d.email]);const hash=u?.password_hash||'$2b$12$Vktc6YX3.tu8iQ0CP7ZkC.XkbuvMd8LMTzmVvONNpp7h8n8WbjICi';if(!await bcrypt.compare(d.password,hash)||!u)throw new ApiError(401,'El correo o la contraseña no son correctos.');if(d.access==='admin'&&u.role!=='admin')throw new ApiError(403,'Esta sección requiere una cuenta administradora.');if(!u.email_verified){email.ensureConfigured();await clearSession(req,res);email.open(res,u.id);return res.status(202).json({pending:true,delivery:'idle',retryAfter:0});}if(req.cookies[cookie])await pool.execute('DELETE FROM sessions WHERE token_hash=?',[digest(req.cookies[cookie])]);await session(res,u.id);email.close(res);res.json({user:publicUser(u)});});
 app.post('/api/auth/logout',async(req,res)=>{await clearSession(req,res);email.close(res);res.status(204).end();});
 app.get('/api/categories',async(req,res)=>{const [categories]=await pool.query('SELECT id,name,slug,description FROM categories WHERE enabled=1 ORDER BY id');res.json({categories});});
 const reviewsSummarySql='LEFT JOIN (SELECT r.professional_id,ROUND(AVG(v.rating),1) rating,COUNT(*) review_count FROM reviews v JOIN requests r ON r.id=v.request_id GROUP BY r.professional_id) v ON v.professional_id=u.id';
 const credentialsSummarySql="LEFT JOIN (SELECT professional_id,COUNT(*) approved_credentials FROM professional_credentials WHERE status='approved' GROUP BY professional_id) cred ON cred.professional_id=u.id";
 async function professionals(where,args,sort='name',page=1,limit=12){const offset=(page-1)*limit;const [rows]=await pool.execute(`SELECT u.id,u.name,u.district,p.bio,p.experience_years,p.available,EXISTS(SELECT 1 FROM user_profile_extras e WHERE e.user_id=u.id AND e.photo_mime IS NOT NULL) has_photo,COALESCE(v.rating,0) rating,COALESCE(v.review_count,0) review_count,COALESCE(cred.approved_credentials,0) approved_credentials FROM users u JOIN professional_profiles p ON p.user_id=u.id ${reviewsSummarySql} ${credentialsSummarySql} WHERE u.email_verified=1 AND (${where}) ORDER BY ${{name:"u.name,u.id",rating:"COALESCE(v.rating,0) DESC,COALESCE(v.review_count,0) DESC,u.id",experience:"p.experience_years DESC,u.id"}[sort]||"u.name,u.id"} LIMIT ? OFFSET ?`,[...args,limit,offset]);if(!rows.length)return [];const [categories]=await pool.query('SELECT pc.professional_id,c.id,c.name,c.slug FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE c.enabled=1 AND pc.professional_id IN (?)',[rows.map(x=>x.id)]);return rows.map(r=>{const rating=Number(r.rating),reviewCount=Number(r.review_count),approvedCredentials=Number(r.approved_credentials||0);return {...r,available:Boolean(r.available),has_photo:Boolean(r.has_photo),rating,review_count:reviewCount,approved_credentials:approvedCredentials,recognition_level:computeRecognitionLevel({approvedCredentials,rating,reviewCount}),categories:categories.filter(c=>c.professional_id===r.id).map(({professional_id,...c})=>c)};});}
 app.get('/api/professionals',async(req,res)=>{const q=z.string().max(100).parse(req.query.q||'').trim();const page=z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);const limit=z.coerce.number().int().min(1).max(100).default(12).parse(req.query.limit);const args=[];let where='u.role="professional" AND EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1)';if(req.query.category){where+=' AND EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1 AND c.slug=?)';args.push(z.string().max(80).parse(req.query.category));}if(q){where+=' AND (u.name LIKE ? OR p.bio LIKE ? OR EXISTS (SELECT 1 FROM professional_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.professional_id=u.id AND c.enabled=1 AND c.name LIKE ?))';args.push(...Array(3).fill(`%${q}%`));}if(req.query.district){where+=' AND u.district LIKE ?';args.push('%'+z.string().trim().max(100).parse(req.query.district)+'%');}if(req.query.available==='true')where+=' AND p.available=1';let needsReviews=false;if(req.query.min_rating){needsReviews=true;where+=' AND COALESCE(v.rating,0)>=?';args.push(z.coerce.number().min(0).max(5).parse(req.query.min_rating));}const sort=z.enum(['name','rating','experience']).default('name').parse(req.query.sort);const [[{total}]]=await pool.execute(`SELECT COUNT(*) total FROM users u JOIN professional_profiles p ON p.user_id=u.id ${needsReviews?reviewsSummarySql:''} WHERE u.email_verified=1 AND (${where})`,args);const list=await professionals(where,args,sort,page,limit);const totalCount=Number(total);res.json({professionals:list,page,limit,total:totalCount,hasNext:(page-1)*limit+list.length<totalCount});});
 app.get('/api/professionals/:id',async(req,res)=>{const [professional]=await professionals('u.id=? AND u.role="professional"',[id(req.params.id)],'name',1,1);if(!professional)throw new ApiError(404,'No encontramos este profesional.');res.json({professional});});
 registerProfileExtras(app,pool,auth,ApiError,id);
 app.put('/api/me',auth(),async(req,res)=>{const d=profileSchema.parse(req.body);const cn=await pool.getConnection();try{await cn.beginTransaction();const [[phoneOwner]]=await cn.execute('SELECT id,email_verified FROM users WHERE phone=? AND id<>? FOR UPDATE',[d.phone,req.user.id]);if(phoneOwner){if(Number(phoneOwner.email_verified)===1)throw new ApiError(409,'Este número de celular ya está registrado en otra cuenta.','phone');await cn.execute('DELETE FROM users WHERE id=? AND email_verified=0',[phoneOwner.id]);}await cn.execute('UPDATE users SET name=?,phone=?,district=? WHERE id=?',[d.name,d.phone,d.district,req.user.id]);if(req.user.role==='professional'&&d.bio!==undefined&&d.experience_years!==undefined)await cn.execute('UPDATE professional_profiles SET bio=?,experience_years=? WHERE user_id=?',[d.bio,d.experience_years,req.user.id]);if(req.user.role==='professional'&&d.category_ids!==undefined){const uniqueIds=[...new Set(d.category_ids)];const [validCats]=await cn.query('SELECT id FROM categories WHERE enabled=1 AND id IN (?)',[uniqueIds]);if(validCats.length!==uniqueIds.length)throw new ApiError(422,'Selecciona especialidades válidas.','category_ids');await cn.execute('DELETE FROM professional_categories WHERE professional_id=?',[req.user.id]);for(const catId of uniqueIds)await cn.execute('INSERT INTO professional_categories(professional_id,category_id) VALUES(?,?)',[req.user.id,catId]);}await saveProfileExtras(cn,req.user,d,ApiError);await cn.commit();}catch(e){await cn.rollback();if(e.code==='ER_DUP_ENTRY')throw new ApiError(409,'Este número de celular ya está registrado en otra cuenta.','phone');throw e;}finally{cn.release();}res.json({message:'Tu perfil se actualizó correctamente.'});});
 app.patch('/api/me/availability',auth('professional'),async(req,res)=>{const d=z.object({available:z.boolean()}).parse(req.body);await pool.execute('UPDATE professional_profiles SET available=? WHERE user_id=?',[d.available,req.user.id]);res.json(d);});
 const requestStatusFilter=z.enum(['all','pending','accepted','rejected','cancelled','completed','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation']).default('all');
 app.get('/api/requests',auth(),async(req,res)=>{
  const page=z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
  const limit=z.coerce.number().int().min(1).max(100).default(20).parse(req.query.limit);
  const status=requestStatusFilter.parse(req.query.status||'all');
  const q=z.string().trim().max(100).parse(req.query.q||'');
  const field=req.user.role==='client'?'client_id':'professional_id';
  const [grouped]=await pool.execute(`SELECT status,COUNT(*) total FROM requests WHERE ${field}=? GROUP BY status`,[req.user.id]);
  const counts=Object.fromEntries(grouped.map(row=>[row.status,Number(row.total)]));
  const totalAll=grouped.reduce((sum,row)=>sum+Number(row.total),0);
  let where=status==='all'?`r.${field}=?`:`r.${field}=? AND r.status=?`;
  const args=status==='all'?[req.user.id]:[req.user.id,status];
  if(q){
   if(/^HP-0*\d+$/i.test(q)){
    where+=' AND r.id=?';
    args.push(Number(q.slice(3)));
   }else{
    const term='%'+q.replace(/[!%_]/g,'!$&')+'%';
    where+=" AND (CAST(r.id AS CHAR) LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!' OR c.name LIKE ? ESCAPE '!')";
    args.push(term,term,term,term);
   }
  }
  let total=status==='all'?totalAll:(counts[status]||0);
  if(q){
   const [[countRow]]=await pool.execute(`SELECT COUNT(*) total FROM requests r JOIN categories c ON c.id=r.category_id JOIN users u ON u.id=r.client_id JOIN users p ON p.id=r.professional_id WHERE ${where}`,args);
   total=Number(countRow.total);
  }
  const [requests]=await pool.execute(`${requestSelect} WHERE ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`,[...args,limit,(page-1)*limit]);
  res.json({requests,page,limit,total,hasNext:(page-1)*limit+requests.length<total,totalAll,counts});
 });
 async function owned(req){const [[r]]=await pool.execute(`${requestSelect} WHERE r.id=?`,[id(req.params.id)]);if(!r||(r.client_id!==req.user.id&&r.professional_id!==req.user.id))throw new ApiError(404,'No encontramos esta solicitud en tu cuenta.');return r;}
 app.get('/api/requests/:id',auth(),async(req,res)=>{const r=await owned(req);const [events]=await pool.execute('SELECT e.id,e.status,e.note,e.created_at,u.name actor_name FROM request_events e JOIN users u ON u.id=e.actor_id WHERE e.request_id=? ORDER BY e.id',[r.id]);const [attachments]=await pool.execute('SELECT id,filename,mime_type FROM request_attachments WHERE request_id=?',[r.id]);res.json({request:{...await requestExtras(pool,r),events,attachments}});});
 app.get('/api/requests/:id/attachments/:attachmentId',auth(),async(req,res)=>{const r=await owned(req);const [[a]]=await pool.execute('SELECT mime_type,data FROM request_attachments WHERE request_id=? AND id=?',[r.id,id(req.params.attachmentId)]);if(!a)throw new ApiError(404,'Archivo no encontrado.');res.type(a.mime_type).send(a.data);});
 app.post('/api/requests',auth('client'),async(req,res)=>{
  const {submission_key:key,...d}=requestSchema.parse(req.body);
  const fingerprint=key?digest(JSON.stringify(d)):null;
  const cn=await pool.getConnection();
  let requestId;
  try{
   await cn.beginTransaction();
   if(key){
    await cn.execute(`INSERT INTO request_submissions(client_id,submission_key,payload_hash) VALUES(?,?,?)
     ON DUPLICATE KEY UPDATE submission_key=submission_key`,[req.user.id,key,fingerprint]);
    const [[submission]]=await cn.execute('SELECT payload_hash,request_id FROM request_submissions WHERE client_id=? AND submission_key=? FOR UPDATE',[req.user.id,key]);
    if(submission.payload_hash!==fingerprint)throw new ApiError(409,'Este envío ya se usó con otros datos. Vuelve a abrir el formulario.');
    if(submission.request_id){
     await cn.commit();
     return res.status(200).json({id:submission.request_id,message:'Tu solicitud fue enviada.'});
    }
   }
   const [[professional]]=await cn.execute(`SELECT pp.user_id,pp.available FROM professional_profiles pp
    JOIN users u ON u.id=pp.user_id AND u.email_verified=1 JOIN professional_categories pc ON pc.professional_id=pp.user_id
    WHERE pp.user_id=? AND pc.category_id=?`,[d.professional_id,d.category_id]);
   if(!professional)throw new ApiError(422,'El profesional no atiende la categoría seleccionada.','professional_id');
   if(!professional.available)throw new ApiError(409,'El profesional pausó sus solicitudes. Elige otra opción.','professional_id');
   if(d.preferred_when==='scheduled'){const day=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Lima'});const date=new Date(`${d.preferred_date}T${d.preferred_time}:00-05:00`);const calendar=new Date(`${d.preferred_date}T12:00:00Z`);if(!Number.isFinite(date.getTime())||!Number.isFinite(calendar.getTime())||calendar.toISOString().slice(0,10)!==d.preferred_date||d.preferred_date<day||date.getTime()<Date.now())throw new ApiError(422,'Elige una fecha y hora futuras válidas.','preferred_date');}
   const files=d.attachments.map(attachment=>{
    const match=attachment.data.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if(!match)throw new ApiError(422,'Adjunta imágenes JPG, PNG o WebP.','attachments');
    const data=Buffer.from(match[2],'base64');
    const valid=match[1]==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
     match[1]==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:
     data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WEBP';
    if(!valid||!data.length||data.length>2*1024*1024)throw new ApiError(422,'Cada imagen debe ser válida y pesar como máximo 2 MB.','attachments');
    return {name:attachment.name,mime:match[1],data};
   });
   const [[category]]=await cn.execute('SELECT id FROM categories WHERE id=? AND enabled=1 FOR UPDATE',[d.category_id]);
   if(!category)throw new ApiError(409,'Esta categoría ya no recibe nuevas solicitudes.','category_id');
   const [inserted]=await cn.execute(`INSERT INTO requests(client_id,professional_id,category_id,description,address,district,reference,preferred_when,preferred_date,preferred_time)
    VALUES(?,?,?,?,?,?,?,?,?,?)`,[req.user.id,d.professional_id,d.category_id,d.description,d.address,d.district,d.reference,d.preferred_when,
     d.preferred_when==='scheduled'?d.preferred_date:null,d.preferred_when==='scheduled'?d.preferred_time:null]);
   requestId=inserted.insertId;
   if(d.destination)await cn.execute('INSERT INTO request_tracking(request_id,destination_lat,destination_lng) VALUES(?,?,?)',[requestId,d.destination.lat,d.destination.lng]);
   await cn.execute('INSERT INTO request_events(request_id,actor_id,status,note) VALUES(?,?,?,?)',[requestId,req.user.id,'pending','Solicitud enviada al profesional.']);
   await notifyUser(cn,{userId:d.professional_id,requestId,kind:'request',title:`Nueva solicitud · HP-${String(requestId).padStart(4,'0')}`,body:`${req.user.name} solicita atención en ${d.district}.`,link:`/solicitud?id=${requestId}`});
   for(const file of files)await cn.execute('INSERT INTO request_attachments(request_id,filename,mime_type,data) VALUES(?,?,?,?)',[requestId,file.name,file.mime,file.data]);
   if(key)await cn.execute('UPDATE request_submissions SET request_id=? WHERE client_id=? AND submission_key=?',[requestId,req.user.id,key]);
   await cn.commit();
  }catch(error){await cn.rollback();throw error;}
  finally{cn.release();}
  res.status(201).json({id:requestId,message:'Tu solicitud fue enviada.'});
 });
 registerMarketplace(app,pool,{auth,owned,ApiError,notifyUser});
 registerMessages(app,pool,{auth,owned,ApiError,notifyUser});
 registerAdmin(app,pool,auth);
 registerTracking(app,pool,{auth,owned,ApiError});
 registerIncidents(app,pool,{auth,owned,ApiError});
 registerCredentials(app,pool,{auth,ApiError});
 registerCatalogManagement(app,pool,{auth,ApiError});
 app.use('/api',(req,res)=>res.status(404).json({error:'Ruta no encontrada.'}));
 app.use((err,req,res,next)=>{if(err instanceof ZodError){const fields={};for(const issue of err.issues)fields[issue.path.join('.')]=issue.message;return res.status(422).json({error:'Revisa los campos y vuelve a intentarlo.',fields});}if(err instanceof ApiError&&err.status===503)return res.status(503).json({error:err.message});if(err.status&&err.status<500)return res.status(err.status).json({error:err.type==='entity.too.large'?'Los archivos superan el tamaño permitido.':err.type==='entity.parse.failed'?'El formato de la solicitud no es válido.':err.message,fields:err.fields});console.error('Error de API:',err.code||err.name);res.status(503).json({error:'No pudimos completar la operación. Inténtalo de nuevo en unos momentos.'});});
 return app;
}
