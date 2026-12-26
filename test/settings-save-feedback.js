'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../ui-settings.js'), 'utf8');
const code = source.slice(source.indexOf('async function saveSetting('), source.indexOf('function appearanceChoice('));
const switchCode = source.slice(source.indexOf('function wireSwitch('), source.indexOf('function renderSearchEngine('));
function fixture(respond) {
  const calls = [], notices = [], applied = [];
  const box = {checked: true, dataset: {}, setAttribute() {}, addEventListener(name, fn) { this[name] = fn; }};
  const ctx = {settings: {uiSounds: false}, window: { sultan: {setSettings: respond} },
    onSettings() {applied.push(ctx.settings)}, toast(t) {notices.push(t)}, T: t => t, sound: k => calls.push(k)};
  vm.createContext(ctx);
  vm.runInContext(code + switchCode, ctx);
  return {ctx, box, calls, notices, applied};
}
test('IPC rejection preserves last settings and reports failure', async () => {
  const f = fixture(async () => { throw Error('rejected'); });
  assert.equal(await f.ctx.saveSetting({uiSounds:true}), false);
  assert.equal(f.ctx.settings.uiSounds, false);
  assert.equal(f.applied.length, 0);
  assert.equal(f.notices[0], 'Could not save');
});
test('null response never replaces last settings', async () => {
  const f = fixture(async () => null);
  assert.equal(await f.ctx.saveSetting({uiSounds:true}), false);
  assert.equal(f.ctx.settings.uiSounds, false);
});
test('accepted settings refresh once', async () => {
  const f = fixture(async () => ({uiSounds:true}));
  assert.equal(await f.ctx.saveSetting({uiSounds:true}), true);
  assert.equal(f.ctx.settings.uiSounds, true);
  assert.equal(f.applied.length, 1);
});
test('declined toggle restores accepted state and does not play preview', async () => {
  const f = fixture(async () => ({uiSounds:false}));
  f.ctx.wireSwitch(f.box,'uiSounds','Sounds');
  await f.box.change();
  assert.equal(f.box.checked, false);
  assert.deepEqual(f.calls, []);
});
test('rejected toggle restores accepted state and does not play preview', async () => {
  const f = fixture(async () => { throw Error('rejected'); });
  f.ctx.wireSwitch(f.box,'uiSounds','Sounds');
  await f.box.change();
  assert.equal(f.box.checked, false);
  assert.deepEqual(f.calls, []);
});
