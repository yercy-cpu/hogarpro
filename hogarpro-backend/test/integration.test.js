import { before,after,test } from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import { initialize } from '../scripts/init-db.js';
import { makePool } from '../src/db.js';
import { createApp } from '../src/app.js';
const DB=process.env.HOGARPRO_TEST_DATABASE||'hogarpro_test';let pool,server,base,client,pro,other,gas,electric,rid;const created=[];
const suffix=Date.now();
const delivered=new Map(), resetDelivered=new Map(), failures=new Set();
async function call(path,{cookie,body,method='GET',origin}={}){const response=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body?{'Content-Type':'application/json'}:{}),...(origin?{origin}:{})},body:body?JSON.stringify(body):undefined});const data=response.status===204?null:await response.json();return {status:response.status,data,cookie:response.headers.getSetCookie().map(value=>value.split(';')[0]).find(value=>/^hogarpro_(session|verification)=.+/.test(value)),setCookie:response.headers.get('set-cookie')};}
const phonesByEmail=new Map();
let phoneSeq=0;
function phoneFor(email){if(!phonesByEmail.has(email)){phoneSeq+=1;phonesByEmail.set(email,String(987600000+phoneSeq));}return phonesByEmail.get(email);}
const registration=(role,email,category_id,phone)=>({role,name:role==='client'?'Cliente de prueba':'Profesional de prueba',email,phone:phone||phoneFor(email),password:'PruebaSegura2026!',district:'Tamburco, Abancay',...(role==='professional'?{category_id,bio:'Reparación de fugas para pruebas de integración.',experience_years:4}:{})});
async function pending(role,email,category_id){const r=await call('/auth/register',{method:'POST',body:registration(role,email,category_id)});assert.equal(r.status,201,JSON.stringify(r.data));assert.equal(r.data.pending,true);const [[row]]=await pool.execute('SELECT id,email_verified FROM users WHERE email=?',[email]);assert.equal(Number(row.email_verified),0);created.push(row.id);return {...r,id:row.id};}
const verify=(cookie,code)=>call('/auth/verification/verify',{method:'POST',cookie,body:{code}});
const resend=cookie=>call('/auth/verification/resend',{method:'POST',cookie});
async function register(role,email,category_id){const r=await pending(role,email,category_id);assert.match(delivered.get(email),/^\d{6}$/);assert.equal((await call('/requests',{cookie:r.cookie})).status,401);const verified=await verify(r.cookie,delivered.get(email));assert.equal(verified.status,200,JSON.stringify(verified.data));assert.equal(verified.data.user.role,role);return verified;}
async function cleanupUsers(ids){
 if(!pool||!ids.length)return;
 await pool.query('DELETE e FROM service_incident_events e JOIN service_incidents i ON i.id=e.incident_id WHERE i.reporter_id IN (?) OR i.request_id IN (SELECT id FROM requests WHERE client_id IN (?) OR professional_id IN (?)) OR e.actor_id IN (?)',[ids,ids,ids,ids]);
 await pool.query('DELETE FROM service_incidents WHERE reporter_id IN (?) OR request_id IN (SELECT id FROM requests WHERE client_id IN (?) OR professional_id IN (?))',[ids,ids,ids]);
 await pool.query('DELETE FROM professional_credentials WHERE professional_id IN (?)',[ids]);
 await pool.query('DELETE FROM requests WHERE client_id IN (?) OR professional_id IN (?)',[ids,ids]);
 await pool.query('DELETE FROM users WHERE id IN (?)',[ids]);
}
before(async()=>{assert.match(DB,/^hogarpro_test(?:_[a-zA-Z0-9]+)?$/);await initialize(DB);pool=makePool(DB);const [stale]=await pool.query("SELECT id FROM users WHERE email LIKE '%@example.test'");await cleanupUsers(stale.map(r=>r.id));server=createApp(pool,{verification:{secret:randomBytes(32).toString('hex'),send:async(email,code)=>{if(failures.delete(email))throw new Error('SMTP simulado');delivered.set(email,code);}},passwordReset:{secret:randomBytes(32).toString('hex'),send:async(payload)=>{resetDelivered.set(payload.to,payload.code);}}}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}/api`;const c=await call('/categories');gas=c.data.categories.find(c=>c.slug==='gasfiteria').id;electric=c.data.categories.find(c=>c.slug==='electricidad').id;client=await register('client',`cliente-${suffix}@example.test`);pro=await register('professional',`pro-${suffix}@example.test`,gas);other=await register('client',`otro-${suffix}@example.test`);});
after(async()=>{try{await cleanupUsers(created);}finally{if(server)await new Promise(r=>server.close(r));if(pool)await pool.end();}});
test('MySQL conectado y rutas privadas protegidas',async()=>{assert.equal((await call('/health')).data.database,'connected');assert.equal((await call('/requests')).status,401);assert.equal((await call('/auth/me')).data.user,null);});
test('Registro y perfil exigen celular peruano de 9 dígitos iniciando con 9',async()=>{
 for(const phone of ['12345678','1234567890','12345a789','123 456 789','+51987654321','676767979','000000000','123456789']){
  for(const role of ['client','professional']){
   const body={...registration(role,`phone-${role}-${suffix}@example.test`,gas),phone};
   const response=await call('/auth/register',{method:'POST',body});
   assert.equal(response.status,422);
   assert.equal(response.data.fields.phone,'Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');
  }
  const profile=await call('/me',{method:'PUT',cookie:client.cookie,body:{name:'Cliente de prueba',phone,district:'Abancay'}});
  assert.equal(profile.status,422);
  assert.equal(profile.data.fields.phone,'Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');
 }
});
test('Reenviar exige el comprobante temporal, incluso con una sesión de panel válida',async()=>{
 assert.equal((await resend(undefined)).status,401);
 assert.equal((await resend(client.cookie)).status,401);
 assert.equal((await resend('hogarpro_verification=sin-firma')).status,401);
});
test('La sesión anterior se puede usar en Inicio sin emitir un token nuevo', async()=>{
 const migrated=await call('/auth/me?migrateHomeCookie=1',{cookie:client.cookie});
 assert.equal(migrated.data.homeCookieMigrated,true);
 assert.equal(migrated.cookie,client.cookie);
 assert.match(migrated.setCookie,/Path=\/api; Expires=/);
 assert.match(migrated.setCookie,/Path=\/; Expires=.*HttpOnly/);
 const guest=await call('/auth/me?migrateHomeCookie=1');
 assert.equal(guest.data.user,null);
 assert.equal(guest.setCookie,null);
});
test('Registro cifra contraseña y usa una sesión HttpOnly opaca',async()=>{assert.match(client.setCookie,/HttpOnly/i);const [[row]]=await pool.execute('SELECT password_hash FROM users WHERE id=?',[client.data.user.id]);assert.notEqual(row.password_hash,'PruebaSegura2026!');assert.match(row.password_hash,/^\$2[aby]\$/);const [[s]]=await pool.execute('SELECT token_hash FROM sessions WHERE user_id=?',[client.data.user.id]);assert.notEqual(s.token_hash,client.cookie.split('=')[1]);assert.equal((await call('/auth/me',{cookie:client.cookie})).data.user.role,'client');});
test('Valida registro, roles, duplicados y credenciales',async()=>{const duplicate=await call('/auth/register',{method:'POST',body:{name:'Otra persona',email:`cliente-${suffix}@example.test`,phone:'987609999',password:'PruebaSegura2026!',role:'client',district:'Tamburco'}});assert.equal(duplicate.status,409);assert.equal((await call('/auth/register',{method:'POST',body:{role:'admin'}})).status,422);assert.equal((await call('/auth/login',{method:'POST',body:{email:`cliente-${suffix}@example.test`,password:'incorrecta'}})).status,401);assert.equal((await call('/auth/login',{method:'POST',body:{email:'nadie@example.test',password:'incorrecta'}})).status,401);});

test('Verificación controla código incorrecto, vencido, reenvío, consumo y reingreso',async()=>{
 const email=`codigo-${suffix}@example.test`;
 const registrationResult=await pending('client',email);
 const first=delivered.get(email);
 const wrong=first==='000000'?'000001':'000000';
 const [[row]]=await pool.execute('SELECT code_mac FROM email_verifications WHERE user_id=?',[registrationResult.id]);
 assert.match(row.code_mac,/^[a-f0-9]{64}$/);
 assert.notEqual(row.code_mac,first);
 assert.equal((await verify(registrationResult.cookie,wrong)).status,422);
 assert.equal((await resend(registrationResult.cookie)).data.delivery,'limited');
 const login=await call('/auth/login',{method:'POST',body:{email,password:'PruebaSegura2026!'}});
 assert.equal(login.status,202);
 assert.equal((await call('/auth/me',{cookie:login.cookie})).data.user,null);
 const legacyToken=randomBytes(32).toString('hex');
 await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))',
  [createHash('sha256').update(legacyToken).digest('hex'),registrationResult.id]);
 assert.equal((await call('/requests',{cookie:'hogarpro_session='+legacyToken})).status,401);
 await pool.execute('UPDATE email_verifications SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND),sent_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 61 SECOND) WHERE user_id=?',[registrationResult.id]);
 const expired=await verify(login.cookie,first);
 assert.equal(expired.status,422);assert.match(expired.data.error,/venció/);
 assert.equal((await resend(login.cookie)).data.delivery,'sent');
 const second=delivered.get(email);
 assert.notEqual(second,first);
 assert.equal((await verify(login.cookie,first)).status,422);
 const verified=await verify(login.cookie,second);
 assert.equal(verified.status,200);
 assert.equal((await verify(login.cookie,second)).status,401);
 const [[{total}]]=await pool.execute('SELECT COUNT(*) total FROM email_verifications WHERE user_id=?',[registrationResult.id]);
 assert.equal(Number(total),0);
});
test('Reintenta entrega fallida sin duplicar cuenta y limita intentos y emisiones',async()=>{
 const email=`reintento-${suffix}@example.test`;
 failures.add(email);
 const r=await pending('professional',email,gas);
 assert.equal(r.data.delivery,'failed');
 assert.equal((await call('/professionals/'+r.id)).status,404);
 await pool.execute('UPDATE email_verifications SET sent_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 61 SECOND) WHERE user_id=?',[r.id]);
 const duplicate=await call('/auth/register',{method:'POST',body:registration('professional',email,gas)});
 assert.equal(duplicate.status,202);
 assert.equal(duplicate.data.delivery,'sent');
 const [[{total}]]=await pool.execute('SELECT COUNT(*) total FROM users WHERE email=?',[email]);
 assert.equal(Number(total),1);
 const code=delivered.get(email);
 for(let i=0;i<5;i++)assert.equal((await verify(duplicate.cookie,code==='000000'?'000001':'000000')).status,422);
 assert.match((await verify(duplicate.cookie,code)).data.error,/Agotaste/);
 await pool.execute('UPDATE email_verifications SET sends=5,sent_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 61 SECOND) WHERE user_id=?',[r.id]);
 assert.equal((await resend(duplicate.cookie)).data.delivery,'limited');
});
test('Verificación permite corregir correo o cancelar un registro pendiente',async()=>{
 const typoEmail=`typo-${suffix}@example.test`;
 const fixedEmail=`corregido-${suffix}@example.test`;
 const reg=await pending('client',typoEmail);
 // Rechaza cambiar al mismo correo o al de una cuenta ya verificada
 assert.equal((await call('/auth/verification/email',{method:'PATCH',cookie:reg.cookie,body:{email:typoEmail}})).status,422);
 const taken=await call('/auth/verification/email',{method:'PATCH',cookie:reg.cookie,body:{email:client.data.user.email}});
 assert.equal(taken.status,409);
 assert.equal(taken.data.fields.email,'Este correo ya tiene una cuenta. Puedes iniciar sesión.');

 // Cambiar al correo correcto emite código inmediato y permite verificar
 const changed=await call('/auth/verification/email',{method:'PATCH',cookie:reg.cookie,body:{email:fixedEmail}});
 assert.equal(changed.status,200);
 assert.equal(changed.data.email,fixedEmail);
 assert.equal(changed.data.delivery,'sent');
 const otp=delivered.get(fixedEmail);
 assert.match(otp,/^\d{6}$/);
 assert.equal((await verify(reg.cookie,otp)).status,200);

 // Cancelar registro pendiente elimina usuario no verificado y cierra el ticket
 const cancelEmail=`cancelar-${suffix}@example.test`;
 const cancelReg=await pending('client',cancelEmail);
 const del=await call('/auth/verification',{method:'DELETE',cookie:cancelReg.cookie});
 assert.equal(del.status,204);
 const [[gone]]=await pool.execute('SELECT id FROM users WHERE email=?',[cancelEmail]);
 assert.equal(gone,undefined);
 assert.equal((await call('/auth/verification',{cookie:cancelReg.cookie})).status,401);
});
test('Las cuentas existentes de demostración conservan el acceso',async()=>{
 const existing=await call('/auth/login',{method:'POST',body:{email:'cliente@hogarpro.local',password:'HogarPro2026!'}});
 assert.equal(existing.status,200);
 await call('/auth/logout',{method:'POST',cookie:existing.cookie});
});

test('Catálogo filtra por categoría y parametriza la búsqueda',async()=>{const r=await call('/professionals?category=gasfiteria');assert.ok(r.data.professionals.some(p=>p.id===pro.data.user.id));assert.ok(r.data.professionals.every(p=>p.categories.some(c=>c.slug==='gasfiteria')));assert.equal((await call('/professionals?q='+encodeURIComponent("' OR 1=1 --"))).status,200);assert.equal((await call('/professionals/999999999')).status,404);});
const requestBody=()=>({category_id:gas,professional_id:pro.data.user.id,description:'Hay una fuga de agua debajo del lavadero.',address:'Av. Prueba 123',district:'Tamburco, Abancay',reference:'Frente al parque',preferred_when:'soon'});
test('Reintentar el mismo envío devuelve una única solicitud y un único evento',async()=>{
 const body={...requestBody(),submission_key:randomUUID()};
 const submit=(data=body)=>call('/requests',{method:'POST',cookie:client.cookie,body:data});
 const responses=await Promise.all([submit(),submit()]);
 assert.deepEqual(responses.map(result=>result.status).sort(),[200,201]);
 assert.equal(responses[0].data.id,responses[1].data.id);
 const id=responses[0].data.id;
 const pending=(await call('/requests/'+id,{cookie:pro.cookie})).data.request;
 assert.equal(pending.events.length,1);
 assert.equal(pending.client_phone,'');
 assert.equal(pending.professional_phone,'');
 assert.equal((await submit({...body,address:'Otro domicilio de prueba'})).status,409);
 const [[row]]=await pool.execute('SELECT COUNT(*) total FROM request_submissions WHERE client_id=? AND submission_key=?',[client.data.user.id,body.submission_key]);
 assert.equal(Number(row.total),1);
});
test('En producción la sesión usa Secure y solo permite orígenes configurados',async()=>{
 const publicOrigin='https://hogarpro.example';
 const secureServer=createApp(pool,{production:true,origins:[publicOrigin]}).listen(0,'127.0.0.1');
 await new Promise(resolve=>secureServer.once('listening',resolve));
 try{
  const url='http://127.0.0.1:'+secureServer.address().port+'/api/auth/login';
  const login=origin=>fetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({email:`cliente-${suffix}@example.test`,password:'PruebaSegura2026!'})});
  assert.equal((await login('https://otro.example')).status,403);
  const response=await login(publicOrigin);
  assert.equal(response.status,200);
  const session=response.headers.getSetCookie().find(value=>/^hogarpro_session=[a-f0-9]{64}/.test(value));
  assert.ok(session);
  assert.match(session,/; Path=\/;/);assert.match(session,/; HttpOnly/i);assert.match(session,/; Secure/i);assert.match(session,/; SameSite=Lax/i);
 }finally{await new Promise(resolve=>secureServer.close(resolve));}
});
test('Crea solicitud y solo la ven sus participantes',async()=>{const r=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()});assert.equal(r.status,201,JSON.stringify(r.data));rid=r.data.id;const d=await call('/requests/'+rid,{cookie:client.cookie});assert.equal(d.data.request.status,'pending');assert.equal(d.data.request.events.length,1);assert.equal((await call('/requests/'+rid,{cookie:other.cookie})).status,404);const own=await call('/requests',{cookie:pro.cookie});assert.ok(own.data.requests.some(r=>r.id===rid));assert.equal((await call('/requests',{method:'POST',cookie:pro.cookie,body:requestBody()})).status,403);});
test('Cotización, contratación y finalización requieren el rol y el orden correctos',async()=>{
 const weekly=Array.from({length:7},(_,weekday)=>({weekday,start:'08:00',end:'18:00'}));
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly,blocks:[]}})).status,200);
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:client.cookie,body:{weekly,blocks:[]}})).status,403);
 assert.equal((await call('/requests/'+rid+'/status',{method:'PATCH',cookie:client.cookie,body:{status:'completed'}})).status,409);
 const body={amount:125.50,scope:'Reparación de la fuga del lavadero.',conditions:'Incluye mano de obra y materiales.',date:'2099-11-03',time:'09:00',duration:60};
 assert.equal((await call('/requests/'+rid+'/quotes',{method:'POST',cookie:client.cookie,body})).status,403);
 const q=await call('/requests/'+rid+'/quotes',{method:'POST',cookie:pro.cookie,body});assert.equal(q.status,201,JSON.stringify(q.data));
 const url='/requests/'+rid+'/quotes/'+q.data.id+'/respond';
 assert.equal((await call(url,{method:'POST',cookie:other.cookie,body:{accept:true}})).status,404);
 const results=await Promise.all([1,2].map(()=>call(url,{method:'POST',cookie:client.cookie,body:{accept:true}})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const contracted=await call('/requests/'+rid,{cookie:client.cookie});assert.equal(contracted.data.request.status,'contracted');assert.equal(contracted.data.request.quotes[0].amount,125.5);assert.equal(contracted.data.request.quotes[0].scope,body.scope);assert.equal(contracted.data.request.quotes[0].conditions,body.conditions);assert.equal(contracted.data.request.booking_start,'2099-11-03 09:00:00');
 const changed=weekly.map(w=>({...w,start:'10:00'}));
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly:changed,blocks:[]}})).status,409);
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly,blocks:[{day:'2099-11-03',start:'09:30',end:'10:30'}]}})).status,409);
 const agenda=await call('/me/agenda',{cookie:client.cookie});assert.ok(agenda.data.bookings.some(b=>b.id===rid&&b.booking_start==='2099-11-03 09:00:00'));const clientList=await call('/requests',{cookie:client.cookie});assert.equal(clientList.data.requests.find(r=>r.id===rid).booking_start,'2099-11-03 09:00:00');
 assert.equal((await call('/requests/'+rid+'/review',{method:'POST',cookie:client.cookie,body:{rating:5,comment:'Buen trabajo realizado.'}})).status,409);
 assert.equal((await call('/requests/'+rid+'/status',{method:'PATCH',cookie:pro.cookie,body:{status:'completed'}})).status,409);
 // No permite marcar en camino ni llegada cuando la cita es muy posterior (2099-11-03)
 assert.equal((await call('/requests/'+rid+'/status',{method:'PATCH',cookie:pro.cookie,body:{status:'en_route'}})).status,409);
 await pool.execute('UPDATE requests SET booking_start=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), booking_end=DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 1 HOUR) WHERE id=?',[rid]);
 for(const status of ['en_route','arrived','in_progress','awaiting_confirmation'])assert.equal((await call('/requests/'+rid+'/status',{method:'PATCH',cookie:pro.cookie,body:{status}})).status,200);
 assert.equal((await call('/requests/'+rid+'/status',{method:'PATCH',cookie:client.cookie,body:{status:'completed'}})).status,200);
 assert.equal((await call('/requests/'+rid+'/review',{method:'POST',cookie:pro.cookie,body:{rating:5,comment:'Buen trabajo realizado.'}})).status,403);
 const reviewed=await call('/requests/'+rid+'/review',{method:'POST',cookie:client.cookie,body:{rating:4,comment:'Buen trabajo realizado.'}});assert.equal(reviewed.status,201);
 assert.equal((await call('/requests/'+rid+'/review',{method:'POST',cookie:client.cookie,body:{rating:5,comment:'Comentario duplicado.'}})).status,409);
 const profile=await call('/professionals/'+pro.data.user.id);assert.equal(profile.data.professional.rating,4);assert.equal(profile.data.professional.review_count,1);
 const reviews=await call('/professionals/'+pro.data.user.id+'/reviews');assert.equal(reviews.data.reviews[0].comment,'Buen trabajo realizado.');
 const detail=await call('/requests/'+rid,{cookie:client.cookie});assert.deepEqual(detail.data.request.events.map(x=>x.status),['pending','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation','completed']);
});
test('Rechazo requiere motivo y lo registra',async()=>{const r=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()});const url=`/requests/${r.data.id}/status`;assert.equal((await call(url,{method:'PATCH',cookie:pro.cookie,body:{status:'rejected'}})).status,422);assert.equal((await call(url,{method:'PATCH',cookie:pro.cookie,body:{status:'rejected',note:'No tengo disponibilidad para ese horario.'}})).status,200);const d=await call('/requests/'+r.data.id,{cookie:client.cookie});assert.match(d.data.request.events.at(-1).note,/disponibilidad/);});
test('Disponibilidad y pertenencia de categoría se verifican en servidor',async()=>{assert.equal((await call('/requests',{method:'POST',cookie:client.cookie,body:{...requestBody(),category_id:electric}})).status,422);await call('/me/availability',{method:'PATCH',cookie:pro.cookie,body:{available:false}});assert.equal((await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()})).status,409);await call('/me/availability',{method:'PATCH',cookie:pro.cookie,body:{available:true}});});
test('Fecha válida en hora peruana incluso por la noche y archivos privados',async()=>{const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';const r=await call('/requests',{method:'POST',cookie:client.cookie,body:{...requestBody(),preferred_when:'scheduled',preferred_date:'2099-11-03',preferred_time:'22:30',attachments:[{name:'evidencia.png',data:png}]}});assert.equal(r.status,201,JSON.stringify(r.data));const d=await call('/requests/'+r.data.id,{cookie:client.cookie});assert.equal(d.data.request.attachments.length,1);const url=`/requests/${r.data.id}/attachments/${d.data.request.attachments[0].id}`;assert.equal((await fetch(base+url,{headers:{cookie:client.cookie}})).status,200);assert.equal((await call(url,{cookie:other.cookie})).status,404);assert.equal((await call('/requests',{method:'POST',cookie:client.cookie,body:{...requestBody(),preferred_when:'scheduled',preferred_date:'2020-01-01',preferred_time:'12:00'}})).status,422);});
test('Reservas simultáneas, bloqueos y cancelación mantienen la agenda consistente',async()=>{
 const body={amount:90,scope:'Servicio de reparación de prueba.',conditions:'Incluye únicamente mano de obra.',date:'2099-11-04',time:'10:00',duration:60};
 const r1=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()}),r2=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()});
 const q1=await call('/requests/'+r1.data.id+'/quotes',{method:'POST',cookie:pro.cookie,body}),q2=await call('/requests/'+r2.data.id+'/quotes',{method:'POST',cookie:pro.cookie,body});
 assert.equal(q1.status,201);assert.equal(q2.status,201);
 const answers=await Promise.all([[r1,q1],[r2,q2]].map(([r,q])=>call('/requests/'+r.data.id+'/quotes/'+q.data.id+'/respond',{method:'POST',cookie:client.cookie,body:{accept:true}})));
 assert.deepEqual(answers.map(a=>a.status).sort(),[200,409]);
 const winner=answers[0].status===200?r1:r2;
 const slots=await call('/professionals/'+pro.data.user.id+'/slots?date=2099-11-04');assert.ok(!slots.data.slots.includes('10:00'));assert.ok(!slots.data.slots.includes('09:30'));assert.ok(slots.data.slots.includes('11:00'));
 assert.equal((await call('/requests/'+winner.data.id+'/status',{method:'PATCH',cookie:client.cookie,body:{status:'cancelled',note:'Cambio de planes del cliente.'}})).status,200);
 const freed=await call('/professionals/'+pro.data.user.id+'/slots?date=2099-11-04');assert.ok(freed.data.slots.includes('10:00'));
 const schedule=await call('/me/schedule',{cookie:pro.cookie});const weekly=schedule.data.weekly;
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly,blocks:[{day:'2099-11-04',start:'12:00',end:'14:00'}]}})).status,200);
 const blocked=await call('/professionals/'+pro.data.user.id+'/slots?date=2099-11-04');assert.ok(!blocked.data.slots.includes('12:00'));
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly:[{weekday:1,start:'10:00',end:'09:00'}],blocks:[]}})).status,422);
 assert.equal((await call('/me/schedule',{method:'PUT',cookie:pro.cookie,body:{weekly:[{weekday:1,start:'08:00',end:'12:00'},{weekday:1,start:'11:00',end:'18:00'}],blocks:[]}})).status,422);
 assert.equal((await call('/professionals/'+pro.data.user.id+'/slots?date=2099-02-30')).status,422);
});
test('Cotizaciones reemplazadas y rechazadas no pueden contratarse',async()=>{
 const r=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()}),url='/requests/'+r.data.id+'/quotes';
 const body={amount:50,scope:'Reparación y revisión general.',conditions:'No incluye materiales.',date:'2099-11-05',time:'09:00',duration:60};
 assert.equal((await call(url,{method:'POST',cookie:pro.cookie,body:{...body,amount:1.234}})).status,422);
 const q1=await call(url,{method:'POST',cookie:pro.cookie,body}),q2=await call(url,{method:'POST',cookie:pro.cookie,body:{...body,amount:65}});
 assert.equal((await call(url+'/'+q1.data.id+'/respond',{method:'POST',cookie:client.cookie,body:{accept:true}})).status,409);
 assert.equal((await call(url+'/'+q2.data.id+'/respond',{method:'POST',cookie:client.cookie,body:{accept:false}})).status,200);
 assert.equal((await call(url+'/'+q2.data.id+'/respond',{method:'POST',cookie:client.cookie,body:{accept:true}})).status,409);
 assert.equal((await call('/requests/'+r.data.id,{cookie:client.cookie})).data.request.status,'pending');
});
test('Catálogo filtra calificaciones reales, zona y disponibilidad',async()=>{
 const r=await call('/professionals?district=Tamburco&min_rating=4&sort=rating&available=true');assert.equal(r.status,200);assert.ok(r.data.professionals.some(p=>p.id===pro.data.user.id));assert.ok(r.data.professionals.every(p=>p.rating>=4));
 assert.equal(typeof r.data.total,'number');assert.equal(r.data.page,1);assert.equal(r.data.limit,12);
 const pagedPros=await call('/professionals?page=1&limit=2');assert.equal(pagedPros.status,200);assert.equal(pagedPros.data.professionals.length,2);assert.equal(pagedPros.data.hasNext,true);assert.ok(pagedPros.data.total>=6);
 const pagedReqs=await call('/requests?page=1&limit=2&status=pending',{cookie:client.cookie});assert.equal(pagedReqs.status,200);assert.equal(pagedReqs.data.page,1);assert.equal(pagedReqs.data.limit,2);assert.equal(typeof pagedReqs.data.totalAll,'number');assert.ok(pagedReqs.data.counts);
 assert.equal((await call('/professionals?sort=invalid')).status,422);
 assert.equal((await call('/professionals?district=ZonaInexistente')).data.professionals.length,0);
});
test('RF-03 Recuperación de contraseña con OTP de uso único e invalidación de sesiones',async()=>{
 const email=`reset-${suffix}@example.test`;
 const reg=await register('client',email);
 const reqRes=await call('/auth/password-reset/request',{method:'POST',body:{email}});
 assert.equal(reqRes.status,200);
 const otp=resetDelivered.get(email);
 assert.match(otp,/^\d{6}$/);
 const wrong=otp==='000000'?'000001':'000000';
 assert.equal((await call('/auth/password-reset/confirm',{method:'POST',body:{email,code:wrong,password:'NuevaClave2026!'}})).status,422);
 assert.equal((await call('/auth/password-reset/confirm',{method:'POST',body:{email,code:otp,password:'NuevaClave2026!'}})).status,200);
 // Uso único: no puede reutilizarse el mismo código
 assert.equal((await call('/auth/password-reset/confirm',{method:'POST',body:{email,code:otp,password:'OtraClave2026!'}})).status,422);
 // Sesión previa quedó invalidada
 assert.equal((await call('/auth/me',{cookie:reg.cookie})).data.user,null);
 // Nuevo login funciona y contraseña anterior rechazada
 assert.equal((await call('/auth/login',{method:'POST',body:{email,password:'PruebaSegura2026!'}})).status,401);
 assert.equal((await call('/auth/login',{method:'POST',body:{email,password:'NuevaClave2026!'}})).status,200);
});

test('RF-05, RF-13 y RF-15 Notificaciones, chat del servicio y reseña sin comentario obligatorio',async()=>{
 const r=await call('/requests',{method:'POST',cookie:client.cookie,body:requestBody()});
 assert.equal(r.status,201);
 const reqId=r.data.id;
 // Profesional recibe notificación de nueva solicitud
 const proNotifs=await call('/notifications',{cookie:pro.cookie});
 assert.equal(proNotifs.status,200);
 assert.ok(proNotifs.data.unreadCount>=1);
 assert.ok(proNotifs.data.notifications.some(n=>n.request_id===reqId&&n.kind==='request'));

 // Chat privado entre cliente y profesional; tercero recibe 404
 assert.equal((await call(`/requests/${reqId}/messages`,{cookie:other.cookie})).status,404);
 assert.equal((await call(`/requests/${reqId}/messages`,{method:'POST',cookie:other.cookie,body:{body:'Intruso'}})).status,404);
 const sent=await call(`/requests/${reqId}/messages`,{method:'POST',cookie:client.cookie,body:{body:'¿Puede venir hoy a las 4 pm?'}});
 assert.equal(sent.status,201);
 assert.equal(sent.data.message.body,'¿Puede venir hoy a las 4 pm?');
 const thread=await call(`/requests/${reqId}/messages`,{cookie:pro.cookie});
 assert.equal(thread.status,200);
 assert.ok(thread.data.messages.some(m=>m.id===sent.data.message.id&&m.read_at!==null));
 const convs=await call('/messages/conversations',{cookie:client.cookie});
 assert.equal(convs.status,200);
 assert.ok(convs.data.conversations.some(c=>c.request_id===reqId&&c.last_message==='¿Puede venir hoy a las 4 pm?'));

 // Marcar notificación como leída y marcar todas como leídas
 const target=proNotifs.data.notifications[0];
 assert.equal((await call(`/notifications/${target.id}/read`,{method:'PATCH',cookie:pro.cookie})).status,200);
 assert.equal((await call('/notifications/read-all',{method:'PATCH',cookie:pro.cookie})).data.unreadCount,0);

 // Reseña opcional sin comentario en solicitud completada (RF-15)
 const q=await call(`/requests/${reqId}/quotes`,{method:'POST',cookie:pro.cookie,body:{amount:85,scope:'Revisión completa.',conditions:'Incluye visita.',date:'2099-11-08',time:'11:00',duration:60}});
 assert.equal(q.status,201);
 assert.equal((await call(`/requests/${reqId}/quotes/${q.data.id}/respond`,{method:'POST',cookie:client.cookie,body:{accept:true}})).status,200);
 await pool.execute('UPDATE requests SET booking_start=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), booking_end=DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 1 HOUR) WHERE id=?',[reqId]);
 for(const st of ['en_route','arrived','in_progress','awaiting_confirmation'])assert.equal((await call(`/requests/${reqId}/status`,{method:'PATCH',cookie:pro.cookie,body:{status:st}})).status,200);
 assert.equal((await call(`/requests/${reqId}/status`,{method:'PATCH',cookie:client.cookie,body:{status:'completed'}})).status,200);
 const emptyReview=await call(`/requests/${reqId}/review`,{method:'POST',cookie:client.cookie,body:{rating:5}});
 assert.equal(emptyReview.status,201);
});

test('HU-16 Niveles de reconocimiento y RF-16 actualización de especialidades profesionales',async()=>{
 const proId=pro.data.user.id;
 // Sin credencial aprobada -> null
 assert.equal((await call('/professionals/'+proId)).data.professional.recognition_level,null);
 // Insertar credencial aprobada -> verified (o featured/expert según reviews)
 await pool.execute('INSERT INTO professional_credentials(professional_id,kind,mime_type,file_data,status,note) VALUES(?,?,?,?,?,?)',[proId,'identity','image/png',Buffer.from([137,80,78,71]),'approved','Verificado en pruebas.']);
 const afterCred=await call('/professionals/'+proId);
 assert.ok(['verified','featured','expert'].includes(afterCred.data.professional.recognition_level));
 assert.equal(afterCred.data.professional.approved_credentials,1);

 // Actualizar especialidades del profesional (RF-16)
 const updated=await call('/me',{method:'PUT',cookie:pro.cookie,body:{name:'Profesional de prueba',phone:pro.data.user.phone,district:'Tamburco, Abancay',bio:'Reparación de fugas y electricidad.',experience_years:5,category_ids:[gas,electric]}});
 assert.equal(updated.status,200);
 const reloaded=await call('/professionals/'+proId);
 assert.equal(reloaded.data.professional.categories.length,2);
 // Restaurar categoría original para las pruebas siguientes
 await call('/me',{method:'PUT',cookie:pro.cookie,body:{name:'Profesional de prueba',phone:pro.data.user.phone,district:'Tamburco, Abancay',bio:'Reparación de fugas para pruebas de integración.',experience_years:4,category_ids:[gas]}});
});

test('Celular único en registro/perfil y listado enriquecido de /api/admin/users',async()=>{
 const dupRegister=await call('/auth/register',{method:'POST',body:{...registration('client',`dup-phone-${suffix}@example.test`,undefined,client.data.user.phone)}});
 assert.equal(dupRegister.status,409);
 assert.equal(dupRegister.data.fields.phone,'Este número de celular ya está registrado en otra cuenta.');

 const dupProfile=await call('/me',{method:'PUT',cookie:other.cookie,body:{name:'Otro usuario',phone:client.data.user.phone,district:'Abancay'}});
 assert.equal(dupProfile.status,409);
 assert.equal(dupProfile.data.fields.phone,'Este número de celular ya está registrado en otra cuenta.');

 // Un registro abandonado sin verificar no bloquea el celular para otro correo
 const abandonedPhone='987608801';
 const firstTry=await call('/auth/register',{method:'POST',body:registration('client',`abandon-1-${suffix}@example.test`,undefined,abandonedPhone)});
 assert.equal(firstTry.status,201);
 const secondTry=await call('/auth/register',{method:'POST',body:registration('client',`abandon-2-${suffix}@example.test`,undefined,abandonedPhone)});
 assert.equal(secondTry.status,201);
 const [[reclaimed]]=await pool.execute('SELECT id,email FROM users WHERE phone=?',[abandonedPhone]);
 assert.equal(reclaimed.email,`abandon-2-${suffix}@example.test`);
 created.push(reclaimed.id);

 // Panel admin muestra email, phone y email_verified y filtra por verified/unverified
 const {default:bcrypt}=await import('bcryptjs');
 const adminEmail=`admin-test-${suffix}@example.test`;
 const adminHash=await bcrypt.hash('AdminPrueba2026!',12);
 const [insAdmin]=await pool.execute('INSERT INTO users(name,email,phone,password_hash,role,district,email_verified) VALUES(?,?,?,?,?,?,1)',['Admin Prueba',adminEmail,'987608802',adminHash,'admin','Abancay']);
 created.push(insAdmin.insertId);
 const adminLogin=await call('/auth/login',{method:'POST',body:{email:adminEmail,password:'AdminPrueba2026!',access:'admin'}});
 assert.equal(adminLogin.status,200);

 const byPhone=await call(`/admin/users?q=${abandonedPhone}`,{cookie:adminLogin.cookie});
 assert.equal(byPhone.status,200);
 assert.equal(byPhone.data.rows.length,1);
 assert.equal(byPhone.data.rows[0].email,`abandon-2-${suffix}@example.test`);
 assert.equal(byPhone.data.rows[0].phone,abandonedPhone);
 assert.equal(Number(byPhone.data.rows[0].email_verified),0);

 const verifiedOnly=await call(`/admin/users?filter=verified&q=${encodeURIComponent(client.data.user.email)}`,{cookie:adminLogin.cookie});
 assert.equal(verifiedOnly.status,200);
 assert.equal(verifiedOnly.data.rows.length,1);
 assert.equal(Number(verifiedOnly.data.rows[0].email_verified),1);

 const unverifiedOnly=await call(`/admin/users?filter=unverified&q=${abandonedPhone}`,{cookie:adminLogin.cookie});
 assert.equal(unverifiedOnly.status,200);
 assert.equal(unverifiedOnly.data.rows.length,1);
 assert.equal(Number(unverifiedOnly.data.rows[0].email_verified),0);

 // Detalle administrativo por código HP-xxxx e ID numérico, incluyendo cliente, profesional y cronología
 const reqCode=`HP-${String(rid).padStart(4,'0')}`;
 const adminDetail=await call(`/admin/requests/${reqCode}`,{cookie:adminLogin.cookie});
 assert.equal(adminDetail.status,200);
 assert.equal(adminDetail.data.request.id,rid);
 assert.ok(adminDetail.data.request.client_name);
 assert.ok(adminDetail.data.request.professional_name);
 assert.ok(Array.isArray(adminDetail.data.quotes));
 assert.ok(adminDetail.data.events.length>=1);
 assert.equal((await call('/admin/requests/invalido',{cookie:adminLogin.cookie})).status,400);
 assert.equal((await call('/admin/requests/HP-99999999',{cookie:adminLogin.cookie})).status,404);
 assert.equal((await call(`/admin/requests/${reqCode}`,{cookie:client.cookie})).status,403);

 await call('/auth/logout',{method:'POST',cookie:adminLogin.cookie});
});

test('Admin Lote 3: contador de documentos, búsqueda/ordenación y gestión de disponibilidad',async()=>{
 const adminLogin=await call('/auth/login',{method:'POST',body:{email:`admin-test-${suffix}@example.test`,password:'AdminPrueba2026!',access:'admin'}});
 assert.equal(adminLogin.status,200);

 const overview=await call('/admin/overview?period=all',{cookie:adminLogin.cookie});
 assert.equal(overview.status,200);
 assert.equal(typeof overview.data.pendingCredentials,'number');

 const creds=await call('/admin/credentials?filter=pending',{cookie:adminLogin.cookie});
 assert.equal(creds.status,200);
 assert.equal(typeof creds.data.pendingCount,'number');
 assert.equal(typeof creds.data.total,'number');

 const oldest=await call('/admin/requests?sort=oldest',{cookie:adminLogin.cookie});
 const newest=await call('/admin/requests?sort=newest',{cookie:adminLogin.cookie});
 assert.equal(oldest.status,200);
 assert.equal(newest.status,200);
 if(oldest.data.rows.length>1){
  assert.ok(oldest.data.rows[0].created_at<=oldest.data.rows[oldest.data.rows.length-1].created_at);
 }

 const detail=await call(`/admin/requests/${rid}`,{cookie:adminLogin.cookie});
 assert.equal(detail.status,200);
 if(detail.data.quotes.length){
  const qid=detail.data.quotes[0].id;
  const byQuoteId=await call(`/admin/quotes?q=${qid}`,{cookie:adminLogin.cookie});
  assert.equal(byQuoteId.status,200);
  assert.ok(byQuoteId.data.rows.some(row=>row.id===qid));
 }

 const createdIncident=await call(`/requests/${rid}/incidents`,{method:'POST',cookie:client.cookie,body:{kind:'other',description:'Consulta de prueba para el listado administrativo de incidencias.'}});
 assert.ok([201,409].includes(createdIncident.status));
 const reqCode=`HP-${String(rid).padStart(4,'0')}`;
 const incidents=await call(`/admin/incidents?q=${reqCode}`,{cookie:adminLogin.cookie});
 assert.equal(incidents.status,200);
 assert.ok(incidents.data.incidents.length>=1);
 assert.ok(incidents.data.incidents[0].reporter_name);
 assert.ok(incidents.data.incidents[0].client_name);
 assert.ok(incidents.data.incidents[0].professional_name);
 assert.equal(typeof incidents.data.total,'number');

 const toggleOff=await call(`/admin/users/${pro.data.user.id}/availability`,{method:'PATCH',cookie:adminLogin.cookie,body:{available:false}});
 assert.equal(toggleOff.status,200);
 assert.equal(toggleOff.data.available,false);
 const toggleOn=await call(`/admin/users/${pro.data.user.id}/availability`,{method:'PATCH',cookie:adminLogin.cookie,body:{available:true}});
 assert.equal(toggleOn.status,200);
 assert.equal(toggleOn.data.available,true);

 const proSearch=await call(`/requests?q=${reqCode}`,{cookie:pro.cookie});
 assert.equal(proSearch.status,200);
 assert.ok(proSearch.data.requests.some(item=>item.id===rid));

 await call('/auth/logout',{method:'POST',cookie:adminLogin.cookie});
});

test('Origen externo rechazado, datos modificados persisten y logout invalida sesión',async()=>{assert.equal((await call('/me/availability',{method:'PATCH',cookie:pro.cookie,origin:'https://sitio-externo.example',body:{available:true}})).status,403);assert.equal((await call('/me',{method:'PUT',cookie:client.cookie,body:{name:'Cliente actualizado',phone:client.data.user.phone,district:'Abancay'}})).status,200);assert.equal((await call('/auth/me',{cookie:client.cookie})).data.user.name,'Cliente actualizado');assert.equal((await call('/auth/logout',{method:'POST',cookie:client.cookie})).status,204);assert.equal((await call('/auth/me',{cookie:client.cookie})).data.user,null);});
