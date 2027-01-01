// Dark shell source contract. Run: node test/dark-look.js [path-to-tree].
// Native screenshots/focus checks still need the Electron app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = require('./source')('styles.css');
const start = css.indexOf('/* Dark shares the surface hierarchy');
const finish = css.indexOf('/* Shell only.', start);
assert(start >= 0 && finish > start, 'Dark has its own surface rules');
const section = css.slice(start, finish);
const scope = 'html[data-shell-theme=dark] body:not(.plain)';
for (const match of section.matchAll(/(?:^|\n)\s*(html[^\{]+)\{/g)) {
  assert(match[1].startsWith(scope), 'every Dark selector must exclude the decoy');
}
for (const selector of ['.drawer', '.quick', '.webpanel', '.sidesetup', '.gxmenu', '#modal .card', '.suggest',
  '#site-info', '#tabsearch', '#tabpreview', '.palette', '.snapshot', '#toast:not(:empty)',
  '#findbar', '#savebar', '#nagbar', '#updatebar', '#hangbar', '#permbar']) assert(section.includes(selector), selector);
assert(section.includes('background-color: var(--panel)'));
assert(section.includes('rgba(var(--accent-rgb), .26)'));
assert(section.includes('outline-color: var(--accent-text)'));
assert(section.includes('@media (forced-colors: active)'));
assert(section.includes('outline: 1px solid CanvasText'));
assert(!/(?:^|[;{]\s*)(?:animation|transition|transform|filter):/.test(section), 'no new motion or geometry');
assert(!/#aura/.test(section), 'no change to Trace-only aura');
// Real theme helper must provide usable contrast even for black/white custom accents.
const vars = {};
const sandbox = { document: { hidden: false, addEventListener() {}, documentElement: { toggleAttribute() {}, style: { setProperty: (k,v) => { vars[k] = v; }}}},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: {} };
vm.runInNewContext(read('theme.js'), sandbox);
const theme = sandbox.window.SultanTheme;
const lum = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255)
  .map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
  .reduce((n,v,i) => n + v * [.2126,.7152,.0722][i], 0);
for (const color of ['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#8b5cf6']) {
  assert(theme.setCustom(color));
  theme.apply(theme.ACCENTS[theme.CUSTOM_INDEX]);
  assert.equal(vars['--accent'], color);
  assert((lum(vars['--accent-text'])+.05)/(lum('#16131c')+.05) >= 4.5, 'Dark accent text contrast: '+color);
}
const startScript = read('start.js');
const first = startScript.indexOf('function applyLook('), last = startScript.indexOf('let wallpaper =', first);
assert(first >= 0 && last > first);
const doc = { addEventListener() {}, documentElement: { toggleAttribute(name, on) { if (name === 'data-calm' && on) this.dataset.calm = ''; }, dataset: {}, style: { setProperty() {} } } };
const look = vm.createContext({ document: doc });
vm.runInContext(startScript.slice(first, last)+'\nthis.apply = applyLook;', look);
assert.equal(look.apply({ look: 'dark', w: 'particles' }), 'particles');
assert.equal(doc.documentElement.dataset.look, 'dark');
const error = read('error.js');
vm.runInNewContext(error.slice(0,error.indexOf('const MESSAGES =')), { document: doc, URLSearchParams, window: { addEventListener() {}, matchMedia: () => ({ matches: false }) }, location:{search:'?look=dark&calm=1'} });
assert.equal(doc.documentElement.dataset.look, 'dark');
assert.equal(doc.documentElement.dataset.calm, '');
assert(read('start.html').includes(':root[data-look=dark] .tile:not(.pic) .card'));
assert(read('error.html').includes('color-mix(in srgb, var(--accent) 18%, #16131c)'));
console.log('PASS: Dark-only surfaces and bars, no decoy or added motion, forced colours, six custom accent contrast cases, local dark look forwarding');
