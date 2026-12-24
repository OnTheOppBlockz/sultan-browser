// node --test test/bookmark-stress.js
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../bookmarks');

const folder = (name, children) => ({ type: 'folder', name, children });
const link = (name, url) => ({ type: 'url', name, url });
const read = nodes => model.read(JSON.stringify({ roots: { bookmark_bar: folder('Bar', nodes) } }));

test('10,000 nested links retain paths and order across duplicate imports and HTML export', () => {
  const sources = [], expected = [];
  for (let i = 0; i < 100; i++) {
    const rows = [], unique = [];
    for (let j = 0; j < 100; j++) {
      const url = 'https://example.test/' + i + '/' + j + '?a=1&b=2#part';
      const original = link('日本語 & <العربية> "Å" ' + j, url);
      rows.push(original, link('Duplicate', url.replace('example.test', 'EXAMPLE.TEST:443')));
      unique.push(original);
    }
    // Same leaf folder names under different parents must remain separate.
    const wrap = children => folder('Shelf ' + i, [folder('Reading', [folder('Saved', children)])]);
    if (i > 0) rows.push(link('Earlier shelf', 'https://example.test/0/0?a=1&b=2#part'));
    sources.push(wrap(rows));
    expected.push(wrap(unique));
  }
  const input = read(sources);
  const first = model.merge([], input, 'Imported');
  assert.equal(first.added, 10000);
  assert.equal(first.items.length, 10302);
  const repeat = model.merge(first.items, input, 'Importiert');
  assert.equal(repeat.added, 0);
  assert.equal(repeat.items, first.items);
  const exported = model.html(first.items, 'A & B');
  const parsed = model.read(exported);
  assert.deepEqual(parsed, [folder('Imported', [folder('Bar', expected)])]);
  const restored = model.merge([], parsed);
  assert.equal(restored.added, 10000);
  assert.equal(model.html(restored.items, 'A & B'), exported);
  assert.equal(model.merge(first.items, parsed, 'Imported').items, first.items);
});

test('excessive nesting rejects the full import without modifying saved links', () => {
  const original = [{ title: 'Existing', url: 'https://kept.test/' }];
  const before = structuredClone(original);
  let deep = link('Deep', 'https://deep.test/');
  for (let i = 0; i < 256; i++) deep = folder('Level ' + i, [deep]);
  const nodes = read([link('First', 'https://first.test/'), deep]);
  assert.throws(() => model.merge(original, nodes, 'Imported'), /nested too deeply/);
  assert.deepEqual(original, before);
});
