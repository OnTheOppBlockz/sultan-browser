// Fixed-seed, in-process reader regression. No browser, network, real user data,
// external files, or native operations. Inputs are small synthetic examples.
'use strict';
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const filters = require('../filter-lists');
const sites = require('../site-lists');
const bookmarks = require('../bookmarks');
const { parseCsv } = require('../login-import');
const sync = require('../sync');
const { cleanSet } = require('../saved-tabs');
const { eligibleImage } = require('../download-actions');
const search = require('../search-engines');
const math = require('../local-math');

const SEED = 0x316a5701, TOTAL = 10000;
let rng = SEED;
const next = () => { rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5; return rng >>> 0; };
const choose = a => a[next() % a.length];
const token = () => 'sample' + next().toString(36);
const caption = () => choose(['Meeting notes', 'Küche', '学校', 'Résumé', 'رحلة', 'A, B', 'Two "quotes"']) + ' ' + token();
const host = () => token() + '.example.test';
const url = () => 'https://' + host() + '/' + token();
const quote = s => '"' + s.replace(/"/g, '""') + '"';
const empty = () => ({ favorites: [], logins: [], watchLater: [], ownRules: [], ownLists: [], savedTabs: [] });

// Exercise the actual post-decryption merge function in a test-only module
// context. The unrelated Electron registrations and background modules are
// inert; no password checks, real vault, filesystem persistence or IPC invoked.
function backupMerger() {
  const file = require.resolve('../backup-sync');
  const source = fs.readFileSync(file, 'utf8');
  const marker = 'return { startExtensions, syncSoon, syncNow };';
  assert.equal(source.split(marker).length, 2, 'Backup module interface changed: update this adapter');
  const localRequire = createRequire(file), mod = { exports: {} };
  vm.runInNewContext(source.replace(marker, 'return { mergeBackup };'), {
    module: mod, require(id) {
      if (id === 'electron') return { app: {}, dialog: {}, ipcMain: { handle() {}, on() {} } };
      if (id === './extension-host' || id === './folder-sync') return () => ({});
      return localRequire(id);
    }, Buffer, URL, process: { env: {} }, __dirname: path.dirname(file)
  });
  return mod.exports({ isWebUrl: value => typeof value === 'string' && /^https?:\/\//i.test(value) && URL.canParse(value),
    cleanAutofill: () => null, AF_ADDRESS: [] }).mergeBackup;
}
const mergeBackup = backupMerger();
const group = {
  'filter rules'() {
    const h = host(), rule = '||' + h + '^';
    const result = filters.rules(['! fixture', rule, rule, ' ', '  ' + rule + ' ']);
    assert.ok(result.includes(rule));
    assert.equal(result.filter(s => s === rule).length, 1);
    assert.ok(result.every(s => typeof s === 'string' && s.length <= 2000));
    assert.deepEqual(filters.rules('  \n\n'), []);
  },
  'hosts and domain lists'() {
    const h = host(), other = host();
    assert.equal(filters.wholeSite(choose(['', '0.0.0.0 ', '127.0.0.1 ']) + h), '||' + h + '^');
    const list = sites.build(['# sample\n' + h.toUpperCase() + '\n' + other + '\n\n']);
    assert.ok(list.every((v, i) => Number.isSafeInteger(v) && (!i || v >= list[i - 1])));
    assert.ok(sites.has(list, h));
    assert.ok(sites.has(list, 'www.' + other));
    assert.equal(sites.build(['# comment\n\n']).length, 0);
  },
  'bookmark files'() {
    const u = url(), name = caption();
    const text = JSON.stringify({ roots: { bookmark_bar: { type: 'folder', name: ' ', children: [
      { type: 'url', name, url: u }, { type: 'url', name, url: u }
    ] } } });
    const parsed = bookmarks.read(text), merged = bookmarks.merge([], parsed);
    assert.equal(merged.added, 1);
    assert.equal(merged.items[0].url, u);
    assert.equal(bookmarks.merge(merged.items, parsed).added, 0);
    // An ordinary unrecognized file is reported as an expected import error.
    assert.throws(() => bookmarks.read(choose(['notes ' + token(), '{', '{"other": []}'])), bookmarks.ImportError);
  },
  'password CSV'() {
    const u = url(), user = caption(), password = caption(), delimiter = choose([',', ';', '\t']);
    const line = [u, user, password].map(quote).join(delimiter);
    const text = ['url','username','password'].join(delimiter) + '\r\n' + line + '\r\n';
    const result = parseCsv(choose([text, '\ufeff' + text, Buffer.from(text)]));
    assert.deepEqual(result, delimiter === '\t' ? [] : [['url','username','password'], [u, user, password]]); // TSV is not a supported CSV layout.
    assert.deepEqual(parseCsv('unrecognized,table\na,b'), []);
    assert.throws(() => parseCsv('url,username,password\n"unfinished'), /Invalid password CSV/);
  },
  'backup restore contents'() {
    const u = url(), title = caption(), initial = { ...empty(), videoPrefs: {}, autofill: { addresses: [], cards: [] },
      sidePanels: [], pinnedTabs: [], workspaces: [] };
    const data = { watchLater: [{ url: u, title, added: 12 }], pinnedTabs: [{ url: u, title }],
      sidePanels: [{ url: u, title }, null], ownLists: [url(), '', 'not a URL'] };
    const first = mergeBackup(data, initial);
    assert.equal(first.added.watchLater, 1);
    assert.equal(initial.watchLater[0].url, u);
    assert.equal(initial.pinnedTabs[0].url, u);
    assert.equal(initial.sidePanels[0].url, u);
    mergeBackup(data, initial);
    assert.equal(initial.watchLater.length, 1);
    assert.equal(initial.pinnedTabs.length, 1);
    assert.equal(initial.sidePanels.length, 1);
  },
  'sync contents'() {
    const u = url(), v = url(), a = empty(), b = empty();
    a.favorites.push({ url: u, title: caption() }); b.favorites.push({ url: v, title: caption() }, null, {});
    const state = sync.stamp({}, a, 1000), peer = sync.stamp({}, b, 1001);
    const decoded = sync.open('fixture-only', sync.seal('fixture-only', peer));
    const joined = sync.apply(sync.merge(state, decoded, true), a);
    assert.deepEqual(joined.favorites.map(f => f.url).sort(), [u, v].sort());
  },
  'saved tab sets'() {
    const list = Array.from({ length: 1 + next() % 6 }, () => ({ url: url(), title: caption() }));
    const name = '  ' + caption() + '  ';
    const got = cleanSet({ name, at: 123, tabs: list });
    assert.ok(got && got.name.length <= 60);
    assert.equal(got.tabs.length, list.length);
    assert.deepEqual(got.tabs.map(t => t.url), list.map(t => t.url));
    assert.equal(cleanSet({ name, tabs: [] }), null);
    assert.equal(cleanSet(choose([null, {}, { name, tabs: null }])), null);
  },
  'web addresses'() {
    const u = url();
    assert.equal(bookmarks.address(u), new URL(u).href);
    assert.equal(bookmarks.address('Not a web address ' + caption()), '');
    const lists = filters.addresses([u, u, ' ', 'not a URL']);
    assert.deepEqual(lists, [u]);
  },
  'download names'() {
    const base = caption(), ext = choose(['.png', '.PNG', '.jpeg', '.jpg', '.txt']);
    const name = base + ext, type = ext.toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    const item = { getURL: url, getMimeType: () => type, getFilename: () => name, getSavePath: () => '/fixture/' + name };
    assert.equal(eligibleImage(item), ext !== '.txt');
    assert.equal(eligibleImage({ ...item, getSavePath: () => '' }), false);
  },
  'search shortcuts'() {
    const h = host(), key = token(), template = 'https://' + h + '/?q=%s', query = caption();
    const list = search.shortcuts([{ key: key.toUpperCase(), template }]);
    assert.equal(list[0].key, key);
    const result = search.shortcut({ siteSearch: list }, '@' + key + ' ' + query);
    const target = new URL(search.url(result.provider, result.query));
    assert.equal(target.host, h);
    assert.equal(target.searchParams.get('q'), query.trim());
    assert.equal(search.shortcut({ siteSearch: list }, '@' + key), null);
    assert.equal(search.shortcuts([list[0], list[0]]), null);
  },
  'calculator'() {
    const a = next() % 1000, b = 1 + next() % 1000, c = next() % 50;
    const input = choose([['=' + a + '+' + b + '*' + c, a + b * c], ['=(' + a + '+' + b + ')*' + c, (a + b) * c], ['=' + a + '-' + b, a - b]]);
    assert.equal(math.solve(input[0]), String(input[1]));
    assert.equal(math.solve('=' + a + '+'), null);
    assert.equal(math.solve('ordinary text'), undefined);
  }
};

const keys = Object.keys(group), times = Object.fromEntries(keys.map(k => [k, []]));
let failed = 0, slow = 0, printed = 0;
for (let i = 0; i < TOTAL; i++) {
  const k = keys[i % keys.length], begin = performance.now();
  try { group[k](); }
  catch (err) {
    failed++;
    // Report only group and ordinal here, never generated records or raw input.
    if (printed++ < 10) console.error('Reader assertion:', k, 'case', i, err.name);
  }
  const elapsed = performance.now() - begin;
  if (elapsed > 200) slow++;
  times[k].push(elapsed);
}
console.log('Seed', SEED.toString(16), 'cases', TOTAL);
for (const k of keys) {
  const t = times[k].sort((a,b) => a-b);
  console.log(k, t.length, 'p95 ms', t[Math.floor(.95*t.length)].toFixed(3), 'max ms', t.at(-1).toFixed(3));
}
console.log('Assertions failed:', failed, 'cases >200ms:', slow);
assert.equal(failed, 0, 'reader regression(s)');
assert.equal(slow, 0, 'reader cases longer than 200 ms');
