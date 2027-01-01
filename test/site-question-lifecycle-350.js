'use strict';
// Local unit checks: ordinary permission and dialog decisions in fabricated documents.
// No browser launch, real domains, external programs, downloads or screen capture.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const ipc = new EventEmitter(), handles = new Map();
ipc.handle = (name, fn) => handles.set(name, fn);
const app = new EventEmitter();
app.getApplicationNameForProtocol = () => 'Example calendar';
const opened = [];
const electron = {
  app, ipcMain: ipc, BrowserWindow: { fromWebContents: () => null },
  webContents: { fromFrame: f => f.contents },
  desktopCapturer: { getSources: async ({ types }) => types[0] === 'screen' ? [
    { id: 'screen:0', name: 'Example display', thumbnail: { isEmpty: () => true } },
  ] : [] },
  shell: { openExternal: async url => { opened.push(url); } },
};
const original = Module._load;
Module._load = function (name, ...args) {
  return name === 'electron' ? electron : original.call(this, name, ...args);
};
const createAsks = require('../page-asks');
const createPermissions = require('../site-permissions');
Module._load = original;
const records = [];
let num = 0, checks = 0;
const makeWindow = () => ({ isDestroyed: () => false, webContents: { send: (kind, data) => records.push({ kind, data }) } });
let win = makeWindow();
const realUI = {};
const asks = createAsks({ app, win: () => win, fromUI: e => e === realUI,
  recentGesture: () => true, lastLink: () => '', sameSite: () => true,
  isLocal: () => false, T: x => x, notify: () => {} });
const ctx = { mode: 'real', get mainWin() { return win; }, unlocked: {}, signInWins: new Set(),
  localAddress: () => false, videoPrefs: {}, siteKey: x => x, saveVault: () => {},
  originOf: x => new URL(x).origin, recentGesture: () => true, fromUI: e => e === realUI, asks };
