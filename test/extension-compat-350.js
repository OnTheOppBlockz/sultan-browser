'use strict';
// Synthetic fixture; no installed extensions, external sites or native runtime.
const test = require('node:test');
const assert = require('node:assert/strict');
const extensionCalls = require('../extension-calls');
function fixture() {
  const x = { ext: {id: 'fixture'}, action: {}, tabAction: new Map(), m: {}, dir: 'fixture' };
  const makeTab = (id, rest = {}) => ({id, active: id === 1, pinned: false, audible: false, highlighted: id === 1,
    status: 'complete', index: id - 1, groupId: -1, discarded: false, frozen: false, autoDiscardable: true, incognito: false,
    mutedInfo: {muted: false}, ...rest});
  const all = [makeTab(1, {url: 'https://reading.invalid/', title: 'Reading'}), makeTab(2)];
  let real = true, changes = 0;
  const bridge = extensionCalls({allTabs: async () => all, WINDOW: 1, real: () => real,
    fail: message => { throw Error(message); },
    color: c => String(c),
    look: (ext, id) => ({...ext.action, ...ext.tabAction.get(id)}),
    change: (ext, id, patch) => { changes++; if (typeof id === 'number') ext.tabAction.set(id, {...ext.tabAction.get(id), ...patch}); else ext.action = {...ext.action,...patch}; },
    list: {fixture: {allowed: []}}});
  return {x, all, bridge, changes: () => changes, close: () => real = false,
    call: async (method, ...args) => bridge.answer(x, method, args),
    value: async (method, ...args) => { const r = await bridge.answer(x, method, args); assert.equal(r.error, undefined); return r.value; }};
}
for (const [field, matching, nonmatching] of [['groupId', -1, 8], ['discarded', false, true], ['frozen', false, true], ['autoDiscardable', true, false], ['incognito', false, true]]) {
  test('tabs.query respects represented ' + field, async () => {
    const f = fixture();
    assert.deepEqual((await f.value('tabs.query', {[field]: matching})).map(t => t.id), [1,2]);
    assert.deepEqual(await f.value('tabs.query', {[field]: nonmatching}), []);
  });
}
test('filters compose; missing and null stay optional', async () => {
  const f = fixture();
  assert.deepEqual((await f.value('tabs.query', {groupId:-1, active:true, discarded:false})).map(t=>t.id), [1]);
  assert.deepEqual((await f.value('tabs.query', {groupId:null, discarded:null})).map(t=>t.id), [1,2]);
  assert.deepEqual(await f.value('tabs.query', {groupId:2, active:true}), []);
});
test('existing tab URL and title projection is unchanged', async () => {
  const f = fixture();
  const result = await f.value('tabs.query', {groupId:-1});
  assert.equal(Object.hasOwn(result[1], 'url'), false);
  assert.deepEqual((await f.value('tabs.query', {url:'https://reading.invalid/'})).map(t=>t.id),[1]);
  assert.deepEqual((await f.value('tabs.query', {title:'Reading'})).map(t=>t.id),[1]);
});
test('unrelated window, active and muted filters retained', async () => {
  const f = fixture();
  assert.deepEqual(await f.value('tabs.query', {windowId:42}), []);
  assert.deepEqual((await f.value('tabs.query', {active:false,muted:false})).map(t=>t.id), [2]);
});
test('default badge matches toolbar style', async () => {
  const f = fixture();
  assert.deepEqual(await f.value('action.getBadgeBackgroundColor'), [85,85,85,255]);
});
const examples = [
  [[12,34,56], [12,34,56,255]], [[12,34,56,128], [12,34,56,128]], ['#abc',[170,187,204,255]],
  ['#1234',[17,34,51,68]], ['#12ab34',[18,171,52,255]], ['#12ab3480',[18,171,52,128]],
  ['RebeccaPurple',[102,51,153,255]], ['transparent',[0,0,0,0]], [' red ',[255,0,0,255]]
];
for (const [input, expected] of examples) {
  test('badge color roundtrip ' + JSON.stringify(input), async () => {
    const f = fixture();
    await f.value('action.setBadgeBackgroundColor', {color:input});
    assert.deepEqual(await f.value('action.getBadgeBackgroundColor'),expected);
    assert.deepEqual(f.x.action.badgeRGBA,expected);
    assert.match(f.x.action.color, /^rgba?\(/);
  });
}
test('separate tab colors inherit global defaults and do not touch the other tab', async () => {
  const f = fixture();
  await f.value('action.setBadgeBackgroundColor',{color:'#123'});
  await f.value('action.setBadgeBackgroundColor',{tabId:1,color:'#abc'});
  await f.value('action.setBadgeBackgroundColor',{color:'#def'});
  assert.deepEqual(await f.value('action.getBadgeBackgroundColor',{tabId:1}),[170,187,204,255]);
  assert.deepEqual(await f.value('action.getBadgeBackgroundColor',{tabId:2}),[221,238,255,255]);
  assert.deepEqual(await f.value('action.getBadgeBackgroundColor',{}),[221,238,255,255]);
});
test('returned array is a copy; changing it does not change stored color', async () => {
  const f=fixture(); const input=[1,2,3,4];
  await f.value('action.setBadgeBackgroundColor',{color:input}); input[0]=255;
  const result=await f.value('action.getBadgeBackgroundColor'); result[1]=0;
  assert.deepEqual(await f.value('action.getBadgeBackgroundColor'),[1,2,3,4]);
});
for(const invalid of ['#12','#12345','nonsense','url(example)', [1,2], [1,2,3,256], [1,2,3,-1], [1,2,3,'4'], [1,2,3,0.5], Array(3), null]) {
  test('invalid badge color leaves state alone ' + JSON.stringify(invalid), async()=>{
    const f=fixture(); await f.value('action.setBadgeBackgroundColor',{color:'#123'});
    const before=f.changes();
    assert.ok((await f.call('action.setBadgeBackgroundColor',{color:invalid})).error);
    assert.equal(f.changes(),before);
    assert.deepEqual(await f.value('action.getBadgeBackgroundColor'),[17,34,51,255]);
  });
}
test('changes and queries still stop in non-real mode', async () => {
  const f=fixture(); f.close();
  assert.ok((await f.call('tabs.query',{})).error);
  assert.ok((await f.call('action.setBadgeBackgroundColor',{color:'#123'})).error);
  assert.equal(f.changes(),0);
});
