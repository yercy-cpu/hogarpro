const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');
function setup() {
  const notes = [], vibrations = [];
  const context = {
    navigator: { vibrate(pattern) { vibrations.push(pattern); } },
    AudioContext: class {
      state = 'running'; currentTime = 0;
      resume() { return Promise.resolve(); }
      createOscillator() { const note={}; notes.push(note); return { frequency: { set value(v) { note.frequency=v; } }, connect(){}, disconnect(){}, start(t){note.start=t}, stop(t){if(t!==undefined)note.stop=t} }; }
      createGain() { return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}; }
    }
  };
  const source = ['src/lib/multimodal.ts','src/lib/discrimination.ts'].map(p=>stripTypeScriptTypes(readFileSync(p,'utf8').replace(/^import .*;\r?\n/gm,'' )).replace(/export /g,'')).join('\n');
  vm.createContext(context);vm.runInContext(source, context);
  return { context, notes, vibrations, run(code) { return vm.runInContext(code,context); } };
}
test('four unique sound and vibration signatures, all shorter than two seconds',()=>{
  const s=setup();
  for(const state of ['success','error','cancelled','progress']) {
    s.notes.length=0;s.run(`emitFeedback('${state}')`);
    assert.ok(s.notes.length>=2);
    assert.ok(Math.max(...s.notes.map(n=>n.stop))<2);
  }
  assert.equal(s.run('new Set(states.map(s=>JSON.stringify(signatures[s].notes))).size'),4);
  assert.equal(s.run('new Set(states.map(s=>JSON.stringify(signatures[s].vibration))).size'),4);
});
test('silence disables audio and haptics including subsequent emissions',()=>{
  const s=setup();s.run('emitFeedback("success")');const count=s.notes.length;
  s.run('setFeedbackPreferences({sound:false,haptic:false});emitFeedback("error")');
  assert.equal(s.notes.length,count);
  assert.equal(s.vibrations.at(-1),0);
});
test('balanced random schedule and confusion matrix distinguish incomplete from achieved target',()=>{
  const s=setup();assert.equal(s.run('trialOrder().length'),12);
  for(const state of ['success','error','cancelled','progress'])assert.equal(s.run(`trialOrder().filter(s=>s==='${state}').length`),3);
  assert.equal(s.run('summarize([]).percent'),null);
  assert.equal(s.run('summarize([]).targetMet'),false);
  s.run('var trials=["P1","P2"].flatMap(participant=>trialOrder().map((expected,i)=>({participant,round:i+1,expected,answer:expected,sound:true,haptic:true,timestamp:"test"})))');
  assert.equal(s.run('summarize(trials).percent'),100);
  assert.equal(s.run('summarize(trials.slice(0,12)).targetMet'),false);
  assert.equal(s.run('summarize(trials).targetMet'),true);
  s.run('trials.slice(0,3).forEach(t=>t.answer=t.expected==="success"?"error":"success")');
  assert.equal(s.run('summarize(trials).percent'),87.5);
  assert.equal(s.run('summarize(trials).targetMet'),false);
});
