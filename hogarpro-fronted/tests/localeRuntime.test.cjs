const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{stripTypeScriptTypes}=require('node:module'),vm=require('node:vm');
const harness=require('./i18nHarness.cjs');
function setup(){
 const events={},documentEvents={};let observer;
 const label={dataset:{i18n:'Confirmar solicitud'},textContent:'Confirmar solicitud'};
 const field={value:'Mi texto original',validity:{customError:false,valueMissing:true},validationMessage:'',attributes:{'data-i18n-placeholder':'Ej. limpieza o Carlos',placeholder:'Ej. limpieza o Carlos'},setCustomValidity(value){this.validationMessage=value;this.validity.customError=Boolean(value)},getAttribute(key){return this.attributes[key]},setAttribute(key,value){this.attributes[key]=value}};
 const nodes=[label];
 const document={title:'HogarPro · Servicios para tu hogar',documentElement:{lang:'es'},body:{},addEventListener(type,fn){documentEvents[type]=fn},querySelectorAll(selector){return selector==='[data-i18n]'?nodes:selector==='[data-i18n-placeholder]'?[field]:selector==='input,select,textarea'?[field]:[];}};
 const context=vm.createContext({...harness.dictionaries(),document,localStorage:{getItem(){return 'qu'}},window:{addEventListener(type,fn){events[type]=fn}},MutationObserver:class{constructor(fn){observer=fn}observe(){}}});
 vm.runInContext(harness.source()+'\n'+stripTypeScriptTypes(readFileSync('src/i18n/runtime.ts','utf8').replace(/^import .*;\r?\n/gm,'' )).replace(/export /g,''),context);
 return {document,label,field,nodes,change(language){events['hogarpro:language']({detail:language})},insert(){observer()},invalid(){documentEvents.invalid({target:field})},input(){documentEvents.input({target:field})}};
}
test('changing language updates Astro text, hints and page title without touching typed values',()=>{
 const s=setup();assert.equal(s.document.documentElement.lang,'qu-PE');assert.equal(s.label.textContent,'Mañakuyta chiqaqchay');assert.match(s.field.attributes.placeholder,/pichay/);assert.match(s.document.title,/Wasiykipaq/);
 s.change('en');assert.equal(s.label.textContent,'Confirm request');assert.match(s.field.attributes.placeholder,/cleaning/);assert.equal(s.field.value,'Mi texto original');
 s.change('es');assert.equal(s.label.textContent,'Confirmar solicitud');assert.equal(s.field.value,'Mi texto original');
});
test('native validation and late Astro slots follow the language without clearing drafts',()=>{
 const s=setup();s.invalid();assert.equal(s.field.validationMessage,'Kay qillqanata huntachiy.');
 s.change('en');assert.equal(s.field.validationMessage,'Please fill in this field.');
 s.nodes.push({dataset:{i18n:'Usar teclado'},textContent:'Usar teclado'});s.insert();assert.equal(s.nodes.at(-1).textContent,'Use keyboard');
 s.input();assert.equal(s.field.validationMessage,'');assert.equal(s.field.value,'Mi texto original');
});
