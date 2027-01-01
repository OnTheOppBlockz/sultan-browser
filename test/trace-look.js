// The Trace look: who gets it, once, and that its colours stay readable. Run: node test/trace-look.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load(stored) {
  const store = new Map(Object.entries(stored));
  const window = {};
  vm.runInNewContext(read('theme.js'), {
    window, document: { hidden: false, addEventListener() {}, documentElement: { toggleAttribute() {}, style: { setProperty() {} }, dataset: {} } },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  });
  const t = window.SultanTheme;
  return { t, name: t.ACCENTS[t.saved()].name, store };
}
let r = load({});
assert.equal(r.name, 'Trace'); assert.equal(r.t.traceLook(), true);
r = load({ 'sultan-theme': '0', 'sultan-shellTheme': 'dark' });
assert.equal(r.name, 'Trace', 'an updated Sultan starts on Trace'); assert.equal(r.t.traceLook(), true);
r = load({ 'sultan-theme': '4', 'sultan-shellTheme': 'light' });
assert.equal(r.name, 'Cyan', 'Light keeps its own colour'); assert.equal(r.t.traceLook(), false);
r = load({ 'sultan-trace': 'done', 'sultan-theme': '0', 'sultan-shellTheme': 'dark' });
assert.equal(r.name, 'Crimson', 'going back to the earlier look sticks'); assert.equal(r.t.traceLook(), false);
assert.equal(r.t.ACCENTS[r.t.CUSTOM_INDEX].name, 'Custom', 'saved colour numbers keep their meaning');

const css = read('trace.css');
const token = (n) => css.match(new RegExp('--' + n + ': (#[0-9a-f]{3,6});'))[1];
const lum = (h) => { h = h.length === 4 ? '#' + [...h.slice(1)].map((c) => c + c).join('') : h; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0); };
for (const name of ['text', 'muted', 'faint', 'sidebar-icon']) {
  const ratio = (lum(token(name)) + .05) / (lum(token('panel-2')) + .05);
  assert(ratio >= 4.5, name + ' is only ' + ratio.toFixed(2) + ':1');
}
assert.equal(token('ink'), '#000');
assert(read('index.html').indexOf('trace.css') > read('index.html').lastIndexOf('href="styles'));
assert(JSON.parse(read('package.json')).build.files.includes('trace.css'), 'trace.css is in the installer');
console.log('Trace look: all checks passed');
