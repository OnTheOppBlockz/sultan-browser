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
      currentTime = 0;
      createGain() { return { gain: param(), connect: target => target }; }
      createOscillator() {
        return { frequency: param(), connect: target => target, start: at => starts.push(at), stop() {} };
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
console.log('PASS  manual lock timing, stale cues, silence and hover throttling');
