'use strict';
// Node-only checks. Electron and native application actions are deliberately mocked;
// no shell launch, network request, native permission or file write is performed.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const ownPage = require('../own-page');

function harness() {
  const app = new EventEmitter(), ipcMain = new EventEmitter();
  ipcMain.handle = (name, fn) => { ipcMain.handlers.set(name, fn); };
  ipcMain.handlers = new Map();
  app.getApplicationNameForProtocol = () => 'Fixture application';
  const sent = [], opened = [], webContents = { fromId: () => null, fromFrame: () => null };
  const electron = {
    app, ipcMain, webContents, session: {},
    shell: { openExternal: async url => { opened.push(url); } },
    desktopCapturer: { getSources: async () => [] },
  };
  let now = 100000;
  const time = class extends Date { static now() { return now; } };
  const timers = new Map();
  const timeout = (fn, delay) => { const task = { fn, at: now + delay, unref() {} }; timers.set(task, task); return task; };
  const advance = ms => {
    now += ms;
    for (const [task, value] of timers) if (value.at <= now) { timers.delete(task); value.fn(); }
  };
  const moduleCache = new Map();
  function load(name) {
    if (moduleCache.has(name)) return moduleCache.get(name);
    const filename = path.join(root, name);
    const module = { exports: {} };
    const localRequire = id => {
      if (id === 'electron') return electron;
      if (id === './click-trail') return () => ({ gone() {}, starts() {}, stopped() {}, learn() {}, arrives() {}, leads: () => '', since: () => 0, maySendAway: () => false });
      if (id === './page-asks.js') return load('page-asks.js');
      if (id === './own-page') return ownPage;
      return require(id);
    };
    let code = fs.readFileSync(filename, 'utf8');
    // Expose the private map only inside this source-level test VM.
    if (name === 'page-guard.js') code = code.replace('return { isPage, trail,', 'return { scriptTabs, isPage, trail,');
    const run = vm.runInNewContext('(function(require,module,exports,__dirname){' + code + '\n})',
      { URL, Date: time, setTimeout: timeout, clearTimeout: task => timers.delete(task), setImmediate, process: { env: {} }, console }, { filename });
    run(localRequire, module, module.exports, root);
    moduleCache.set(name, module.exports);
    return module.exports;
  }
  const mainWin = { isDestroyed: () => false, webContents: { send: (...args) => sent.push(args) } };
  const siteOf = value => new URL(value).hostname; // fixtures use distinct hosts; not a PSL test
  const ctx = { mainWin, spaces: { idOf: () => 0 }, siteOf, sameSite: (a, b) => siteOf(a) === siteOf(b), siteKind: () => '', isPopupAd: () => false, popupKind: () => '',
    fromUI: e => e.trusted === true, localAddress: () => false, T: s => s, notify() {},
    settings: { redirectGuard: true }, tabOpeners: new Map(), cameFrom: new Map(), filterKeys: new Map(),
    adultAd: () => false, blockingPausedFor: () => false, watchMedia() {}, matchUserAgent() {} };
  const guard = load('page-guard.js')(ctx);
  const event = { trusted: true };
  const wc = { id: 21, mainFrame: { url: 'https://one.example.test/', origin: 'https://one.example.test', get framesInSubtree() { return [this]; } }, getType: () => 'webview', isDestroyed: () => false, getURL: () => 'https://one.example.test/' };
  const ipc = (name, ...args) => ipcMain.emit(name, ...args);
  const answer = (id, value, trusted = true) => ipc('ask-answer', { trusted }, id, value);
  function makeTab(id, url) {
    const tab = Object.assign(new EventEmitter(), { id, getType: () => 'webview', isDestroyed: () => false, getURL: () => url,
      session: { resolveProxy: async () => 'DIRECT' }, setWebRTCIPHandlingPolicy() {},
      setWindowOpenHandler(fn) { this.popup = fn; } });
    app.emit('web-contents-created', {}, tab);
    return tab;
  }
  function open(tab, url, linked = false) {
    ipc('nav-gesture', { sender: tab }, false, false);
    if (linked) ipc('nav-intent', { sender: tab }, url, true);
    return tab.popup({ url, disposition: 'new-tab' });
  }
  return { app, ipc, guard, event, wc, sent, opened, answer, advance, ctx, makeTab, open, timers };
}

