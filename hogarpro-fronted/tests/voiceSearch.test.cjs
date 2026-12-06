const i18nHarness = require('./i18nHarness.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');
function setup(language = "es", { online = true } = {}) {
  class Element {
    value = ''; dataset = {}; listeners = {}; open = false;
    addEventListener(type, fn) { this.listeners[type] = fn; }
    dispatchEvent(event) { this.listeners[event.type]?.(event); }
    focus() { this.focused = true; }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const selectors = ['input','[data-dictate]','[data-keyboard]','[role=status]','dialog','[data-choose-typed]','[data-choose-voice]'];
  const elements = Object.fromEntries(selectors.map(s => [s, new Element()]));
  const form = new Element(), root = new Element();
  root.querySelector = s => elements[s]; root.closest = () => form;
  let engine;
  const localeEvents = {};
  const context = { ...i18nHarness.dictionaries(), root, navigator: { onLine: online }, location: { search: '?q=Carlos' }, URLSearchParams, Event, setTimeout: () => 1, clearTimeout() {}, emitFeedback() {}, prepareFeedback() {}, window: { isSecureContext: true, addEventListener(type,fn) { localeEvents[type]=fn; }, SpeechRecognition: class { constructor() { engine = this; } start() {} abort() { this.onend?.(); } } } };
  vm.createContext(context);
  const source = i18nHarness.source()+"\n"+stripTypeScriptTypes(readFileSync('src/lib/voiceSearch.ts','utf8').replace(/^import .*;\r?\n/gm,'')).replace(/export /g,'');
  vm.runInContext(source + `\nsetLanguage('${language}');setupVoiceSearch(root);`, context);
  return { elements, form, changeLanguage(language) { vm.runInContext(`setLanguage("${language}")`,context);localeEvents["hogarpro:language"](); }, get engine() { return engine; }, click(selector) { elements[selector].dispatchEvent({type:'click'}); }, result(text, confidence = .9) { engine.onresult({ results: [[{transcript:text,confidence}]], resultIndex:0 }); } };
}
test('microphone denied preserves query and focuses keyboard; stale result ignored', () => {
  const s=setup();s.click('[data-dictate]');s.engine.onerror({error:'not-allowed'});
  assert.equal(s.elements.input.value,'Carlos');assert.equal(s.elements.input.focused,true);
  assert.match(s.elements['[role=status]'].textContent,/No se permitió/);
  s.result('Limpieza');assert.equal(s.elements.input.value,'Carlos');
});
test('voice accepts a query; low confidence preserves prior query', () => {
  const s=setup();s.click('[data-dictate]');s.result('Limpieza');assert.equal(s.elements.input.value,'Limpieza');
  s.click('[data-dictate]');s.result('Electricidad',.2);assert.equal(s.elements.input.value,'Limpieza');
});
test('concurrent keyboard and voice require explicit one-step choice', () => {
  const s=setup();s.click('[data-dictate]');s.elements.input.value='Carlos';s.elements.input.dispatchEvent({type:'input'});s.result('Limpieza');
  assert.equal(s.elements.dialog.open,true);assert.equal(s.elements.input.value,'Carlos');
  s.click('[data-choose-voice]');assert.equal(s.elements.input.value,'Limpieza');assert.equal(s.elements.dialog.open,false);
});
test('manual fallback and submit while listening preserve typed data', () => {
  const s=setup();s.click('[data-dictate]');s.click('[data-keyboard]');assert.equal(s.elements.input.value,'Carlos');
  s.click('[data-dictate]');let prevented=false;s.form.dispatchEvent({type:'submit',preventDefault(){prevented=true},stopImmediatePropagation(){}});
  assert.equal(prevented,true);assert.equal(s.elements.input.value,'Carlos');
});
test('Quechua keeps keyboard input and never starts unsupported voice recognition',()=>{
 const s=setup('qu');assert.equal(s.elements['[data-dictate]'].disabled,true);
 assert.match(s.elements['[role=status]'].textContent,/Runasimipi/);
 s.click('[data-dictate]');assert.equal(s.engine,undefined);assert.equal(s.elements.input.value,'Carlos');
 s.changeLanguage('en');assert.equal(s.elements['[data-dictate]'].disabled,false);
 s.click('[data-dictate]');assert.equal(s.engine.lang,'en-US');
 s.changeLanguage('qu');s.result('unwanted late text');assert.equal(s.elements.input.value,'Carlos');
});
test('network speech error distinguishes browser speech availability from real offline state', () => {
  const onlineSession = setup('es', { online: true });
  onlineSession.click('[data-dictate]');
  onlineSession.engine.onerror({ error: 'network' });
  assert.doesNotMatch(onlineSession.elements['[role=status]'].textContent, /El servicio de voz no tiene conexión/);
  assert.match(onlineSession.elements['[role=status]'].textContent, /navegador no puede activar|permisos/i);

  const offlineSession = setup('es', { online: false });
  offlineSession.click('[data-dictate]');
  offlineSession.engine.onerror({ error: 'network' });
  assert.match(offlineSession.elements['[role=status]'].textContent, /No tienes conexión a internet/);
});
