// node --test test/site-question-lifecycle.js. Exercise existing question routing with mock IPC.
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const settle = () => new Promise(setImmediate);

function setup() {
  const app = new EventEmitter(), ipcMain = new EventEmitter(), calls = [], mod = {}, opened = [], frames = new Map();
  const ses = Object.assign(new EventEmitter(), { setDisplayMediaRequestHandler(fn) { this.share = fn; } });
  let getSources = async () => [], clock = 100000;
  vm.runInNewContext(fs.readFileSync(require.resolve('../page-asks'), 'utf8'), {
    require: id => id === 'electron' ? { ipcMain, webContents: { fromFrame: f => frames.get(f) },
      desktopCapturer: { getSources: (...args) => getSources(...args) },
      shell: { openExternal: async url => opened.push(url) } } : require(id), module: mod, URL, Date: { now: () => clock }, setTimeout, clearTimeout, process: { env: {} },

  });
  const window = { isDestroyed: () => false, webContents: { send(name, msg) { calls.push(msg); } } };
  app.getApplicationNameForProtocol = () => 'Fixture App';
  const prompts = mod.exports({ app, win: () => window, fromUI: e => e.sender === window.webContents,
    recentGesture: () => true, lastLink: () => '', sameSite: (a,b) => new URL(a).hostname === new URL(b).hostname,
    isLocal: () => false, T: s => s, notify() {} });
  prompts.watchSession(ses);
  function tab(id, url) {
    const wc = Object.assign(new EventEmitter(), { id, getURL: () => url, getType: () => 'webview',
      mainFrame: { url, origin: new URL(url).origin, get framesInSubtree() { return [this]; } }, isDestroyed: () => false });
    frames.set(wc.mainFrame, wc);
    prompts.watchTab(wc);
    return wc;
  }
  function ask(sender, senderFrame = sender.mainFrame) {
    const e = { sender, senderFrame };
    ipcMain.emit('sultan:dialog', e, 'prompt', 'Example', '');
    return e;
  }
  const answer = (n, value) => ipcMain.emit('ask-answer', { sender: window.webContents }, calls[n].id, { yes: true, quiet: false, value });
  return { tab, ask, answer, calls, prompts, app, ses, opened, window, ipcMain, advance: ms => { clock += ms; }, sources: fn => { getSources = fn; }, reply: (n, value) => ipcMain.emit('ask-answer', { sender: window.webContents }, calls[n].id, value) };
}

test('simultaneous questions from different tabs keep their own sites and answers', async () => {
  const { tab, ask, answer, calls } = setup();
  const first = ask(tab(1, 'https://alpha.example/path'));
  const second = ask(tab(2, 'https://bücher.example/'));
  assert.deepEqual(calls.map(c => [c.wcId, c.site]), [[1, 'https://alpha.example'], [2, 'https://xn--bcher-kva.example']]);
  answer(1, 'second'); answer(0, 'first');
  await settle();
  assert.equal(first.returnValue, 'first');
  assert.equal(second.returnValue, 'second');
});

test('a different-origin subframe cannot add a page message to a top-level prompt', async () => {
  const { tab, ask, answer, calls } = setup();
  const wc = tab(2, 'https://news.example/'), first = ask(wc);
  const frame = ask(wc, { origin: 'https://frame.example' });
  assert.equal(frame.returnValue, null);
  assert.equal(calls.length, 1);
  answer(0, 'original');
  await settle();
  assert.equal(first.returnValue, 'original');
});

test('forget cancels pending prompts on lock and late answers stay cancelled', async () => {
  const { tab, ask, answer, prompts } = setup();
  const wc = tab(1, 'https://docs.example/');
  const pending = [ask(wc), ask(tab(2, 'https://shop.example/'))];
  prompts.forget();
  await settle();
  assert.equal(prompts.talking(wc), false);
  answer(0, 'late'); answer(1, 'late');
  await settle();
  assert.deepEqual(pending.map(e => e.returnValue), [null, null]);
});

test('a navigation starts a fresh page dialog state', async () => {
  const { tab, ask, answer, prompts, calls } = setup();
  const wc = tab(4, 'https://first.example/page');
  ask(wc);
  wc.getURL = () => 'https://second.example/';
  wc.mainFrame = { url: 'https://second.example/', origin: 'https://second.example', framesInSubtree: [] };
  wc.emit('did-navigate');
  assert.equal(prompts.talking(wc), false);
  const second = ask(wc);
  assert.equal(calls[1].site, 'https://second.example');
  answer(0, 'first');
  await settle();
  assert.equal(second.returnValue, undefined);
  assert.equal(prompts.talking(wc), true);
  answer(1, 'next');
  await settle();
  assert.equal(second.returnValue, 'next');
});

