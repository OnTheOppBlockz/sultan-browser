// Run with node --test test/input-boundaries.js.
// Pure production helpers and simulated native boundaries. No network or user profile.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const bookmarks = require('../bookmarks');
const search = require('../search-engines');
const toolbar = require('../toolbar');
const { options } = require('../print-options');
const { locationController } = require('../download-actions');

test('JSON import preserves usable Unicode titles and ignores non-web entries', () => {
  const links = [
    { type: 'url', name: 'مرحبا\u00a0日本語', url: 'https://fixture.invalid/a' },
    { type: 'url', name: 'plain', url: 'http://fixture.invalid/b' },
    { type: 'url', name: 'duplicate', url: 'https://fixture.invalid/a' },
    { type: 'url', name: 'not a web link', url: 'data:text/plain,fixture' },
    { type: 'url', name: 'not a web link', url: 'javascript:void(0)' },
    { type: 'url', name: 'not a web link', url: 'file:///fixture.txt' },
    null, 4, { type: 'folder', children: 'not a list' },
  ];
  const raw = JSON.stringify({ roots: { a: { type: 'folder', name: 'Fixture', children: links } } });
  const result = bookmarks.merge([], bookmarks.read(raw), 'Imported');
  assert.equal(result.added, 2);
  assert.deepEqual(result.items.filter(x => x.url).map(x => x.title), ['مرحبا 日本語', 'plain']);
  assert.equal(bookmarks.merge(result.items, bookmarks.read(raw), 'Imported').added, 0);
});

test('bookmark import limits nesting and title size without partially replacing existing input', () => {
  const saved = [{ title: 'Existing', url: 'https://existing.invalid/' }];
  const item = { type: 'url', name: 'x'.repeat(10000), url: 'https://fixture.invalid/' };
  const clean = bookmarks.merge(saved, [item]);
  assert.equal(clean.items.at(-1).title.length, 200);
  let nested = item;
  for (let i = 0; i < 260; i++) nested = { type: 'folder', name: 'Folder ' + i, children: [nested] };
  assert.throws(() => bookmarks.merge(saved, [nested]), /nested too deeply/);
  assert.deepEqual(saved, [{ title: 'Existing', url: 'https://existing.invalid/' }]);
  for (const raw of ['{"roots":null}', '{"roots":[]}', '{"wrong":{}}', '{']) {
    assert.throws(() => bookmarks.read(raw), bookmarks.ImportError);
  }
});

test('download folder accepts only a native-selected directory and safe normal filenames', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-input-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const controller = locationController();
  const owner = {};
  const chooser = async () => ({ canceled: false, filePaths: [root] });
  assert.equal(await controller.change(owner, { folder: root }, chooser, () => true), null);
  assert.deepEqual(await controller.change(owner, 'choose', chooser, () => true), { folder: root, ask: true, available: true });
  assert.deepEqual(await controller.change(owner, 'automatic', chooser, () => true), { folder: root, ask: false, available: true });
  const calls = [];
  const item = { setSaveDialogOptions: v => calls.push(v), setSavePath: v => calls.push(v), once() {} };
  for (const name of ['', '../outside.txt', 'folder/file.txt', 'folder\\file.txt', 'CON.txt', 'trailing.txt ', 'bad\u0001.txt', 'hidden\u202emark.txt', '.hidden.txt']) {
    controller.apply(owner, item, name);
  }
  assert.deepEqual(calls, []);
  controller.apply(owner, item, '日本語.txt');
  assert.deepEqual(calls, [{ defaultPath: path.join(root, '日本語.txt') }, path.join(root, '日本語.txt')]);
  assert.deepEqual(await controller.change({}, 'read', chooser, () => true), { folder: '', ask: true, available: false });
});

