const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');

test('global click sound covers dynamic buttons and ignores disabled controls and other clicks', () => {
  let listener, sounds = 0;
  class Element {
    constructor(button) { this.button = button; }
    closest() { return this.button; }
  }
  const source = readFileSync('src/lib/buttonSounds.ts', 'utf8').replace(/^import .*;\r?\n/, '');
  vm.runInNewContext(stripTypeScriptTypes(source), {
    Element,
    playActionSound() { sounds++; },
    document: { addEventListener(type, callback, options) {
      assert.equal(type, 'click'); assert.equal(options.capture, true); listener = callback;
    } }
  });
  const button = { matches() { return false; }, closest() { return null; } };
  listener({ button: 0, target: new Element(button) });
  assert.equal(sounds, 1); // Includes native click events produced by keyboard.
  listener({ button: 0, target: new Element(button) });
  assert.equal(sounds, 2); // No reference to the original rendered buttons is cached.
  listener({ button: 2, target: new Element(button) });
  listener({ button: 0, target: new Element(null) });
  listener({ button: 0, target: new Element({ ...button, matches() { return true; } }) });
  listener({ button: 0, target: new Element({ ...button, closest() { return {}; } }) });
  assert.equal(sounds, 2);
});
