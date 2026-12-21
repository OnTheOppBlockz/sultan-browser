const assert = require('node:assert/strict');
const test = require('node:test');
const { ids, valid } = require('../toolbar');
const fs = require('node:fs');
const path = require('node:path');

test('only unique known toolbar IDs in an array are accepted', () => {
  for (const bad of [null, {}, false, 'btn-back', [1], ['btn-back', 'btn-back'], ['btn-settings'], Array(1)]) {
    assert.equal(valid(bad), false);
  }
  for (const good of [[], ids, [...ids].reverse(), ['btn-home']]) assert.equal(valid(good), true);
});

test('default order matches all toolbar buttons and packaging', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const bar = html.slice(html.indexOf('<div class="toolbar">'), html.indexOf('<div id="findbar"'));
  const buttons = [...bar.matchAll(/<button[^>]+id="([^"]+)"/g)].map(m => m[1]);
  // The site controls belong to the address field and must always remain available.
  assert.equal(buttons.filter(id => id === 'url-lock').length, 1);
  assert(!valid(['url-lock']));
  assert.deepEqual(buttons.filter(id => id !== 'url-lock'), ids);
  for (const name of ['toolbar.js', 'toolbar-ui.js']) assert(require('../package.json').build.files.includes(name));
});
