import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import {initialize} from '../scripts/init-db.js';
import {makePool} from '../src/db.js';
import {createApp} from '../src/app.js';

const database=process.env.HOGARPRO_TEST_DATABASE||'hogarpro_test_password';
const email='recovery-'+randomBytes(5).toString('hex')+'@example.test';
const oldPassword='AccesoAnterior-123';
const newPassword='AccesoDistinto-456';
const deliveries=[];
let userId,pool,server,origin;
async function call(path,body,cookie){
 const response=await fetch(origin+'/api/auth'+path,{
  method:body?'POST':'GET',
  headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},
  ...(body?{body:JSON.stringify(body)}:{}),
 });
 return {status:response.status,data:await response.json(),cookie:response.headers.getSetCookie().map(value=>value.split(';')[0])
  .find(value=>value.startsWith('hogarpro_session=')&&value.length>18)};
}
async function received(count){
 for(let i=0;i<50&&deliveries.length<count;i++)await delay(20);
 assert.equal(deliveries.length,count);
 const delivery=deliveries[count-1];
 assert.equal(delivery.recipient,email);
 assert.match(delivery.code,/^\d{8}$/);
 return delivery.code;
}
before(async()=>{
 assert.match(database,/^hogarpro_test(?:_[a-zA-Z0-9]+)?$/);
 await initialize(database,{seedDemo:false});
 pool=makePool(database);
 const [row]=await pool.execute(
  'INSERT INTO users(name,email,phone,password_hash,role,district,email_verified) VALUES(?,?,?,?,?,?,1)',
  ['Persona de control',email,'987654300',await bcrypt.hash(oldPassword,12),'client','Abancay']
 );
 userId=row.insertId;
 server=createApp(pool,{
  verification:{secret:randomBytes(32).toString('hex'),send:async()=>{}},
  passwordRecovery:{secret:randomBytes(32).toString('hex'),send:async(recipient,code)=>{deliveries.push({recipient,code});}},
 }).listen(0,'127.0.0.1');
 await once(server,'listening');
 origin='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
 if(server){server.close();await once(server,'close');}
 if(userId)await pool.execute('DELETE FROM users WHERE id=?',[userId]);
 if(pool)await pool.end();
});
test('Recuperación reserva el código para una cuenta, caduca, se consume una vez e invalida las sesiones',async()=>{
 const original=await call('/login',{email,password:oldPassword});
 assert.equal(original.status,200);
 const unknown=await call('/password/request',{email:'inexistente@example.test'});
 const known=await call('/password/request',{email:email.toUpperCase()});
 assert.equal(known.status,202);
 assert.deepEqual(known,unknown);
 const first=await received(1);
 const [[stored]]=await pool.execute('SELECT code_mac FROM password_resets WHERE user_id=?',[userId]);
 assert.match(stored.code_mac,/^[a-f0-9]{64}$/);
 assert.notEqual(stored.code_mac,first);
 await call('/password/request',{email});
 await delay(150);
 assert.equal(deliveries.length,1);
 await pool.execute('UPDATE password_resets SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND),sent_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 61 SECOND) WHERE user_id=?',[userId]);
 const expired=await call('/password/reset',{email,code:first,password:newPassword});
 assert.equal(expired.status,422);
 assert.match(expired.data.fields.code,/venció/);
 await call('/password/request',{email});
 const second=await received(2);
 assert.notEqual(second,first);
 assert.equal((await call('/password/reset',{email,code:first,password:newPassword})).status,422);
 const attempts=await Promise.all([call('/password/reset',{email,code:second,password:newPassword}),
  call('/password/reset',{email,code:second,password:newPassword})]);
 assert.deepEqual(attempts.map(result=>result.status).sort(),[200,422]);
 assert.equal((await call('/me',null,original.cookie)).data.user,null);
 assert.equal((await call('/login',{email,password:oldPassword})).status,401);
 assert.equal((await call('/login',{email,password:newPassword})).status,200);
});


