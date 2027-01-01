// node --test test/window-routing.js. Synthetic Electron events only, no sites visited.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(require.resolve('../page-guard'), 'utf8');

function shell() {
  const app = new EventEmitter(), ipcMain = new EventEmitter(), out = [], guests = new Map(), timers = new Map();
  let time = 100000;
  function tick(ms) {
    time += ms;
    for (const [fn, when] of timers) if (when <= time) { timers.delete(fn); fn(); }
  }
  ipcMain.handle = ipcMain.on;
  const mod = {}, electron = { app, ipcMain, session: { fromPartition: () => ({}) }, webContents: { fromId: id => guests.get(id) } };
  const prompts = { watchTab() {}, talking: () => false, sendAgain: async () => true };
  const trail = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../click-trail'), 'utf8'), { module: trail, URL, Date: { now: () => time }, require: () => electron });
  vm.runInNewContext(src, { module: mod, __dirname: path.dirname(require.resolve('../page-guard')), URL, setImmediate,
    Date: { now: () => time }, setTimeout(fn, ms) { timers.set(fn, time + ms); return fn; }, clearTimeout: fn => timers.delete(fn),
    require: id => id === 'electron' ? electron : id === './page-asks.js' ? () => prompts : id === './click-trail' ? trail.exports : require(id.startsWith('./') ? '.' + id : id) });
  const ctx = { spaces: { idOf: () => 0 }, settings: { redirectGuard: true }, fromUI: () => true, siteOf: u => new URL(u).hostname,
    sameSite: (a, b) => new URL(a).hostname === new URL(b).hostname, siteKind: () => null, isPopupAd: () => false, popupKind: () => '',
    adultAd: () => false, iconNow() {}, videoPrefs: {}, siteKey: h => h, tabOpeners: new Map(), cameFrom: new Map(), filterKeys: new Map(),
    mainWin: { isDestroyed: () => false, webContents: { send: (...args) => out.push(args) }, focus() {} },
    watchMedia() {}, matchUserAgent() {}, tidyHistory() {} };
  const guard = mod.exports(ctx);
  function guest(url = 'https://store.example/cart', attach = true) {
    const wc = Object.assign(new EventEmitter(), {
      id: guests.size + 1, url, loads: [], getType: () => 'webview', getURL: () => wc.url, getTitle: () => wc.title || '', mainFrame: { get origin() { return wc.writtenBy || new URL(wc.url).origin; } },
      isDestroyed: () => !!wc.closed, setWebRTCIPHandlingPolicy() {}, session: { resolveProxy: async () => 'DIRECT' },
      setWindowOpenHandler(f) { wc.open = (url, opts = {}) => f({ url, ...opts }); },
      loadURL: async (...args) => { wc.loads.push(args); }, gesture: () => ipcMain.emit('nav-gesture', { sender: wc }, false, false),
      intent: u => ipcMain.emit('nav-intent', { sender: wc }, u, true),
    });
    guests.set(wc.id, wc);
    if (attach) app.emit('web-contents-created', null, wc);
    return wc;
  }
  function child(parent, url) {
    const wc = guest(url, false);
    const win = Object.assign(new EventEmitter(), { webContents: wc, setTitle(text) { win.title = text; }, removeMenu() {}, setContentProtection() {},
      isDestroyed: wc.isDestroyed, destroy() { wc.closed = true; win.emit('closed'); wc.emit('destroyed'); } });
    parent.emit('did-create-window', win);
    return win;
  }
  return { ctx, guard, guest, child, tick, ipcMain, out };
}

test('identity, card confirmation and linked payment windows keep their opener', () => {
  const { guest, child, guard } = shell(), wc = guest();
  for (const url of ['https://accounts.google.com/o/oauth2', 'https://login.microsoftonline.com/',
    'https://checkout.stripe.com/c/pay', 'https://www.paypal.com/checkoutnow', 'https://centinelapi.cardinalcommerce.com/stepup']) {
    wc.gesture();
    const res = wc.open(url);
    assert.equal(res.action, 'allow', url);
    assert.equal(path.basename(res.overrideBrowserWindowOptions.webPreferences.preload), 'signin-preload.js');
    child(wc, url);
  }
  assert.equal(guard.signInWins.size, 5);
  guard.closeSignInWindows();
  assert.equal(guard.signInWins.size, 0);
});

