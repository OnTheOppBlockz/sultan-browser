// Source-level regression for the local Light pages (no app dependencies).
// Run: node test/light-look.js. Native screenshots and input still need Electron.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const start = read('start.js');
const error = read('error.js');
const section = (file, first, last) => {
  const a = file.indexOf(first), b = file.indexOf(last, a);
  assert(a >= 0 && b > a, 'source section exists: ' + first);
  return file.slice(a, b);
};
const element = { toggleAttribute() {}, dataset: {}, style: { setProperty() {} } };
const document = { addEventListener() {}, documentElement: element };
const sandbox = vm.createContext({ document, ctx: { fillRect() {} }, w: 10, h: 10 });
vm.runInContext(section(start, 'function applyLook(', 'let wallpaper =') + '\nthis.apply = applyLook;', sandbox);
sandbox.apply({ look: 'light', w: 'none' });
assert.equal(element.dataset.look, 'light', 'the real start look dispatcher must preserve Light');
vm.runInContext(section(start, 'const lightGround =', '// 30 frames a second') +
  '\nthis.paint = PAINT;', sandbox);
for (const look of ['light', 'dark', 'trace', 'unknown']) {
  for (const w of ['none', 'grid', 'particles', 'rain', 'aurora', 'orbit', 'weave', 'dunes', 'mine']) {
    const actual = sandbox.apply({ look, w, corners: 'round', density: 'compact' });
    assert.equal(element.dataset.look, look === 'unknown' ? '' : look);
    assert.equal(element.dataset.corners, 'round');
    assert.equal(element.dataset.density, 'compact');
    assert.equal(actual, ['orbit','weave','dunes','mine'].includes(w) ? 'none' : w);
    assert.equal(element.dataset.pattern, ['orbit','weave','dunes'].includes(w) ? w : '');
    sandbox.paint.none();
    assert.equal(sandbox.ctx.fillStyle, look === 'light' ? '#edf1f8' : look === 'trace' ? '#000' : '#0b0a0f');
  }
  element.dataset = {};
  vm.runInNewContext(section(error, 'const params =', 'const MESSAGES ='), {
    document, URLSearchParams, window: { addEventListener() {}, matchMedia: () => ({ matches: false }) }, location: { search: '?look=' + look + '&calm=1' },
  });
  assert.equal(element.dataset.look || '', look === 'unknown' ? '' : look);
  assert.equal(element.dataset.calm, '');
}
const page = read('start.html');
for (const pattern of ['orbit', 'weave', 'dunes']) assert(page.includes(':root[data-look=light][data-pattern=' + pattern + ']'));
assert(page.includes(':root[data-look=light] input'));
assert(read('error.html').includes(':root[data-look=light] body'));
const shell = read('trace.css');
assert(shell.includes('html[data-shell-theme=light] body:not(.plain)'));
assert(shell.includes('html[data-shell-theme=light] body:not(.plain) :is(#findbar'));
assert(shell.includes('html[data-shell-theme=light] body:not(.plain) #modal'));
assert(start.includes('next !== wallpaper || lookChanged'), 'live theme change must repaint even with unchanged wallpaper or motion off');
console.log('PASS: look forwarding, all wallpaper selections, no-wallpaper paint, error look and calm forwarding, theme-scoped styles, live repaint guard');
