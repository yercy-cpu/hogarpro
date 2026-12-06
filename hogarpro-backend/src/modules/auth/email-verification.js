import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {createMailSender} from '../../core/mailer.js';

const cookie='hogarpro_verification';
const ticketLifetime=60*60*1000;
const maxAttempts=5;
const cooldown=60;
const maxSends=5;
const sixDigits=z.object({code:z.string().regex(/^\d{6}$/)});
const emailSchema=z.object({email:z.string().trim().toLowerCase().email('Ingresa un correo válido.').max(190)});
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));

export function emailVerification(pool,{production,ApiError,session,publicUser,
 secret=process.env.EMAIL_VERIFICATION_SECRET,send=createMailSender()}){
 const configured=typeof secret==='string'&&Buffer.byteLength(secret)>=32;
 const serviceUnavailable='La verificación por correo no está disponible temporalmente.';
 function ensureConfigured(){
  if(!configured)throw new ApiError(503,serviceUnavailable);
 }
 const options={httpOnly:true,sameSite:'lax',secure:production,path:'/api/auth',maxAge:ticketLifetime};
 const close=res=>res.clearCookie(cookie,{httpOnly:true,sameSite:'lax',secure:production,path:'/api/auth'});
 const mac=(key,value)=>createHmac('sha256',key).update(value).digest('hex');
 const codeMac=(id,nonce,code)=>mac(secret,`verification-code:${id}:${nonce}:${code}`);
 function open(res,id){
  ensureConfigured();
  const token=`${id}.${Date.now()+ticketLifetime}.${randomBytes(16).toString('hex')}`;
  res.cookie(cookie,`${token}.${mac(secret,'verification-ticket:'+token)}`,options);
 }
 async function pending(req){
  ensureConfigured();
  const token=req.cookies[cookie];
  const match=typeof token==='string'&&/^(\d{1,10})\.(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if(!match||Number(match[2])<=Date.now()||!equal(match[4],mac(secret,'verification-ticket:'+token.slice(0,-65)))){
   throw new ApiError(401,'Vuelve a ingresar para continuar la verificación.');
  }
  const [[user]]=await pool.execute('SELECT * FROM users WHERE id=? AND email_verified=0',[Number(match[1])]);
  if(!user)throw new ApiError(401,'Vuelve a ingresar para continuar la verificación.');
  return user;
 }
 async function transaction(work){
  const db=await pool.getConnection();
  try{
   await db.beginTransaction();
   const result=await work(db);
   await db.commit();
   return result;
  }catch(error){
   await db.rollback();
   throw error;
  }finally{db.release();}
 }
 async function issue(user){
  ensureConfigured();
  if(!send)return {delivery:'unavailable',retryAfter:0};
  const issuance=await transaction(async db=>{
   const [[current]]=await db.execute('SELECT email_verified FROM users WHERE id=? FOR UPDATE',[user.id]);
   if(!current||current.email_verified)return {delivery:'idle',retryAfter:0};
   const [[previous]]=await db.execute(`
    SELECT nonce,code_mac,sends,
     TIMESTAMPDIFF(SECOND,sent_at,UTC_TIMESTAMP()) since_send,
     TIMESTAMPDIFF(SECOND,window_start,UTC_TIMESTAMP()) since_window
    FROM email_verifications WHERE user_id=? FOR UPDATE`,[user.id]);
   const withinWindow=previous&&previous.since_window<3600;
   const wait=Math.max(previous?cooldown-previous.since_send:0,
    withinWindow&&previous.sends>=maxSends?3600-previous.since_window:0);
   if(wait>0)return {delivery:'limited',retryAfter:wait};
   let code;
   do{code=String(randomInt(1000000)).padStart(6,'0');}
   while(previous?.code_mac&&equal(previous.code_mac,codeMac(user.id,previous.nonce,code)));
   const nonce=randomBytes(16).toString('hex');
   await db.execute(`
    INSERT INTO email_verifications(user_id,nonce,code_mac,expires_at,sent_at,window_start,sends,attempts)
    VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE),UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,0)
    ON DUPLICATE KEY UPDATE nonce=VALUES(nonce),code_mac=VALUES(code_mac),expires_at=VALUES(expires_at),
     sent_at=VALUES(sent_at),window_start=IF(?,window_start,VALUES(window_start)),sends=?,attempts=0`,
   [user.id,nonce,codeMac(user.id,nonce,code),Boolean(withinWindow),withinWindow?previous.sends+1:1]);
   return {code,nonce};
  });
  if(!issuance.code)return issuance;
  try{
   await send(user.email,issuance.code);
   return {delivery:'sent',retryAfter:cooldown};
  }catch{
   await pool.execute('UPDATE email_verifications SET code_mac=NULL WHERE user_id=? AND nonce=?',[user.id,issuance.nonce]);
   return {delivery:'failed',retryAfter:cooldown};
  }
 }
 function register(app){
  app.get('/api/auth/verification',async(req,res)=>{
   const user=await pending(req);
   res.json({email:user.email});
  });
  app.post('/api/auth/verification/resend',async(req,res)=>{
   const user=await pending(req);
   res.json(await issue(user));
  });
  app.patch('/api/auth/verification/email',async(req,res)=>{
   const user=await pending(req);
   const {email}=emailSchema.parse(req.body);
   if(email===user.email)throw new ApiError(422,'Ingresa un correo diferente al actual.','email');
   await transaction(async db=>{
    const [[current]]=await db.execute('SELECT id,email_verified FROM users WHERE id=? FOR UPDATE',[user.id]);
    if(!current||current.email_verified)throw new ApiError(401,'Vuelve a ingresar para continuar la verificación.');
    const [[existing]]=await db.execute('SELECT id,email_verified FROM users WHERE email=? AND id<>? FOR UPDATE',[email,user.id]);
    if(existing){
     if(Number(existing.email_verified)===1)throw new ApiError(409,'Este correo ya tiene una cuenta. Puedes iniciar sesión.','email');
     await db.execute('DELETE FROM email_verifications WHERE user_id=?',[existing.id]);
     await db.execute('DELETE FROM users WHERE id=? AND email_verified=0',[existing.id]);
    }
    await db.execute('UPDATE users SET email=? WHERE id=? AND email_verified=0',[email,user.id]);
    await db.execute('DELETE FROM email_verifications WHERE user_id=?',[user.id]);
   });
   const delivery=await issue({...user,email});
   res.json({email,...delivery});
  });
  app.delete('/api/auth/verification',async(req,res)=>{
   const user=await pending(req);
   await transaction(async db=>{
    await db.execute('DELETE FROM email_verifications WHERE user_id=?',[user.id]);
    await db.execute('DELETE FROM users WHERE id=? AND email_verified=0',[user.id]);
   });
   close(res);
   res.status(204).end();
  });
  app.post('/api/auth/verification/verify',async(req,res)=>{
   const user=await pending(req);
   const {code}=sixDigits.parse(req.body);
   const failure=await transaction(async db=>{
    const [[current]]=await db.execute('SELECT email_verified FROM users WHERE id=? FOR UPDATE',[user.id]);
    if(!current||current.email_verified)return 'Vuelve a ingresar para continuar la verificación.';
    const [[challenge]]=await db.execute(`
     SELECT nonce,code_mac,attempts,expires_at<=UTC_TIMESTAMP() expired
     FROM email_verifications WHERE user_id=? FOR UPDATE`,[user.id]);
    if(!challenge?.code_mac||challenge.expired)return 'El código venció o no está disponible. Solicita uno nuevo.';
    if(challenge.attempts>=maxAttempts)return 'Agotaste los intentos. Solicita un código nuevo.';
    if(!equal(challenge.code_mac,codeMac(user.id,challenge.nonce,code))){
     await db.execute('UPDATE email_verifications SET attempts=attempts+1 WHERE user_id=?',[user.id]);
     return challenge.attempts+1>=maxAttempts?'Agotaste los intentos. Solicita un código nuevo.':'El código es incorrecto.';
    }
    await db.execute('UPDATE users SET email_verified=1 WHERE id=?',[user.id]);
    await db.execute('DELETE FROM email_verifications WHERE user_id=?',[user.id]);
    return null;
   });
   if(failure)throw new ApiError(422,failure);
   await session(res,user.id);
   close(res);
   res.json({user:publicUser(user)});
  });
 }
 return {ensureConfigured,open,close,issue,register};
}
