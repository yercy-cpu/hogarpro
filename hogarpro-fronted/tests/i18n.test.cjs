const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const vm=require('node:vm');
const es=JSON.parse(readFileSync('src/i18n/es.json','utf8'));
const en=JSON.parse(readFileSync('src/i18n/en.json','utf8'));
const qu=JSON.parse(readFileSync('src/i18n/qu.json','utf8'));
const context=vm.createContext({es,en,qu,Intl,Date});
for(const file of ['messages','format']) vm.runInContext(stripTypeScriptTypes(readFileSync(`src/i18n/${file}.ts`,'utf8').replace(/^import .*;\r?\n/gm,'')).replace(/export /g,''),context);
function flatten(node,prefix=''){return Object.entries(node).flatMap(([key,value])=>typeof value==='string'?[[prefix+key,value]]:flatten(value,prefix+key+'.'));}
test('both dictionaries cover identical keys and interpolation tokens',()=>{
 const a=flatten(es),b=new Map(flatten(en));assert.deepEqual(a.map(([k])=>k).sort(),[...b.keys()].sort());
 for(const [key,value] of a){assert.ok(b.get(key).trim());assert.deepEqual((value.match(/\{\w+\}/g)||[]).sort(),(b.get(key).match(/\{\w+\}/g)||[]).sort(),key);}
});
test('translations interpolate user names safely and expand text for stress',()=>{
 assert.equal(vm.runInContext("translate('en','home.greeting',{name:'Lucía'})",context),'HELLO, Lucía');
 for(const [key,value] of flatten(en).filter(([key])=>!key.startsWith('ui.'))) {const expanded=vm.runInContext(`translate('en',${JSON.stringify(key)},{},true)`,context);assert.ok(expanded.length>=value.length*1.35);}
 assert.equal(vm.runInContext("translate('en','missing.key')",context),'missing.key');
});
test('regional date uses Peru timezone and never shifts a calendar-only date',()=>{
 assert.equal(vm.runInContext("formatDate('2026-11-17T02:30:00Z')",context),'16/11/2026');
 assert.equal(vm.runInContext("formatDate('2026-01-02')",context),'02/01/2026');
});
test('English service searches use the existing Spanish catalog and preserve names',()=>{
 assert.equal(vm.runInContext("serviceSearchQuery('Plumbing')",context),'Gasfitería');
 assert.equal(vm.runInContext("serviceSearchQuery('cleaning')",context),'Limpieza');
 assert.equal(vm.runInContext("serviceSearchQuery('Carlos Quispe')",context),'Carlos Quispe');
 assert.equal(vm.runInContext("formatAppointment('2026-11-17','15:05','en')",context),'17/11/2026 · 03:05 PM');
});
test('same instant uses 24h Spanish, 12h English and keeps PEN currency',()=>{
 assert.equal(vm.runInContext("formatTime(new Date('2026-11-16T20:05:00Z'),'es')",context),'15:05');
 assert.match(vm.runInContext("formatTime(new Date('2026-11-16T20:05:00Z'),'en')",context),/03:05.*PM/);
 assert.match(vm.runInContext("formatMoney(1250.5,'es')",context),/S\/.*1,250\.50/);
 assert.match(vm.runInContext("formatMoney(1250.5,'en')",context),/PEN.*1,250\.50/);
});
test('Quechua labels, validation, status and searches use the Quechua dictionary',()=>{
 assert.equal(vm.runInContext("tx('Guardar cambios',{},'qu')",context),'Hukmanyachiykunata waqaychay');
 assert.equal(vm.runInContext("tx('Pendiente de respuesta',{},'qu')",context),'Kutichiyta suyaq');
 assert.equal(vm.runInContext("validationText('Too small: expected string to have >=3 characters','qu')",context),'Qillqaqa ancha pisillam.');
 assert.equal(vm.runInContext("serviceSearchQuery('Yaku allichay')",context),'Gasfitería');
 assert.equal(vm.runInContext("serviceSearchQuery('kanchay')",context),'Electricidad');
 assert.match(vm.runInContext("formatMoney(1250.5,'qu')",context),/S\/.*1,250\.50/);
});
test('status history system notes and accessibility labels are translated in English and Quechua',()=>{
 const historyNotes=[
  'Profesional en camino al domicilio.',
  'Profesional llegó al domicilio.',
  'Trabajo iniciado.',
  'Trabajo finalizado; esperando confirmación del cliente.',
  'El cliente confirmó la finalización del servicio.',
 ];
 for(const note of historyNotes){
  const enText=vm.runInContext(`tx(${JSON.stringify(note)},{},'en')`,context);
  const quText=vm.runInContext(`tx(${JSON.stringify(note)},{},'qu')`,context);
  assert.notEqual(enText,note,`Missing EN translation for: ${note}`);
  assert.notEqual(quText,note,`Missing QU translation for: ${note}`);
 }
 assert.notEqual(qu.accessibility.contrast,'Contraste');
 assert.notEqual(qu.categories['soporte-tecnico'].name,'Técnico yanapay');
});
