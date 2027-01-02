// Run with node test/sounds.js. Deterministic focus and timing tests without speakers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'sounds.js'), 'utf8'));

function fixture() {
  let now = 10000;
  const storage = new Map();
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  const advance = ms => { now += ms; };
  function load(page, focused) {
    const window = new EventTarget();
    const starts = [];
    const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    class AudioContext {
      currentTime = 0; state = 'running'; addEventListener() {} resume() { return Promise.resolve(); }
      createGain() { return { gain: param(), connect: target => target, disconnect() {} }; }
      createOscillator() {
        return { frequency: param(), connect: target => target, disconnect() {}, start: at => starts.push(at), stop() {} };
      }
    }
    const document = { hasFocus: () => focused };
    script.runInNewContext({
      window, document, localStorage, AudioContext, location: { pathname: '/' + page },
      Date: { now: () => now }, performance: { now: () => now },
    });
    function focus() { focused = true; window.dispatchEvent(new Event('focus')); }
    return { sounds: window.SultanSounds, focus, starts };
  }
  return { load, advance };
}

for (const focused of [true, false]) {
  const { load, advance } = fixture();
  const ui = load('index.html', true);
  ui.sounds.queueLock(35);
  const lock = load('lock.html', focused);
  assert.equal(lock.starts.length, focused ? 2 : 0);
  advance(120);
  lock.focus();
  lock.focus();
  assert.equal(lock.starts.length, 2, 'one two-note cue after focus');
  assert.equal(load('lock.html', true).starts.length, 0, 'cue consumed once');
}

for (const [level, beforeLoad, beforeFocus] of [[0, 0, 10], [35, 5100, 0], [35, 4900, 110], [35, 0, 1500]]) {
  const { load, advance } = fixture();
  load('index.html', true).sounds.queueLock(level);
  advance(beforeLoad);
  const lock = load('lock.html', false);
  advance(beforeFocus);
  lock.focus();
  assert.equal(lock.starts.length, 0, 'muted or stale lock cues stay silent');
}

const { load, advance } = fixture();
const ui = load('index.html', true);
ui.sounds.play('hover', 0);
assert.equal(ui.starts.length, 0);
ui.sounds.play('hover', 35);
ui.sounds.play('hover', 35);
assert.equal(ui.starts.length, 1, 'hover is throttled');
advance(160);
ui.sounds.play('hover', 35);
assert.equal(ui.starts.length, 2);
for (const [loadDelay, focusDelay, expected] of [
  [0, 749, 2], [0, 751, 0], [4500, 499, 2], [4500, 501, 0],
]) {
  const f = fixture();
  f.load('index.html', true).sounds.queueLock(100);
  f.advance(loadDelay);
  const first = f.load('lock.html', false);
  const second = f.load('lock.html', true);
  f.advance(focusDelay);
  first.focus();
  first.focus();
  assert.equal(first.starts.length, expected, 'focus at ' + (loadDelay + focusDelay));
  assert.deepEqual(second.starts, [], 'waiting first window already consumed the cue');
}

