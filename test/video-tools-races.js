'use strict';
// Renderer source fixtures; no Electron or external sites required.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const root = process.argv[2] || resolve(__dirname, '..');
const source = name => readFileSync(resolve(root, name), 'utf8');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const playing = (size = 320, paused = false, ended = false) => ({
  paused, ended, readyState: 2, clientWidth: size, clientHeight: size, parentElement: null,
  getRootNode: () => ({}), getBoundingClientRect: () => ({ width: size, height: size }),
  currentTime: 8, pause() { this.paused = true; }, async play() { this.paused = false; }
});
const rootNode = (media, hosts = []) => ({ querySelectorAll: sel => sel === '*' ? hosts : media });
function fixture() {
  const calls = [], timers = new Map(), toasts = [];
  let active, timerId = 0;
  const sultan = {
    videoRun: async (id, score, code, opts) => { calls.push({ id, score, code, opts }); return { found: true, frame: 'main' }; },
    videoAllFrames: async (id, code) => { calls.push({ id, code, all: true }); },
    videoPrefGet: async () => ({ rate: 1.5, volume: 0.6 }),
    videoPrefSet: () => {}
  };
  const ctx = vm.createContext({ window: { sultan }, getComputedStyle: () => ({ visibility: 'visible' }), document: { getElementById: () => ({ addEventListener() {}, classList: { toggle() {} } }) },
    current: () => active, safeUrl: view => view.url, toast: msg => toasts.push(msg),
    settings: { rememberVideo: true }, mode: 'real', zoomChanges: new Map(), siteContext: null,
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id), URL });
  vm.runInContext(source('ui-video-tools.js'), ctx);
  function tab(id) {
    const view = Object.assign(new EventTarget(), {
      isConnected: true, url: 'https://example.test/video',
      getWebContentsId: () => id, getZoomFactor: () => 1,
      executeJavaScript: async code => { calls.push({ id, code, direct: true }); return 'Theater mode on (Esc or Alt+T to leave)'; }
    });
    return { view, id, sleeping: false };
  }
  return { calls, timers, toasts, ctx, sultan, tab,
    use(t) { active = t; }, run: code => vm.runInContext(code, ctx) };
}
test('video selection includes shadow players next to ordinary video and ignores ended playback', () => {
  const f = fixture();
  const ordinary = playing(800, true), ended = playing(1000, false, true), shadow = playing(360);
  f.ctx.document = rootNode([ordinary, ended], [{ shadowRoot: rootNode([shadow]) }]);
  assert.equal(f.run('eval(FIND_VIDEO)'), shadow);
  assert.equal(f.run("eval(VIDEO_SCORE.replace('${FIND_VIDEO}', FIND_VIDEO))"), 1e11 + 1e9 + 1e6 + 360 * 360);
});
test('pending theater toggle stays on original tab, and repeated click cannot toggle twice', async () => {
  const f = fixture(), a = f.tab(1), b = f.tab(2), gate = deferred();
  let starts = 0;
  a.view.executeJavaScript = code => {
    if (code.includes('new Promise')) return new Promise(() => {});
    starts++; return gate.promise;
  };
  f.use(a); const pending = f.run('toggleTheater()');
  const again = f.run('toggleTheater()');
  const count = starts;
  f.use(b); gate.resolve('Theater mode on (Esc or Alt+T to leave)'); await Promise.all([pending, again]);
  assert.equal(count, 1);
  assert.equal(f.calls[0].id, 1);
  assert.equal(a.theater, true);
  assert.equal(b.theater, undefined);
  assert.equal(f.toasts.length, 0);
});
test('same URL reload cancels pending theater and leaves replacement document alone', async () => {
  const f = fixture(), a = f.tab(1), gate = deferred();
  a.view.executeJavaScript = () => gate.promise;
  f.use(a); const pending = f.run('toggleTheater()');
  a.view.dispatchEvent(new Event('did-navigate'));
  gate.resolve('Theater mode on (Esc or Alt+T to leave)'); await pending;
  assert.equal(f.calls.length, 0);
  assert.equal(a.theater, undefined);
});
test('remembered-video retries are cancelled on reload and use later slider values', async () => {
  const f = fixture(), a = f.tab(1); f.ctx.view = a.view;
  await f.run('applyVideoPref(view)');
  assert.equal(f.timers.size, 3);
  f.run('rememberVideoPref(view, { volume: 0.2 })');
  f.calls.length = 0;
  const first = f.timers.values().next().value;
  first();
  assert.match(f.calls[0].code, /"volume":0\.2/);
  a.view.dispatchEvent(new Event('did-navigate'));
  assert.equal(f.timers.size, 0);
});
test('short video skip never requests negative time', async () => {
  const f = fixture(); const a = f.tab(1); f.use(a);
  const v = Object.assign(playing(), { duration: 0.1, currentTime: 0 });
  const doc = rootNode([v]);
  f.sultan.videoRun = async (_id, _score, code) => ({ found: true, result: vm.runInNewContext(code, { document: doc }) });
  await f.run('skip(5)'); assert.equal(v.currentTime, 0);
});
test('mini-player uses playing embedded media, resumes only paused media', async () => {
  const s = source('ui-menu.js');
  const ctx = vm.createContext({
    document: { getElementById: () => ({}) }, el: () => ({}), window: {}
  });
  vm.runInContext(s.slice(0, s.indexOf('function drawMini()')), ctx);
  const v = playing(), audio = playing(0);
  const guest = { document: rootNode([], [{ shadowRoot: rootNode([v, audio]) }]), window: {} };
  const pauseScore = vm.runInContext('typeof MEDIA_SCORE === "function" ? MEDIA_SCORE(false) : "-1"', ctx);
  const pause = vm.runInContext('typeof MEDIA_TOGGLE === "function" ? MEDIA_TOGGLE(false) : MEDIA_TOGGLE', ctx);
  const resume = vm.runInContext('typeof MEDIA_TOGGLE === "function" ? MEDIA_TOGGLE(true) : MEDIA_TOGGLE', ctx);
  assert.equal(await vm.runInNewContext(pause, guest), 'paused');
  assert.equal(vm.runInNewContext(pauseScore, { document: rootNode([playing(), playing()]), window: {} }), 2);
  assert.equal(v.paused, true);
  assert.equal(audio.paused, true);
  assert.equal(await vm.runInNewContext(resume, guest), 'playing');
  assert.equal(v.paused, false);
  assert.equal(audio.paused, false);
});