test('own page recognizes a file in the application folder, with URL suffixes', () => {
  const url = pathToFileURL(path.join(root, 'start.html')).href;
  assert.equal(ownPage(url), 'start.html');
  assert.equal(ownPage(url + '?mode=fixture#fragment'), 'start.html');
});
test('own page does not recognize HTTPS or an ordinary unrelated directory', () => {
  assert.equal(ownPage('https://example.test/start.html'), '');
  assert.equal(ownPage(pathToFileURL(path.join(root, '..', 'fixture-other', 'start.html')).href), '');
});
test('normal redirect policy preserves same-origin and intended navigation', () => {
  const { guard } = harness();
  const from = 'https://one.example.test/a', to = 'https://two.example.test/b';
  assert.equal(guard.redirectBlocked({ from, to: from + '?x=1', enabled: true }), false);
  assert.equal(guard.redirectBlocked({ from, to, enabled: true, intended: true }), false);
  assert.equal(guard.redirectBlocked({ from, to, enabled: false }), false);
  assert.equal(guard.redirectBlocked({ from, to, enabled: true, intended: false }), true);
});
test('known sign-in destination is recognized only over HTTPS', () => {
  const { guard } = harness();
  assert.equal(guard.isSignIn('https://accounts.google.com/'), true);
  assert.equal(guard.isSignIn('http://accounts.google.com/'), false);
  assert.equal(guard.isSignIn('not a URL'), false);
});
test('intent storage stays bounded and old intent records are pruned on new input', () => {
  const f = harness();
  for (let i = 0; i < 13; i++) f.ipc('nav-intent', { sender: f.wc }, 'https://example.test/' + i, true);
  assert.equal(f.guard.navIntents.get(f.wc.id).length, 8);
  f.advance(4001);
  f.ipc('nav-intent', { sender: f.wc }, 'https://example.test/fresh', true);
  assert.equal(f.guard.navIntents.get(f.wc.id).length, 1);
});
test('gesture is time-limited', () => {
  const f = harness();
  assert.equal(f.guard.recentGesture(f.wc), false);
  f.ipc('nav-gesture', { sender: f.wc }, false, false);
  assert.equal(f.guard.recentGesture(f.wc), true);
  f.advance(5001);
  assert.equal(f.guard.recentGesture(f.wc), false);
});
test('form tracking stores synthetic POST and clears on non-POST', () => {
  const { guard } = harness(), bytes = Buffer.from('fixture=value');
  guard.noteForm({ webContentsId: 21, method: 'POST', url: 'https://example.test/', uploadData: [{ bytes }] });
  assert.equal(guard.sentForms.get(21).data[0].bytes, bytes);
  guard.noteForm({ webContentsId: 21, method: 'GET', url: 'https://example.test/' });
  assert.equal(guard.sentForms.has(21), false);
});
test('closeSignInWindows destroys tracked windows and clears collection', () => {
  const { guard } = harness();
  let destroyed = 0;
  guard.signInWins.add({ isDestroyed: () => false, destroy: () => destroyed++ });
  guard.signInWins.add({ isDestroyed: () => true, destroy: () => assert.fail('already destroyed') });
  guard.closeSignInWindows();
  assert.equal(destroyed, 1);
  assert.equal(guard.signInWins.size, 0);
});
test('page ask ignores unknown and untrusted answers, settles on own UI answer', async () => {
  const f = harness(), pending = f.guard.asks.closeAnyway();
  const id = f.sent.at(-1)[1].id;
  f.answer('unknown', true);
  f.answer(id, true, false);
  let settled = false;
  pending.then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  f.answer(id, false);
  assert.equal(await pending, false);
});
test('forget resolves pending asks as canceled', async () => {
  const f = harness(), a = f.guard.asks.closeAnyway(), b = f.guard.asks.sendAgain();
  f.guard.asks.forget();
  assert.equal(await a, null);
  assert.equal(await b, null);
});
test('external action without a gesture does not call native open', async () => {
  const f = harness();
  await f.guard.asks.external(f.wc, 'mailto:fixture@example.test');
  assert.equal(f.opened.length, 0);
});
test('canceling an external application question does not call native open', async () => {
  const f = harness();
  f.ipc('nav-gesture', { sender: f.wc }, false, false);
  const pending = f.guard.asks.external(f.wc, 'fixture-app:details', { frame: f.wc.mainFrame, site: 'https://one.example.test', top: true });
  assert.equal(f.sent.at(-1)[1].kind, 'app');
  f.answer(f.sent.at(-1)[1].id, false);
  await pending;
  assert.equal(f.opened.length, 0);
});

