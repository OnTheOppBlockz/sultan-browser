// node test/theme-state.js
// Run without Electron or Chromium: isolate the shared theme's persisted state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../theme.js'), 'utf8');

function themeWith(initial) {
  const values = new Map(Object.entries(initial));
  const css = new Map();
  const context = {
    window: {},
    document: { documentElement: { style: { setProperty: (key, value) => css.set(key, value) } } },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    },
  };
  vm.runInNewContext(source, context);
  return { theme: context.window.SultanTheme, values, css };
}

for (const value of ['Infinity', '-Infinity', '1.5', '-2.2', 'NaN', 'garbage', '', '9007199254740992']) {
  const { theme, css } = themeWith({ 'sultan-theme': value });
  assert.equal(theme.saved(), 0, 'malformed index ' + value);
  assert.equal(css.get('--accent'), theme.ACCENTS[0].color);
}
const { theme, values } = themeWith({ 'sultan-theme': '8', 'sultan-theme-custom': '#ABCDEF' });
assert.equal(theme.CUSTOM_INDEX, 8);
assert.equal(theme.saved(), 8);
assert.equal(theme.ACCENTS[8].color, '#abcdef');
for (let index = 0; index < theme.ACCENTS.length; index++) {
  theme.save(index);
  assert.equal(theme.saved(), index);
}
assert.equal(theme.clamp(-1), theme.ACCENTS.length - 1);
assert.equal(theme.clamp(theme.ACCENTS.length), 0);
for (const value of [Infinity, NaN, 2.5, '1.5', null, [], {}, Symbol('bad')]) {
  assert.equal(theme.clamp(value), 0);
}
theme.save(Infinity);
assert.equal(values.get('sultan-theme'), '0');
for (const value of [null, 123, ['#123456'], { toString: () => '#123456' }, '#xyzxyz']) {
  assert.equal(theme.setCustom(value), false);
  assert.equal(theme.ACCENTS[8].color, '#abcdef');
}
assert(theme.setCustom('#123456'));
assert.equal(values.get('sultan-theme-custom'), '#123456');
assert.equal(themeWith(Object.fromEntries(values)).theme.ACCENTS[8].color, '#123456');
console.log('PASS invalid saved index recovery, 13 stable accent indices and custom color persistence');
