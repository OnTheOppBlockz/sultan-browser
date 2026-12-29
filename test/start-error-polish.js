// Lightweight regression of the local page entrance policy, wrapping and error actions.
// Run with node; Electron visual coverage remains a separate manual check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const start = read('start.js');
const startHtml = read('start.html');
const error = read('error.js');
const errorHtml = read('error.html');
const decoy = read('start-decoy.html');

function eventTarget() {
  const events = {};
  return {
    addEventListener(name, fn) { (events[name] ||= []).push(fn); },
    emit(name, detail = {}) { for (const fn of events[name] || []) fn(detail); }
  };
}
function motionEnv(reduced) {
  const root = { toggleAttribute() {}, dataset: {}, style: { setProperty() {} }, classList: { toggle() {} } };
  const main = Object.assign(eventTarget(), { querySelector: () => null });
  const preference = { ...eventTarget(), matches: reduced };
  return {
    root, main, preference,
    document: { addEventListener() {}, documentElement: root, querySelector: name => name === 'main' ? main : null },
    window: { addEventListener() {}, matchMedia: () => preference },
    hasEntry: () => Object.hasOwn(root.dataset, 'entryMotion'),
    finish() { main.emit('animationend', { target: main, animationName: 'page-arrive' }); main.emit('animationend', { target: { parentElement: main }, animationName: 'page-arrive' }); },
    changeOS(matches) { preference.matches = matches; preference.emit('change', { matches }); }
  };
}
function startMotion(mode, reduced) {
  const e = motionEnv(reduced);
  // Exercise the actual boot and preference-change code, without a canvas or Electron.
  const begin = start.indexOf('const motionPreference =');
  const end = start.indexOf('const css =', begin);
  assert(begin >= 0 && end > begin);
  const scope = vm.createContext({ ...e, data: { motion: mode }, dialMotion: new Set(), kick() {} });
  scope.syncWallpaper = () => {};
  vm.runInContext(start.slice(begin, end), scope);
  e.setMotion = value => vm.runInContext('data.motion = ' + JSON.stringify(value) + '; updateMotion()', scope);
  return e;
}
for (const mode of ['full', 'reduced', 'off']) {
  for (const os of [false, true]) {
    const e = startMotion(mode, os);
    assert.equal(e.hasEntry(), mode === 'full' && !os);
    e.changeOS(true);
    assert(!e.hasEntry());
    e.changeOS(false);
    e.setMotion('full');
    assert(!e.hasEntry(), 'a live preference update must not replay the entrance');
  }
}
{
  const e = startMotion('full', false);
  e.main.emit('animationend', { target: {}, animationName: 'page-arrive' });
  assert(e.hasEntry(), 'a descendant animation does not consume the entrance');
  e.finish();
  assert(!e.hasEntry());
  e.setMotion('full');
  assert(!e.hasEntry());
}

function errorPage({ calm = false, reduced = false, code = -105, target = 'https://example.test/', cert = false, allow = false } = {}) {
  const e = motionEnv(reduced);
  const elements = {};
  const actions = [];
  const node = () => ({
    ...eventTarget(), textContent: '', hidden: false, classList: { add() {} },
    cloneNode() { return { ...node(), id: this.id, hidden: this.hidden, textContent: this.textContent }; },
    replaceWith(other) { elements[this.id] = other; actions[actions.indexOf(this)] = other; },
    before(other) { elements[other.id] = other; actions.splice(actions.indexOf(this), 0, other); },
    after(other) { elements[other.id] = other; actions.splice(actions.indexOf(this) + 1, 0, other); }
  });
  for (const name of ['title', 'detail', 'url', 'code', 'retry']) elements[name] = { ...node(), id: name };
  actions.push(elements.retry);
  Object.assign(e.document, { getElementById: name => elements[name], createElement: node });
  const calls = [];
  e.window.sultanPage = { cert: (url, confirm) => { if (confirm) calls.push(['cert', url]); return cert; },
    allowHttp: url => { calls.push(['http', url]); return allow; } };
  const params = new URLSearchParams({ c: code, u: target });
  if (calm) params.set('calm', '1');
  const location = { search: '?' + params, href: 'file:///error.html' };
  const history = { length: 1, back() { throw Error('unexpected history back'); } };
  vm.runInNewContext(error, { ...e, URLSearchParams, location, history });
  return { ...e, elements, actions, calls, location };
}
for (const calm of [false, true]) {
  for (const reduced of [false, true]) {
    const e = errorPage({ calm, reduced });
    assert.equal(e.hasEntry(), !calm && !reduced);
    e.changeOS(true);
    assert(!e.hasEntry());
    e.changeOS(false);
    assert(!e.hasEntry());
  }
}
{
  const e = errorPage();
  assert(e.hasEntry());
  e.finish();
  assert(!e.hasEntry());
  e.elements.retry.emit('click');
  assert.equal(e.location.href, 'https://example.test/');
}
{
  const target = 'http://example.test/';
  const e = errorPage({ code: 3001, target });
  assert.deepEqual(e.actions.map(x => x.id), ['back', 'retry']);
  e.elements.retry.emit('click');
  assert.deepEqual(e.calls, [['http', target]]);
  assert.equal(e.location.href, 'file:///error.html', 'denied insecure navigation stays blocked');
  e.elements.back.emit('click');
  assert.equal(e.location.href, 'about:blank');
  const yes = errorPage({ code: 3001, target, allow: true });
  yes.elements.retry.emit('click');
  assert.equal(yes.location.href, target);
}
{
  const e = errorPage({ code: 2002 });
  assert.deepEqual(e.actions.map(x => x.id), ['back', 'retry']);
  assert.equal(e.elements.retry.textContent, 'Open anyway');
  const invalid = errorPage({ target: 'file:///not-allowed' });
  assert(invalid.elements.retry.hidden);
}

// Static layout and stylesheet invariants: actual dimensions, focus visibility and animation
// need the native renderer; these checks catch reintroducing the fixed/physical properties.
for (const source of [startHtml, errorHtml]) {
  assert.match(source, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(source, /\[data-entry-motion\][^\n]* main(?: > :is\([^)]*\))? \{ animation: page-arrive 200ms ease-out; \}/);
  const keyframes = source.match(/@keyframes page-arrive \{[^\n]+/)[0];
  assert.match(keyframes, /opacity: \.86; transform: translateY\(6px\)/);
  assert(/data-look~=trace\][^\n]*animation: breathe [^;\n]*infinite alternate/.test(source), 'the violet light keeps breathing in Trace');
  assert.match(source, /@media \(forced-colors: active\)/);
  assert.match(source, /outline: 2px solid Highlight/);
}
assert.match(startHtml, /padding-left: 3\.25rem/);
assert.match(startHtml, /left: 1\.1875rem/);
assert.match(startHtml, /-webkit-line-clamp: 2/);
assert.match(startHtml, /overflow-wrap: anywhere/);
assert.match(startHtml, /grid-template-columns: repeat\(auto-fit/);
assert.match(start, /label\.dir = 'auto'/);
assert.match(errorHtml, /\.actions \{ display: flex; flex-wrap: wrap/);
assert.match(errorHtml, /id="url" dir="ltr"/);
assert.match(errorHtml, /<div class="actions"><button id="retry">/);
assert.match(decoy, /min-height: 100vh/);
assert.match(decoy, /min-block-size: 3rem/);
assert(!/Sultan|data-look|animation:|@keyframes/i.test(decoy), 'decoy must stay neutral and static');
console.log('PASS start/error entrance gates, one-shot preference changes, error action behavior, and static layout/decoy invariants');
