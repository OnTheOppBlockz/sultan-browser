'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.join(__dirname, '..');
const key = 'List full: {count} queued';
assert(key.length <= 'Waiting for space: {count}'.length);
const src = fs.readFileSync(path.join(root, 'i18n-src/en.txt'), 'utf8').trimEnd().split(/\r?\n/);
assert.equal(src[993], key);
assert(!src.includes('Waiting for space: {count}'));
const ui = fs.readFileSync(path.join(root, 'ui-settings.js'), 'utf8');
assert(ui.includes("T('" + key + "')"));
for (const code of CODES) {
  const dict = code === 'en-US' ? {} : require('../i18n/' + code + '.json');
  const label = makeTranslator(dict)(key);
  assert.equal((label.match(/\{count\}/g) || []).length, 1, code);
  assert(!label.replace('{count}', '12').includes('{count}'), code);
}
console.log('PASS full-list status and placeholder in 55 languages');