test('the title names the site that is really in the window, also when its opener wrote the page', () => {
  const { guest, child } = shell(), wc = guest('https://shop.example/');
  wc.gesture(); wc.open('https://accounts.google.com/o/oauth2');
  const win = child(wc, 'https://accounts.google.com/o/oauth2');
  assert.equal(win.title, 'accounts.google.com');
  win.webContents.writtenBy = 'https://shop.example'; win.webContents.title = 'Google - accounts.google.com';
  win.emit('page-title-updated', { preventDefault() {} });
  assert.equal(win.title, 'shop.example \u2013 Google - accounts.google.com');
});

test('one click opens one ordinary print or download window, including a blob', () => {
  const { guest, child, out } = shell();
  for (const url of ['about:blank', 'blob:https://store.example/receipt', 'https://store.example/print']) {
    const wc = guest();
    wc.gesture();
    const res = wc.open(url, { disposition: 'new-window', features: 'width=120,height=2000' });
    assert.equal(res.action, 'allow');
    const o = res.overrideBrowserWindowOptions;
    assert.equal(path.basename(o.webPreferences.preload), 'guest-preload.js');
    assert.deepEqual([o.width, o.height], [320, 1100]);
    const win = child(wc, url);
    assert.equal(wc.open('about:blank').action, 'deny');
    assert.equal(out.at(-1)[0], 'popup-blocked');
    win.destroy();
  }
});

test('intent opens a background tab and a form transfer is delivered once', () => {
  const { guest, ipcMain, out } = shell(), wc = guest(), next = guest('about:blank');
  const url = 'https://tickets.example/receipt';
  wc.intent(url);
  const postBody = { contentType: 'application/x-www-form-urlencoded', data: [] };
  assert.equal(wc.open(url, { postBody }).action, 'deny');
  const [name, to, origin, { form }] = out.at(-1);
  assert.deepEqual([name, to, origin], ['open-tab-behind', url, wc.id]);
  assert.ok(form);
  ipcMain.emit('tab:send-form', {}, form, next.id);
  ipcMain.emit('tab:send-form', {}, form, next.id);
  assert.equal(next.loads.length, 1);
  assert.equal(next.loads[0][0], url);
});

test('ordinary navigation respects the destination and current visit', () => {
  const { guest, guard, tick } = shell(), wc = guest();
  const nav = to => guard.redirectBlocked({ from: wc.url, to, enabled: true });
  assert.equal(nav('https://store.example/help'), false);
  assert.equal(nav('https://www.paypal.com/checkoutnow'), false);
  assert.equal(nav('https://other.example/'), true);
  const url = 'https://tickets.example/order';
  wc.intent(url);
  let stops = 0;
  const visit = () => wc.emit('will-navigate', { isMainFrame: true, url, preventDefault() { stops++; } });
  visit(); assert.equal(stops, 0);
  tick(4100); visit(); assert.equal(stops, 1);
  wc.emit('destroyed');
  assert.equal(guard.navIntents.size, 0);
});

test('a late callback is not moved into the main window after closing', () => {
  const { guest, child, tick, out } = shell(), wc = guest();
  const url = 'https://accounts.google.com/';
  wc.gesture(); wc.open(url);
  const win = child(wc, url);
  win.webContents.url = 'https://store.example/complete';
  win.webContents.emit('did-navigate');
  win.destroy(); tick(2600);
  assert.equal(out.length, 0);
});

test('card provider navigation stays linked and a completed return opens once', () => {
  const { guest, child, tick, out } = shell(), wc = guest();
  const url = 'https://checkout.stripe.com/c/pay';
  wc.gesture(); wc.open(url);
  const win = child(wc, url), page = win.webContents;
  page.emit('did-navigate');
  tick(3000); assert.equal(out.length, 0);
  page.url = 'https://store.example/receipt';
  page.emit('did-navigate');
  tick(2000); assert.equal(out.length, 0);
  tick(501); assert.deepEqual(out, [['open-tab', page.url]]);
  assert.ok(win.isDestroyed());
});