const permissions = createPermissions(ctx);
const frame = (wc, url) => ({ contents: wc, url, origin: new URL(url).origin, detached: false });
function tab() {
  const wc = new EventEmitter();
  wc.id = ++num; wc.dead = false; wc.isDestroyed = () => wc.dead;
  wc.getType = () => 'webview';
  wc.mainFrame = frame(wc, 'https://workspace.invalid/home');
  wc.child = frame(wc, 'https://meeting.invalid/room');
  wc.mainFrame.framesInSubtree = [wc.mainFrame, wc.child];
  wc.getURL = () => wc.mainFrame.url;
  return wc;
}
function last(kind) {
  const entry = records.filter(r => r.kind === kind).at(-1);
  assert.ok(entry, 'expected ' + kind); return entry.data;
}
function permission(wc, f, kind, extra = {}) {
  const results = [];
  permissions.permissionRequest(wc, kind, value => results.push(value), {
    isMainFrame: f === wc.mainFrame, requestingUrl: f.url, ...extra,
  });
  return results;
}
function answer(q, allow, remember = false) { ipc.emit('perm:answer', realUI, q.id, allow, remember); }
function askAnswer(q, value) { ipc.emit('ask-answer', realUI, q.id, value); }
function passed(label) { checks++; console.log('PASS ' + label); }
const tick = () => new Promise(resolve => setImmediate(resolve));
async function run() {
  for (const [kind, extra, label] of [['media', { mediaTypes: ['video'] }, 'camera'],
    ['media', { mediaTypes: ['audio'] }, 'microphone'], ['geolocation', {}, 'location'], ['notifications', {}, 'notifications']]) {
    const wc = tab();
    const results = permission(wc, wc.mainFrame, kind, extra);
    const q = last('perm-ask'); assert.equal(q.host, wc.mainFrame.origin); assert.equal(q.wcId, wc.id);
    answer(q, true); assert.deepEqual(results, [true]); passed(label + ' main document');
  }
  {
    const wc = tab(), results = permission(wc, wc.child, 'geolocation'), q = last('perm-ask');
    assert.equal(q.host, wc.child.origin); answer(q, false); assert.deepEqual(results, [false]); passed('embedded document label and decision');
  }
  {
    const wc = tab(), results = permission(wc, wc.mainFrame, 'notifications'), q = last('perm-ask');
    wc.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true });
    answer(q, true); assert.deepEqual(results, [true]); passed('same-document navigation retains ordinary decision');
  }
  {
    const wc = tab(), results = permission(wc, wc.child, 'notifications'), q = last('perm-ask');
    wc.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false });
    answer(q, true); assert.deepEqual(results, [false]); passed('child document departure settles once');
  }
  {
    const wc = tab(), results = permission(wc, wc.mainFrame, 'notifications'), q = last('perm-ask');
    wc.emit('did-navigate'); answer(q, true); assert.deepEqual(results, [false]); passed('main document departure settles once');
  }
  {
    const wc = tab(), results = permission(wc, wc.mainFrame, 'notifications'), q = last('perm-ask');
    win = makeWindow(); answer(q, true); assert.deepEqual(results, [false]); passed('window replacement cancels original question');
  }
  {
    const wc = tab(), results = permission(wc, wc.mainFrame, 'notifications'), q = last('perm-ask');
    permissions.forgetAsks(); asks.forget(); answer(q, true); assert.deepEqual(results, [false]); passed('lock forgets pending decision');
  }
  {
    const wc = tab(), results = [];
    permissions.permissionRequest(wc, 'geolocation', x => results.push(x), {});
    assert.deepEqual(results, [false]); passed('unavailable requester receives no question');
  }
  {
    const wc = tab(), results = permission(wc, wc.child, 'notifications'), q = last('perm-ask');
    wc.child.detached = true; answer(q, true); assert.deepEqual(results, [false]); passed('closed embedded document cannot receive a decision');
  }
  {
    const wc = tab();
    const promise = asks.keepProgram('https://files.invalid/page', 'setup.example', wc);
    const q = last('ask'); assert.equal(q.kind, 'program'); assert.equal(q.site, 'https://files.invalid'); assert.equal(q.wcId, wc.id);
    askAnswer(q, true); assert.equal(await promise, true); passed('program question names the page and its tab');
  }
  {
    const wc = tab(), promise = asks.keepProgram('https://workspace.invalid/setup.example', 'setup.example', wc);
    const q = last('ask'); wc.emit('did-navigate'); askAnswer(q, true); assert.equal(await promise, null);
    passed('download question follows original document lifetime');
  }
  {
    const wc = tab();
    permission(wc, wc.child, 'openExternal', { externalURL: 'example-calendar:meeting' });
    const q = last('ask'); assert.equal(q.kind, 'app'); assert.equal(q.site, wc.child.origin);
    askAnswer(q, true); await tick(); assert.equal(opened.length, 1); passed('ordinary external app question identifies requester (mock only)');
  }
  {
    const wc = tab(), ses = new EventEmitter(), result = [];
    ses.setDisplayMediaRequestHandler = fn => { ses.share = fn; };
    asks.watchSession(ses);
    ses.share({ frame: wc.child, securityOrigin: wc.child.origin + '/' }, x => result.push(x));
    await tick(); const q = last('ask');
    assert.equal(q.kind, 'share'); assert.equal(q.site, wc.child.origin);
    askAnswer(q, 'screen:0'); await tick(); assert.equal(result.length, 1); assert.equal(result[0].video.id, 'screen:0');
    passed('screen-share question identifies requester (mock only)');
  }
  {
    const wc = tab();
    ctx.mode = 'real'; ctx.unlocked = {};
    permissions.permissionCheck(wc, 'fileSystem', wc.child.origin, { fileAccessType: 'writable', filePath: '/example/note.txt' });
    const promise = handles.get('sultan:file-ask')({ sender: wc, senderFrame: wc.child });
    const q = last('perm-ask'); assert.equal(q.host, wc.child.origin); assert.equal(q.file, 'note.txt');
    answer(q, true); assert.equal(await promise, true); passed('file question binds sender frame');
  }
  console.log(checks + '/'+checks+' checks passed');
}
run().catch(e => { permissions.forgetAsks(); asks.forget(); console.error(e); process.exitCode = 1; });