test('unmatched popup addresses expire after the existing navigation window', () => {
  const f = harness(), tab = f.makeTab(30, 'https://one.example.test/home');
  for (let i=0; i<200; i++) f.open(tab, 'https://one.example.test/popup/' + i);
  assert.equal(f.ctx.tabOpeners.size, 200);
  assert.equal(f.guard.scriptTabs.size, 200);
  f.advance(14999);
  assert.equal(f.ctx.tabOpeners.size, 200);
  assert.equal(f.guard.scriptTabs.size, 200);
  f.advance(1);
  assert.equal(f.ctx.tabOpeners.size, 0);
  assert.equal(f.guard.scriptTabs.size, 0);
  assert.equal(f.timers.size, 0);
});

test('same address opened again keeps the new record beyond the earlier expiry', () => {
  const f = harness(), tab = f.makeTab(31, 'https://one.example.test/home'), url = 'https://one.example.test/popup';
  f.open(tab, url);
  f.advance(1000);
  f.open(tab, url);
  f.advance(14000);
  assert.equal(f.ctx.tabOpeners.size, 1);
  assert.equal(f.guard.scriptTabs.size, 1);
  f.advance(1000);
  assert.equal(f.ctx.tabOpeners.size, 0);
  assert.equal(f.guard.scriptTabs.size, 0);
});

test('a later intended popup does not extend an earlier scripted popup marker', () => {
  const f = harness(), tab = f.makeTab(32, 'https://one.example.test/home'), url = 'https://one.example.test/popup';
  f.open(tab, url);
  f.advance(1000);
  f.open(tab, url, true);
  f.advance(14000);
  assert.equal(f.ctx.tabOpeners.size, 1);
  assert.equal(f.guard.scriptTabs.size, 0);
  f.advance(1000);
  assert.equal(f.ctx.tabOpeners.size, 0);
});

test('fresh popup markers are consumed once; expired markers do not affect later navigation', () => {
  const f = harness(), tab = f.makeTab(33, 'https://one.example.test/home'), url = 'https://one.example.test/popup';
  f.open(tab, url);
  const target = f.makeTab(34, 'about:blank');
  target.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url });
  assert.equal(f.ctx.cameFrom.get(34), 'https://one.example.test/home');
  assert.equal(f.ctx.tabOpeners.size, 0);
  assert.equal(f.guard.scriptTabs.size, 0);
  let prevented = false;
  target.emit('will-redirect', { isMainFrame: true, url: 'https://other.example.test/', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  f.open(tab, url);
  f.advance(15000);
  const later = f.makeTab(35, 'about:blank');
  later.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url });
  assert.equal(f.ctx.cameFrom.get(35), '');
  prevented = false;
  later.emit('will-redirect', { isMainFrame: true, url: 'https://other.example.test/', preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
});

test('old expiry cannot remove a fresh same-address record after an earlier one was consumed', () => {
  const f = harness(), tab = f.makeTab(36, 'https://one.example.test/home'), url = 'https://one.example.test/popup';
  f.open(tab, url);
  f.advance(1000);
  const target = f.makeTab(37, 'about:blank');
  target.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, url });
  f.open(tab, url);
  f.advance(14000);
  assert.equal(f.guard.scriptTabs.size, 1);
  assert.equal(f.ctx.tabOpeners.size, 1);
  f.advance(1000);
  assert.equal(f.guard.scriptTabs.size, 0);
  assert.equal(f.ctx.tabOpeners.size, 0);
});
