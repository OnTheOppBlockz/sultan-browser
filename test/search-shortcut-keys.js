const assert = require('node:assert/strict');
const S = require('../search-engines');
const template = 'https://example.test/search?q=%s';
for (const key of ['a\u034f', 'a\ufe0f', '\u115f', '\ufeffa', 'a\ufeff', 'a\u200d']) {
  assert.equal(S.shortcuts([{ key, template }]), null, JSON.stringify(key));
}
for (const key of ['café', '中文', 'عَرَبِيّ', 'ＡＢＣ', 'site_1']) {
  assert.ok(S.shortcuts([{ key, template }]), key);
}
assert.equal(S.keyOf(' ＡＢＣ '), 'abc');
assert.equal(S.shortcuts([{ key: 'ABC', template }, { key: 'abc', template }]), null);
const settings = { siteSearch: [{ key: 'abc', template }] };
assert.equal(S.shortcut(settings, '@abc hello\ufe0f').query, 'hello\ufe0f');
assert.equal(S.shortcut(settings, '@a\u034fbc hello'), null);
assert.equal(S.shortcut(settings, '@@abc hello').query, '@abc hello');
console.log('PASS: invisible keys, international keys, normalization, collision and query preservation');
