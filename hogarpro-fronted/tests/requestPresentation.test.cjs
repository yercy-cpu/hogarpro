const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
function source(file){return stripTypeScriptTypes(fs.readFileSync(file,'utf8').replace(/^import .*;\r?\n/gm,'')).replace(/export /g,'');}
const scope=vm.createContext({Intl,Date,getLanguage:()=> 'es',tx:x=>x});
vm.runInContext(source('src/i18n/format.ts'),scope);
vm.runInContext(source('src/lib/api.ts'),scope);
vm.runInContext(source('src/lib/requestPresentation.ts'),scope);
test('confirmed appointment overrides an original immediate or proposed date in all languages',()=>{
 scope.r={preferred_when:'soon',preferred_date:null,preferred_time:null,booking_start:'2099-11-03 09:00:00',booking_end:'2099-11-03 10:00:00'};
 const es=vm.runInContext("appointment(r,'es')",scope);assert.match(es,/03\/11\/2099/);assert.match(es,/09:00/);assert.match(es,/10:00/);assert.ok(!es.includes('Lo antes posible'));
 scope.r.preferred_when='scheduled';scope.r.preferred_date='2099-10-01';scope.r.preferred_time='17:00';
 const en=vm.runInContext("appointment(r,'en')",scope);assert.match(en,/03\/11\/2099/);assert.match(en,/09:00.*AM/);assert.ok(!en.includes('17:00'));
 assert.match(vm.runInContext("appointment(r,'qu')",scope),/09:00/);
});
test('uncontracted requests keep their proposed schedule',()=>{
 scope.r={preferred_when:'soon',booking_start:null};assert.equal(vm.runInContext('appointment(r)',scope),'Lo antes posible');
 scope.r={preferred_when:'scheduled',preferred_date:'2099-10-01',preferred_time:'17:00',booking_start:null};
 assert.match(vm.runInContext('appointment(r)',scope),/01\/10\/2099.*17:00/);
});
test('home selects a real actionable request and never completed or cancelled work',()=>{
 scope.requests=[{id:1,status:'completed',created_at:'2099-01-01'},{id:2,status:'pending',created_at:'2099-01-02'},{id:3,status:'quoted',created_at:'2099-01-01'}];
 assert.equal(vm.runInContext('activeRequest(requests).id',scope),3);
 assert.equal(vm.runInContext("activeRequest(requests.filter(r=>r.status==='completed'))",scope),undefined);
 assert.match(vm.runInContext("nextStep('quoted','client')",scope),/precio/);assert.match(vm.runInContext("nextStep('quoted','professional')",scope),/cliente/);
});
