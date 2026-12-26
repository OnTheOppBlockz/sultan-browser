const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(process.env.LOCK_SOURCE || path.join(__dirname, '../lock.js'), 'utf8');
const html = fs.readFileSync(process.env.LOCK_HTML || path.join(__dirname, '../lock.html'), 'utf8');
async function lock(state, result = {}, next = state) {
  const elements = {}, document = { documentElement: { dataset: {} }, activeElement: null };
  function emitter(obj = {}) {
    const listeners = {};
    return Object.assign(obj, {
      addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
      fire(name, e = {}) { return Promise.all((listeners[name] || []).map(fn => fn(e))); }
    });
  }
  Object.assign(document, emitter());
  function node(id) {
    if (elements[id]) return elements[id];
    const n = emitter({ id, value: '', type: 'password', hidden: true, dataset: {}, textContent: '',
      classList: { add() {}, remove() {}, toggle() {} },
      focus() { document.activeElement = n; }, select() { n.focus(); } });
    elements[id] = n;
    n.parentElement = { querySelector: () => node(id + '-eye') };
    return n;
  }
  document.getElementById = node;
  document.body = node('body');
  const calls = []; let current = state;
  const window = emitter({ sultan: {
    authState: async () => current,
    verifyPassword: async v => { calls.push(['verify',v]); if (result.wiped) current = next; return result; },
    recoverPassword: async (k,p) => { calls.push(['recover',k,p]); return result; },
    setupPassword: async p => { calls.push(['setup',p]); return result; },
  } });
  vm.runInNewContext(source, { document, window, localStorage: { getItem: () => null }, SultanTheme: { traceLook: () => true }, SultanGlow: { lively: () => false }, T: s => s });
  await new Promise(setImmediate);
  return { node, calls };
}
const event = { preventDefault() {} };
test('setup instructions and actual attempt count precede first input in markup', () => {
  for (const id of ['password-rule','recovery-rule','wipe-rule','warn']) {
    const at = html.indexOf('id="' + id + '"');
    assert(at > 0 && at < html.indexOf('id="pw"'));
  }
  assert.match(html, /Use at least 10 characters\./);
  assert.match(html, /Wrong passwords and recovery keys count\./);
});
for (const remaining of [null, 8, 5, 4, 3, 2, 1, 0]) test('setup from actual state: ' + remaining, async () => {
  const {node} = await lock({hasPassword:false, recovery:false, remaining});
  assert.equal(node('password-rule').hidden,false);
  assert.equal(node('recovery-rule').hidden,false);
  assert.equal(node('warn').hidden,remaining === null);
  assert.equal(node('wipe-rule').hidden,remaining === null);
  if (remaining === 1) assert.match(node('warn').textContent,/^Last attempt\./);
  else if (remaining !== null) assert.match(node('warn').textContent,new RegExp('^'+remaining+' attempts left'));
  assert.equal(node('warn-live').textContent,remaining === null ? '' : node('warn').textContent);
});
for (const recovery of [true,false]) test('unlock/recovery notice follows existing availability: ' + recovery, async () => {
  const {node} = await lock({hasPassword:true, recovery, remaining:5});
  assert.equal(node('password-rule').hidden,true);
  assert.equal(node('recovery-rule').hidden,recovery);
  assert.equal(node('forgot').hidden,!recovery);
  if (recovery) {
    await node('forgot').fire('click',event);
    assert.equal(node('password-rule').hidden,false);
    assert.equal(node('recovery-rule').hidden,true);
    await node('back').fire('click',event);
    assert.equal(node('password-rule').hidden,true);
  }
});
test('first wrong password response immediately updates count; identical decoy and real message paths', async () => {
  const state={hasPassword:true, recovery:false,remaining:5};
  const {node,calls}=await lock(state,{ok:false,error:'Wrong password.',remaining:4});
  node('pw').value=' dummy '; await node('go').fire('click');
  assert.match(node('warn').textContent,/^4 attempts left/);
  assert.deepEqual(calls,[['verify',' dummy ']]);
  for (const dummy of ['fixture real','fixture decoy']) {
    const ok=await lock(state,{ok:true});
    ok.node('pw').value=dummy; await ok.node('go').fire('click');
    assert.equal(ok.node('subtitle').textContent,'Opening…');
    assert.equal(ok.node('error').textContent,'');
  }
});
test('non-attempt error does not clear authoritative count', async () => {
  const {node}=await lock({hasPassword:true,recovery:false,remaining:4},{ok:false,error:'Test unavailable'});
  await node('go').fire('click');
  assert.match(node('warn').textContent,/^4 attempts left/);
});
test('wrong recovery key reports returned remaining; disabled wipe does not invent a count', async () => {
  const {node}=await lock({hasPassword:true,recovery:true,remaining:5},{ok:false,error:'That recovery key is wrong.',remaining:4});
  await node('forgot').fire('click',event);
  await node('rgo').fire('click');
  assert.match(node('warn').textContent,/^4 attempts left/);
  const disabled=await lock({hasPassword:true,recovery:false,remaining:null},{ok:false,error:'Wrong password.',remaining:null});
  await disabled.node('go').fire('click');
  assert.equal(disabled.node('warn').hidden,true);
});

test('wipe response waits for new state count, rather than inventing a default', async () => {
  const {node}=await lock({hasPassword:true,recovery:false,remaining:1},{ok:false,wiped:true,error:'Test wipe response'},{hasPassword:false,recovery:false,remaining:8});
  await node('go').fire('click');
  await new Promise(setImmediate);
  assert.equal(node('password-rule').hidden,false);
  assert.equal(node('recovery-rule').hidden,false);
  assert.match(node('warn').textContent,/^8 attempts left/);
});