test('closing a tab completes just its own outstanding question', async () => {
  const { tab, ask, answer, calls, prompts } = setup();
  const a = tab(10, 'https://one.example/'), b = tab(11, 'https://two.example/');
  const first = ask(a), second = ask(b);
  a.emit('destroyed');
  await settle();
  assert.equal(first.returnValue, null);
  assert.equal(prompts.talking(a), false);
  assert.equal(second.returnValue, undefined);
  assert.equal(calls.length, 2);
  answer(0, 'too late');
  answer(1, 'kept');
  await settle();
  assert.equal(first.returnValue, null);
  assert.equal(second.returnValue, 'kept');
});

test('main-frame navigation cancels pending prompt, not same-document or child navigation', async () => {
  const { tab, ask, answer, prompts } = setup();
  const a = tab(12, 'https://one.example/');
  const first = ask(a);
  a.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false, url: 'https://frame.example/' });
  a.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true, url: 'https://one.example/#part' });
  await settle();
  assert.equal(first.returnValue, undefined);
  assert.equal(prompts.talking(a), true);
  a.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'https://other.example/' });
  await settle();
  assert.equal(first.returnValue, null);
  assert.equal(prompts.talking(a), false);
  answer(0, 'late');
  await settle();
  assert.equal(first.returnValue, null);
});

test('cancel even if navigation arrives immediately after an answer but before delivery', async () => {
  const { tab, ask, answer } = setup();
  const a = tab(13, 'https://one.example/');
  const p = ask(a);
  answer(0, 'old');
  a.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'https://other.example/' });
  await settle();
  assert.equal(p.returnValue, null);
});

test('a pending login is answered once with cancellation on close', async () => {
  const { tab, app, reply, calls } = setup();
  const a = tab(14, 'https://one.example/');
  const replies = [];
  app.emit('login', { preventDefault() {} }, a, { url: a.getURL() }, { host: 'one.example', port: 443 }, (...args) => replies.push(args));
  assert.equal(calls[0].wcId, 14);
  a.emit('destroyed');
  await settle();
  reply(0, { user: 'fixture', password: 'dummy' });
  await settle();
  assert.deepEqual(replies, [[]]);
});

test('a still-current login receives its answer, other tab navigation is isolated', async () => {
  const { tab, app, reply } = setup();
  const a = tab(15, 'https://one.example/'), b = tab(16, 'https://two.example/');
  const replies = [];
  app.emit('login', { preventDefault() {} }, a, { url: a.getURL() }, { host: 'one.example' }, (...args) => replies.push(args));
  b.emit('did-navigate');
  reply(0, { user: 'fixture', password: 'dummy' });
  await settle();
  assert.deepEqual(replies, [['fixture','dummy']]);
});

test('client certificate dialog cancels on main-frame navigation', async () => {
  const { tab, app, reply, calls } = setup(), a = tab(17, 'https://one.example/');
  const cert = { fingerprint: 'dummy', subjectName: 'Test', issuerName: 'Test CA' }, results = [];
  app.emit('select-client-certificate', { preventDefault() {} }, a, 'one.example:443', [cert], (...args) => results.push(args));
  assert.equal(calls[0].wcId, 17);
  a.emit('did-navigate');
  await settle();
  reply(0, cert.fingerprint);
  await settle();
  assert.deepEqual(results, [[]]);
});

test('external question approval does not carry over to another document', async () => {
  const { tab, prompts, reply, opened, calls } = setup(), a = tab(18, 'https://one.example/');
  const pending = prompts.external(a, 'fixture-app:dummy', { frame: a.mainFrame, site: 'https://one.example', top: true });
  assert.equal(calls[0].wcId, 18);
  reply(0, true);
  a.emit('did-navigate');
  await pending;
  assert.deepEqual(opened, []);
});

test('screen source enumeration cancels after tab leaves, before showing any question', async () => {
  const { tab, ses, sources, calls } = setup(), a = tab(19, 'https://one.example/');
  let finish;
  sources(() => new Promise(resolve => { finish = resolve; }));
  const answers=[];
  ses.share({ frame: a.mainFrame }, result => answers.push(result));
  a.emit('destroyed');
  finish([]);
  await settle();
  assert.deepEqual(answers, [null]);
  assert.equal(calls.length, 0);
});