// Drive the shipping idle check and registered panic callback. All Electron
// windows, persistence and timers are replaced by test doubles.
async function silentLock(reason) {
  const keys = new Map(), f = fixture();
  const ui = f.load('index.html', true);
  const noop = () => {};
  let lock, task, panic;
  const host = {
    exportSession: Symbol(), extensions: null, vaultKey: null, cleanMemory: noop, trail: { forget() {} }, asks: { forget: noop }, tabSleep: { forget: noop }, tabSaveTimer: null, dialSaveTimer: null, unsaved: false,
    settings: { idleMinutes: 1 }, webContents: { getAllWebContents: () => [] },
    powerMonitor: { getSystemIdleTime: () => 61 },
    globalShortcut: { unregisterAll: noop, register: (k, cb) => keys.set(k, cb) },
    validKey: () => false, LOCK_KEY: 'panic', BOSS_KEY: 'boss',
    mainWin: { isDestroyed: () => false, isFullScreen: () => false, hide: noop, destroy: noop },
    lockWin: null, createLockWindow() { lock = f.load('lock.html', false); },
    closeSignInWindows: noop, setTimeout: noop, clearTimeout: noop, spaces: { beginLockCollection: () => ({}), finishLockCollection: () => false, cancelSoon: noop, flushStorage: noop, keep: async () => {} }, crypto: { randomBytes: noop },
    app: { clearRecentDocuments: noop }, clearSultanClipboard: noop, applyOwnRules: noop, flushVideoPrefs: noop, mediaKeys: noop,
    rememberTabs(value) { panic = value; }, saveBounds: noop, applyIdentity: noop, wipeSession: noop,
    SultanSounds: ui.sounds, forgetAsks() {}, stopNote() {}, downloads: new Map(), awayDownloads: new Map(), mode: 'real',
  };
  for (const key of ['strictBypass','strictBlocked','httpAllowed','certAllowed','certSeen','keptPrograms','refusedPrograms','httpsUpgraded','dialPicTaken',
    'trCache','faviconCache']) host[key] = new Set();
  const body = name => {
    const start = main.indexOf(name);
    assert(start >= 0, name);
    return main.slice(start, main.indexOf('\n}', start) + 2);
  };
  const handlers = vm.runInNewContext([
    'let locking = null, lockGathering = false, lockPanic = false;', body('function lockNow('), body('async function lockOnce('), body('function idleShouldLock('),
    body('function idleCheck('), body('function registerGlobalKeys('),
    '({ lockNow, idleCheck, registerGlobalKeys })',
  ].join('\n'), host);
  host.lockNow = opts => (task = handlers.lockNow(opts));
  if (reason === 'panic') {
    handlers.registerGlobalKeys();
    keys.get('panic')();
  } else handlers.idleCheck();
  assert.equal(host.exportSession, null, reason + ' must invalidate exports before awaiting sign-ins');
  await task;
  assert.equal(panic, reason === 'panic');
  lock.focus();
  lock.focus();
  const fresh = f.load('index.html', true);
  fresh.sounds.play('unlock', 100);
  assert.deepEqual([...ui.starts, ...lock.starts, ...fresh.starts], [], reason);
}

// Evaluate the shipping notification gate in a controlled renderer state.
const renderer = require('./source')('renderer.js');
const state = {
  settings: { uiSounds: true, uiSoundVolume: 73 }, mode: 'real', bossOn: false,
  covered: false, focusLost: false, events: [],
  document: { body: { classList: { contains: name => name === 'covered' && state.covered } } },
  SultanSounds: { play: (kind, level) => state.events.push([kind, level]) },
};
vm.runInNewContext(renderer.slice(renderer.indexOf('function soundLevel()'), renderer.indexOf('function manualLock()')), state);
for (const [key, disabled, enabled] of [['focusLost', true, false],
  ['covered', true, false], ['bossOn', true, false], ['mode', 'decoy', 'real']]) {
  state.events.length = 0;
  state.sound('click');
  state[key] = disabled;
  state.sound('click');
  state.settings.uiSounds = false;
  state[key] = enabled;
  state.sound('click');
  state.settings.uiSounds = true;
  state.sound('click');
  assert.deepEqual(state.events, [['click', 73], ['click', 73]], key);
}
state.events.length = 0;
for (const patch of [{ covered:true, focusLost:true }, { covered:false },
  { mode:'decoy', focusLost:false }, { bossOn:true, mode:'real' }, { bossOn:false }]) {
  Object.assign(state, patch);
  state.sound('click');
}
assert.deepEqual(state.events, [['click', 73]], 'all suppression reasons must clear');
assert.doesNotMatch(renderer, /sound\(['"]unlock['"]\)/);

// Load just the same validation declarations as the settings test.
const main = require('./source')('main.js');
const declarations = [['const BOOLEAN_SETTINGS =', '\n];'],
  ['const PAGE_FILTERS =', '\n};'], ['const SIDEBAR_ITEMS =', '];'], ['function sanitizeSettings(', '\n}']];
const sanitize = vm.runInNewContext(declarations.map(([start, end]) => {
  const i = main.indexOf(start);
  return main.slice(i, main.indexOf(end, i) + end.length);
}).join('\n') + '\nsanitizeSettings', { SultanSearch: require('../search-engines'), dnsLookup: require('../dns-lookup'), toolbar: require('../toolbar'), i18n: require('../i18n-core') });
for (const level of [0, 100, -1, 101, Infinity, NaN, '35', null]) {
  const patch = sanitize({ uiSoundVolume: level });
  const valid = level === 0 || level === 100;
  assert.equal(Object.hasOwn(patch, 'uiSoundVolume'), valid);
  assert.equal(({ uiSoundVolume: 73, ...patch }).uiSoundVolume, valid ? level : 73);
}
Promise.all(['automatic','panic'].map(silentLock)).then(() => {
  console.log('PASS  lock boundaries, single consumption, silent paths, suppression transitions, volume and hover');
}).catch(error => { console.error(error); process.exitCode = 1; });