test('search template keeps arbitrary query data in exactly one value', () => {
  const provider = search.custom('https://fixture.invalid/search?fixed=1&q=%s&last=2');
  const query = 'مرحبا & # = / ? \u0000 \u202e 日本語';
  const u = new URL(search.url(provider, query));
  assert.equal(u.origin, 'https://fixture.invalid');
  assert.equal(u.pathname, '/search');
  assert.equal(u.searchParams.get('q'), query.trim());
  assert.deepEqual([...u.searchParams.keys()], ['fixed', 'q', 'last']);
  for (const raw of [null, [], { q: '%s' }, 'https://fixture.invalid/?q=%s#frag',
    'https://fixture.invalid/?q=%s&x=%s', 'https://fixture.invalid/?q=%s\u0000',
    'https://fixture.invalid/?q=%s' + 'x'.repeat(2050), 'data:text/plain,%s']) {
    assert.equal(search.custom(raw), null);
  }
  assert.equal(search.shortcuts(Array.from({ length: 21 }, (_, i) => ({ key: 'key' + i, template: 'https://fixture.invalid/?q=%s' }))), null);
});

test('toolbar rejects mixed arrays, extra entries, duplicate ids and sparse slots', () => {
  for (const layout of [null, 'btn-home', {}, [toolbar.ids[0], {}], [toolbar.ids[0], toolbar.ids[0]],
    Array(toolbar.ids.length + 1).fill(toolbar.ids[0]), [toolbar.ids[0], , toolbar.ids[1]], ['__proto__']]) {
    assert.equal(toolbar.valid(layout), false);
  }
  assert.equal(toolbar.valid([...toolbar.ids].reverse()), true);
});

test('settings select recognized values and discard extra property names', () => {
  const src = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  function block(name, end) {
    const start = src.indexOf('\n' + name);
    const stop = src.indexOf(end, start);
    assert.ok(start >= 0 && stop > start, name);
    return src.slice(start, stop + end.length);
  }
  const clean = vm.runInNewContext([
    block('const BOOLEAN_SETTINGS =', '\n];'), block('const PAGE_FILTERS =', '\n};'),
    block('const SIDEBAR_ITEMS =', '];'), block('function sanitizeSettings(', '\n}'),
    'sanitizeSettings',
  ].join('\n'), { SultanSearch: search, dnsLookup: require('../dns-lookup'), toolbar, i18n: require('../i18n-core') });
  const raw = JSON.parse('{"__proto__":{"fixture":true},"constructor":"invalid","tabColumn":999999,"uiSoundVolume":-1,"adblock":"false","cornerStyle":"round","toolbarButtons":["btn-back","other"]}');
  assert.deepEqual(structuredClone(clean(raw)), { cornerStyle: 'round' });
  assert.equal(Object.prototype.fixture, undefined);
});

test('site hostname display uses parsed address, not title or embedded credentials', () => {
  const src = fs.readFileSync(path.join(__dirname, '../ui-sidebar.js'), 'utf8');
  const line = src.split('\n').find(s => s.startsWith('const hostOfTab ='));
  const hostOfTab = vm.runInNewContext(line + '\nhostOfTab', { URL, tabUrl: tab => tab.url });
  assert.equal(hostOfTab({ title: 'Other site', url: 'https://name@fixture.invalid/path' }), 'fixture.invalid');
  assert.equal(hostOfTab({ url: 'https://bücher.invalid/' }), 'xn--bcher-kva.invalid');
  for (const url of ['file:///fixture.txt', 'about:blank', 'data:text/plain,hi', 'not a URL']) {
    assert.equal(hostOfTab({ url }), '');
  }
});

test('print options accept localized ranges and discard unrelated options', () => {
  const opts = options({ pages: '٣،۱-۲，４', margin: '24', silent: true, deviceName: 'ignored' });
  assert.deepEqual(opts, { silent: false, printBackground: true,
    margins: { marginType: 'custom', top: 24, bottom: 24, left: 24, right: 24 },
    pageRanges: [{ from: 0, to: 3 }] });
  for (const pages of [[], 42, null, '1\u202e', '1\u0000', '10000', '2–1', '1,'.repeat(130)]) {
    assert.equal(options({ pages }), null);
  }
});