test('question helpers with a known tab cancel together; global exit stays independent', async () => {
  const { tab, prompts, reply, calls } = setup(), a = tab(20, 'https://one.example/');
  const download = prompts.keepProgram(a.getURL(), 'fixture.txt', a);
  const resend = prompts.sendAgain(a);
  const close = prompts.closeAnyway();
  assert.deepEqual(calls.map(c => c.wcId), [20,20,undefined]);
  a.emit('did-navigate');
  reply(2, true);
  assert.deepEqual(await Promise.all([download,resend,close]), [null,null,true]);
});

test('watching the same tab twice does not duplicate its event listeners', () => {
  const { tab, prompts } = setup(), a = tab(21, 'https://one.example/');
  prompts.watchTab(a);
  assert.equal(a.listenerCount('did-start-navigation'), 1);
  assert.equal(a.listenerCount('destroyed'), 1);
});

test('unload cancellation does not retry the old page action', async () => {
  const { tab, reply, calls } = setup(), a = tab(22, 'https://one.example/');
  a.emit('will-prevent-unload', { preventDefault() {} });
  assert.equal(calls[0].kind, 'leave');
  a.emit('did-navigate');
  await settle();
  reply(0, true);
  await settle();
  assert.equal(calls.length,1);
});

test('renderer failure settles old questions without affecting other tabs', async () => {
  const { tab, ask, reply } = setup(), a = tab(23, 'https://one.example/'), b = tab(24,'https://two.example/');
  const first = ask(a), second = ask(b);
  a.emit('render-process-gone');
  await settle();
  assert.equal(first.returnValue, null);
  reply(1, { yes: true, quiet: false, value: 'new' });
  await settle();
  assert.equal(second.returnValue, 'new');
});

test('questions of a busy page are all put, two downloads at once included', async () => {
  const { tab, ask, answer, reply, calls, prompts } = setup();
  const a = tab(30, 'https://docs.example:8443/path');
  for (let i = 0; i < 10; i++) { const m = ask(a); answer(i, 'yes ' + i); await settle(); assert.equal(m.returnValue, 'yes ' + i); }
  assert.equal(calls[0].site, 'https://docs.example:8443');
  const two = [prompts.keepProgram('https://docs.example/', 'one.exe', a), prompts.keepProgram('https://docs.example/', 'two.exe', a)];
  reply(10, true); reply(11, true);
  assert.equal((await Promise.all(two)).filter(Boolean).length, 2);
});

test('permission questions wait beside the page questions, name the full site and have a limit', async () => {
  const f = setup(), mod = {}, events = [], answers = [];
  const handlers = {};
  f.ipcMain.handle = (name, fn) => { handlers[name] = fn; };
  const send = f.window.webContents.send;
  f.window.webContents.send = (name, msg) => { events.push([name,msg]); send(name,msg); };
  vm.runInNewContext(fs.readFileSync(require.resolve('../site-permissions'), 'utf8'), {
    require: id => id === 'electron' ? { ipcMain: f.ipcMain, BrowserWindow: {} } : require(id.replace(/^\.\//, '../')),
    module: mod, URL, setTimeout, clearTimeout
  });
  const ctx = { asks: f.prompts, mainWin: f.window, mode: 'real', unlocked: Symbol(), signInWins: new Set(), videoPrefs: {},
    siteKey: host => host, saveVault() {}, localAddress: () => false, fromUI: e => e.sender === f.window.webContents };
  const perms = mod.exports(ctx);
  const a = f.tab(32,'https://docs.example:8443/path');
  a.mainFrame = { ...a.mainFrame, framesInSubtree: [{ url: a.getURL(), origin: a.mainFrame.origin }] };
  try {
    const modal = f.ask(a);
    for (let i = 0; i < 7; i++) perms.permissionRequest(a, i % 2 ? 'geolocation' : 'notifications', v => answers.push(v), { isMainFrame: false, requestingUrl: a.getURL() });
    const put = events.filter(e => e[0] === 'perm-ask');
    assert.equal(put.length, 6);
    assert.equal(put[0][1].host, 'https://docs.example:8443');
    assert.deepEqual(answers, [false]);
    f.answer(0,'okay'); await settle();
    assert.equal(modal.returnValue,'okay');
    f.ipcMain.emit('perm:answer', { sender: f.window.webContents }, put[1][1].id, true, true);
    assert.equal(ctx.videoPrefs['docs.example'].perms.geolocation,'allow');
    a.emit('did-navigate');
    assert.equal(answers.length, 7);
    assert.equal(answers.filter(Boolean).length, 1);
  } finally { perms.forgetAsks(); f.prompts.forget(); }
});

