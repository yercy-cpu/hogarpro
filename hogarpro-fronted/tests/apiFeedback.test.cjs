const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');
function setup(response) {
  const signals = [];
  const notifications = [];
  const source = stripTypeScriptTypes(readFileSync('src/lib/api.ts','utf8').replace(/^import .*;\r?\n/gm,'')).replace(/export /g,'');
  const scope = { fetch: async()=>response, AbortController, setTimeout, clearTimeout,
    window:{dispatchEvent(event){notifications.push(event.detail)}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},
    emitFeedback(state){signals.push(state)}, getFeedbackPreferences(){return {sound:true,haptic:true}} };
  vm.createContext(scope);vm.runInContext(source,scope);
  return {signals,notifications,run(code){return vm.runInContext(code,scope)}};
}
const ok = { status:200,ok:true,json:async()=>({user:{id:1}}) };
test('mutations emit visual progress and a named status alongside their existing sounds',async()=>{
 const s=setup(ok);await s.run('api("/requests/1/status",{method:"PATCH",body:{status:"accepted"}})');
 assert.deepEqual(s.signals,['progress','success']);assert.deepEqual(s.notifications.map(n=>[n.state,n.status]),[['progress','accepted'],['success','accepted']]);
 const inline=setup(ok);await inline.run('api("/me",{method:"PUT",visualFeedback:false,body:{}})');assert.deepEqual(inline.signals,['progress','success']);assert.equal(inline.notifications.length,0);
});
test('revalidation does not replace a status notification and errors clear pending visual feedback',async()=>{
 const get=setup(ok);await get.run('api("/requests/1",{feedback:true})');assert.equal(get.notifications.length,0);
 const failure=setup({status:503,ok:false,json:async()=>({error:'Unavailable'})});await assert.rejects(()=>failure.run('api("/requests/1/status",{method:"PATCH"})'));assert.deepEqual(failure.notifications.map(n=>n.state),['progress','error']);
});
test('login plays success after response and leaves time before redirect',async()=>{
  const s=setup(ok);const start=Date.now();
  await s.run('api("/auth/login",{method:"POST",body:{}})');
  assert.deepEqual(s.signals,['progress','success']);assert.ok(Date.now()-start>=450);
});
test('mutations share success feedback; cancellation is distinct',async()=>{
  for(const path of ['/me','/me/availability','/requests/1/status']) {
    const s=setup(ok);await s.run(`api('${path}',{method:'PATCH',body:{}})`);
    assert.deepEqual(s.signals,['progress','success']);
  }
  const s=setup(ok);await s.run('api("/requests/1/status",{method:"PATCH",body:{status:"cancelled"}})');
  assert.deepEqual(s.signals,['progress','cancelled']);
});
test('server failures play error; background GET and wizard opt-out avoid duplicate feedback',async()=>{
  const s=setup({status:401,ok:false,json:async()=>({error:'Credenciales incorrectas'})});
  await assert.rejects(s.run('api("/auth/login",{method:"POST",body:{}})'));
  assert.deepEqual(s.signals,['progress','error']);
  const silent=setup(ok);await silent.run('api("/auth/me")');await silent.run('api("/requests",{method:"POST",feedback:false,body:{}})');
  assert.deepEqual(silent.signals,[]);
});
test('logout with empty HTTP 204 response still emits success',async()=>{
  const s=setup({status:204,ok:true});await s.run('api("/auth/logout",{method:"POST"})');
  assert.deepEqual(s.signals,['progress','success']);
});
