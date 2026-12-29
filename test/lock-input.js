// Run: node --test test/lock-input.js. Test UI handlers, not password validation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(process.env.LOCK_SOURCE || path.join(__dirname, '../lock.js'), 'utf8');
async function lock(verify = async () => ({ ok: false, error: 'Test failure' }), authState = async () => ({ hasPassword: true, recovery: true }), restart = async () => false) {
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
    const n = emitter({ id, tagName: ['pw','pw2','rpw','rpw2','rkey'].includes(id) ? 'INPUT' : 'BUTTON',
      value: '', type: 'password', hidden: false, dataset: {}, querySelector: () => node(id + '-b'), before() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} },
      focus() { document.activeElement = n; document.fire('focusin'); }, select() { n.focus(); },
      replaceChildren(...parts) { n.textContent = parts.map(p => (typeof p === 'string' ? p : '\n')).join(''); }
    });
    elements[id] = n;
    n.parentElement = { querySelector: () => node(id + '-eye') };
    return n;
  }
  document.getElementById = node;
  document.createElement = (tag) => ({ tag });
  document.body = node('body');
  const calls = [], setupCalls = [];
  const window = emitter({ sultan: { authState, restart,
    verifyPassword: value => { calls.push(value); return verify(value); },
    setupPassword: async value => { setupCalls.push(value); return { ok: true }; } } });
  vm.runInNewContext(source, { document, window, localStorage: { getItem: () => null }, SultanTheme: { traceLook: () => true }, SultanGlow: { lively: () => false }, T: s => s, matchMedia: () => ({ matches: false, addEventListener() {} }), setTimeout: () => 1, clearTimeout() {} });
  await new Promise(setImmediate);
  return { node, document, window, calls, setupCalls };
}
test('Caps Lock follows focus, including pointer focus and recovery key', async () => {
  const { node, document, window } = await lock();
  node('pw').focus(); await document.fire('keydown', { getModifierState: () => true });
  assert.equal(node('caps').hidden, false);
  node('go').focus(); assert.equal(node('caps').hidden, true);
  node('pw').focus(); assert.equal(node('caps').hidden, false);
  node('rkey').focus(); assert.equal(node('caps').hidden, true);
  await window.fire('blur'); node('pw').focus(); assert.equal(node('caps').hidden, true);
});
test('Enter during composition or automatic repeat does not submit', async () => {
  const { node, calls } = await lock();
  await node('pw').fire('keydown', { key: 'Enter', isComposing: true });
  await node('pw').fire('keydown', { key: 'Enter', repeat: true });
  assert.equal(calls.length, 0);
});
test('slow response ignores rapid clicks, and pasted spaces are unchanged', async () => {
  let finish; const { node, calls } = await lock(() => new Promise(resolve => { finish = resolve; }));
  node('pw').value = '  sample phrase  ';
  const pending = node('go').fire('click');
  await node('go').fire('click'); await node('pw').fire('keydown', { key: 'Enter' });
  assert.deepEqual(calls, ['  sample phrase  ']); assert.equal(node('go').disabled, true);
  finish({ ok: false, error: 'Test failure' }); await pending;
  assert.equal(node('go').disabled, false);
});
test('password eye accessible name is restored on window blur', async () => {
  const { node, window } = await lock();
  const eye = node('pw-eye');
  await eye.fire('click'); assert.equal(eye.ariaLabel, 'Hide password');
  await window.fire('blur'); assert.equal(eye.ariaLabel, 'Show password'); assert.equal(node('pw').type, 'password');
});

test('typing and Enter before delayed initial unlock state cannot start an attempt', async () => {
  let resolve; const pendingState = new Promise(r => { resolve = r; });
  const { node, calls } = await lock(async () => ({ok: false,error:'Test failure'}), () => pendingState);
  node('pw').value = '  sample phrase  ';
  await node('pw').fire('keydown',{key:'Enter'});
  await node('go').fire('click');
  assert.equal(node('go').disabled, true);
  assert.deepEqual(calls, []);
  resolve({hasPassword:true,recovery:true});
  await new Promise(setImmediate);
  assert.equal(node('pw').value,'  sample phrase  ');
  assert.equal(node('go').disabled,false);
  await node('pw').fire('keydown',{key:'Enter'});
  assert.deepEqual(calls,['  sample phrase  ']);
});
test('first-run typing is preserved after actual setup mode arrives', async () => {
  let resolve; const pendingState = new Promise(r => { resolve = r; });
  const { node,calls,setupCalls } = await lock(undefined, () => pendingState);
  node('pw').value = '  New phrase 42  ';
  await node('pw').fire('keydown',{key:'Enter'});
  assert.deepEqual(calls,[]);
  resolve({hasPassword:false,recovery:false});
  await new Promise(setImmediate);
  assert.equal(node('pw').value,'  New phrase 42  ');
  assert.equal(node('go').textContent,'Create password');
  assert.equal(node('pw2-wrap').hidden,false);
  await node('pw').fire('keydown',{key:'Enter'});
  node('pw2').value = node('pw').value;
  await node('pw2').fire('keydown',{key:'Enter'});
  assert.deepEqual(setupCalls,['  New phrase 42  ']);
  assert.deepEqual(calls,[]);
});
test('repeated wrong responses use only returned remaining / wiped state, then clear inputs on wipe', async () => {
  let attempt = 0;
  const { node, calls } = await lock(async () => {
    attempt++;
    return attempt === 5 ? {ok:false,wiped:true,error:'Test wipe response'} :
      {ok:false,error:'Test wrong response',remaining:5-attempt};
  });
  for (let i=1;i<=5;i++) {
    node('pw').value='dummy ' + i;
    await node('go').fire('click');
    if(i===2) assert.equal(node('warn').textContent,'3 attempts left before Sultan erases everything.');
    if(i===4) assert.match(node('warn').textContent,/^Last attempt\./);
    if(i===5) {
      assert.equal(node('pw').value,'');
      assert.equal(node('pw2').value,'');
      assert.equal(node('warn').hidden,false);
      assert.match(node('warn').textContent,/^Use at least 10 characters\.\nRemember it well: 5 wrong/); // the rules for the new one
      assert.equal(node('go').textContent,'Create password');
    }
  }
  assert.equal(calls.length,5);
});


test('generic recovery offer is opt-in and a declined restart returns to retry/close', async () => {
  let restarts = 0;
  const { node, calls } = await lock(undefined, async () => ({hasPassword:true,recovery:true,startWithLess:true}), async () => { restarts++; return false; });
  assert.equal(node('start-with-less').hidden, false);
  node('pw').value = 'synthetic-only';
  await node('start-with-less').fire('click');
  assert.equal(restarts, 1);
  assert.equal(calls.length, 0);
  assert.equal(node('pw').value, '');
  assert.equal(node('start-with-less').hidden, true);
  assert.equal(node('load-actions').hidden, false);
  assert.equal(node('retry-load').disabled,false);
  await node('retry-load').fire('click');
  await new Promise(setImmediate);
  assert.equal(node('start-with-less').hidden,false);
});
