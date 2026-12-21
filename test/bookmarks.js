// Run with node test/bookmarks.js. All input and output stay in memory.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../bookmarks');
const { CODES } = require('../i18n-core');

const old = { title: 'Old', url: 'https://EXAMPLE.com', pic: 'preserve' };
const json = JSON.stringify({ roots: {
  bookmark_bar: { type: 'folder', name: 'Bar', children: [
    { type: 'url', name: 'Same', url: 'https://example.com/' },
    { type: 'folder', name: 'Research', children: [
      { type: 'url', name: 'A & "B" <C>', url: 'https://one.test/?x=1&y=two' },
      { type: 'url', name: 'Again', url: 'https://one.test/?x=1&y=two' },
      { type: 'url', name: 'No', url: 'data:text/plain,no' },
    ] },
  ] },
  other: { type: 'folder', name: 'Other', children: [{ type: 'url', name: 'Two', url: 'http://two.test' }] },
} });
const html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p><DT><H3>Notes &amp; links</H3><DL><p>' +
  "<DT><a add_date=1 href='https://a.test?q=1&amp;b=2'>A &#x26; <b>B</b></a>" +
  '<DT><A HREF=https://b.test>مرحبا</A></DL><p><DT><A HREF="http://two.test/">Two</A></DL>';
const imported = model.merge([old], model.read('\ufeff' + json), 'Imported');
assert.equal(imported.added, 2);
assert.equal(imported.items[0], old);
assert.equal(model.merge(imported.items, model.read(json), 'Imported').items, imported.items);
const second = model.merge(imported.items, model.read(html), 'Importiert');
assert.equal(second.root, imported.root);
assert.equal(second.added, 2);
const tree = model.tree(second.items);
assert.equal(tree[1].children[0].children[0].children[0].name, 'A & "B" <C>');
assert.equal(tree[1].children[2].name, 'Notes & links');
assert.equal(tree[1].children[2].children[0].name, 'A & B');
assert.equal(tree[1].children[2].children[0].url, 'https://a.test/?q=1&b=2');
assert.equal(tree[1].children[2].children[1].name, 'مرحبا');
const out = model.html(second.items, 'Bookmarks');
assert(out.includes('A &amp; &quot;B&quot; &lt;C&gt;'));
assert(!out.includes('preserve'));
const roundTrip = model.merge([], model.read(out), 'Imported');
assert.equal(roundTrip.added, 5);
assert.equal(model.tree(roundTrip.items)[0].children[1].children[2].children[1].name, 'مرحبا');
assert.equal(model.merge([], model.tree(second.items)).added, 5);
assert.throws(() => model.read('{bad'));
const items = model.change([old], { op: 'folder', title: 'One' });
const id = items[1].id;
const nested = model.change(items, { op: 'folder', title: 'Two', folderId: id });
assert.equal(model.change(nested, { op: 'edit', target: id, title: 'Loop', folderId: nested[2].id }), null);
assert.equal(model.change(items, { op: 'order', order: [id, id] }), null);
assert.equal(model.change(items, { op: 'order', order: [id, old.url] })[1], old);
const moved = model.change(nested, { op: 'edit', target: old.url, title: 'Moved', url: 'https://new.test', folderId: id });
assert.equal(moved[0].pic, undefined);
assert.equal(model.change(moved, { op: 'delete', target: id }).filter(f => !f.folderId).length, 2);
assert.equal(model.change(second.items, { op: 'edit', target: old.url, title: 'Duplicate', url: 'http://two.test' }), null);

// Unterminated headings, anchors and attributes must not consume good siblings.
const broken = 'stray text<DL><DT><H3>Исследования<DL>unrelated' +
  '<DT><A HREF="https://first.test">أهلاً<DT><A HREF="broken>discard' +
  '<DT><A data-bad href=https://second.test>東京<DT><a>No URL</a>' +
  '<dt><a href="javascript:void(0)">bad scheme</a><dt><a href="https://third.test">Привет</dl></DL>';
const salvage = model.merge([], model.read(broken), 'Imported');
assert.deepEqual(salvage.items.filter(f => f.url).map(f => f.title), ['أهلاً', '東京', 'Привет']);
assert.equal(model.tree(salvage.items)[0].children[0].name, 'Исследования');
assert.equal(model.tree(salvage.items)[0].children[0].children.length, 3);
assert.equal(model.merge([], model.read('<dl><a href="not a link">bad</a></dl>'), 'Imported').items.length, 0);

// Build the same deep hierarchy through local edits, HTML and browser JSON.
const names = ['Москва', 'أبحاث', '資料', 'Книги', 'المكتبة', '東京'];
const leaf = { title: 'Книга · كتاب · 本', url: 'https://unicode.test/' };
let local = [leaf], parentId = '';
for (const title of names) {
  local = model.change(local, { op: 'folder', title, folderId: parentId });
  parentId = local.at(-1).id;
}
local = model.change(local, { op: 'edit', target: leaf.url, ...leaf, folderId: parentId });
const nestedJSON = names.reduceRight((node, name) => ({ type: 'folder', name, children: [node] }),
  { type: 'url', name: leaf.title, url: leaf.url });
assert.deepEqual(model.tree(local), model.tree(model.merge([], model.read(JSON.stringify({ roots: { other: nestedJSON } }))).items));
const deepRoundTrip = model.merge([], model.read(model.html(local, 'Bookmarks')));
assert.deepEqual(model.tree(deepRoundTrip.items), model.tree(local));
assert.equal(model.change(local, { op:'edit', target:local[1].id, title:'Cycle', folderId:parentId }), null);

// Preserve the exact Netscape output, including sibling order and CRLF.
assert.equal(model.html([
  { type:'folder', id:'f', title:'A & B' },
  { title:'Inside', url:'https://one.test/', folderId:'f' },
  { title:'Outside', url:'https://two.test/' },
], 'Links'), [
  '<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
  '<TITLE>Links</TITLE>', '<H1>Links</H1>', '<DL><p>', '<DT><H3>A &amp; B</H3>', '<DL><p>',
  '<DT><A HREF="https://one.test/">Inside</A>', '</DL><p>',
  '<DT><A HREF="https://two.test/">Outside</A>', '</DL><p>', '',
].join('\r\n'));

// Export may see an existing tree deeper than the import merge limit.
// Check the full path after parsing, without recursively comparing objects.
function checkDeepExport() {
  const depth = 50000;
  const items = Array.from({ length:depth }, (_, i) => ({
    type:'folder', id:String(i+1), title:'Folder ' + i, folderId:i ? String(i) : '',
  }));
  items.push({ ...leaf, folderId:String(depth) });
  const exported = model.html(items, 'Bookmarks');
  let level = model.read(exported);
  for (let i = 0; i < depth; i++) {
    assert.equal(level.length, 1);
    assert.equal(level[0].name, 'Folder ' + i);
    level = level[0].children;
  }
  assert.deepEqual(level, [{ type:'url', name:leaf.title, url:leaf.url }]);
}
checkDeepExport();

// Delete both generations, in either order. The original order survives.
for (const sequence of [['c','b'], ['b','c']]) {
  const links = Array.from({ length: 3 }, (_, i) => ({ title: String(i), url: 'https://test.example/' + i, folderId: 'c' }));
  let state = ['a','b','c'].map((id,i) => ({ type:'folder', title:id, id, folderId:['','a','b'][i] })).concat(links);
  for (const target of sequence) state = model.change(state, { op:'delete', target });
  assert.deepEqual(state.slice(1), links.map(link => ({ ...link, folderId:'a' })));
}

const ordered = Array.from({ length: 15 }, (_, i) => ({ title:'Kept ' + i, url:'https://kept.test/' + i }));
const custom = model.change(ordered, { op:'order', order:ordered.map(x => x.url).reverse() });
const mixed = model.merge(custom, model.read(json), 'Imported');
assert.deepEqual(mixed.items.slice(0, custom.length), custom);
assert.deepEqual(mixed.items.filter(x => x.url).slice(0, 12), custom.slice(0, 12));
assert.equal(mixed.items[custom.length].id, mixed.root);
const again = model.merge(mixed.items, model.read('<h3>Elsewhere</h3><dl><a href="https://KEPT.test/7">Changed title</a>' +
  '<a href="https://two.test/new">New</a><a href="https://kept.test/7">Changed again</a></dl>'), 'Imported');
assert.equal(again.added, 1);
assert.deepEqual(again.items.slice(0, mixed.items.length), mixed.items);
assert.equal(again.items.filter(f => f.url === 'https://kept.test/7').length, 1);

// Removing the automatic root is a durable choice, including after reload.
const lifted = model.change(imported.items, { op: 'delete', target: imported.root });
assert.equal(model.merge(lifted, model.read(json), 'Imported').items, lifted);
const renewed = model.merge(JSON.parse(JSON.stringify(lifted)), model.read(html), 'Importiert');
assert.equal(renewed.added, 2);
assert.equal(renewed.root, '');
assert(!renewed.items.some(f => f.imported || f.id === imported.root || f.folderId === imported.root));
assert.equal(model.merge(renewed.items, model.read(html), 'Imported').items, renewed.items);
assert(!model.html(renewed.items, 'Bookmarks').includes('importToRoot'));

// Emptying the folder before deleting it must not recreate it on the next
// import. The choice belongs only to that collection, never a new profile.
const one = [{ type:'url', name:'Page', url:'https://one.test/' }];
const first = model.merge([], one, 'Imported');
const emptyFolder = model.change(first.items, { op:'delete', target:one[0].url });
const emptyList = model.change(emptyFolder, { op:'delete', target:first.root });
assert.deepEqual(emptyList, []);
const refilled = model.merge(emptyList, one, 'Imported');
assert.equal(refilled.root, '');
assert.equal(refilled.added, 1);
assert.equal(refilled.items[0].importToRoot, true);
const newFolder = model.change(emptyList, { op:'folder', title:'Mine' });
assert.equal(model.merge(newFolder, one, 'Imported').root, '');
assert(model.merge([], one, 'Imported').root);
const emptiedAgain = model.change(refilled.items, { op:'delete', target:one[0].url });
assert.equal(model.merge(emptiedAgain, one, 'Imported').root, '');

for (const lang of CODES.filter(code => code !== 'en-US')) {
  const dict = require('../i18n/' + lang + '.json');
  const errors = ["That isn't a bookmarks file.", 'That file is damaged.'];
  for (const key of ['Bookmarks bar', 'Folder', 'New folder', 'Imported', 'Export bookmarks',
    'This address is already saved.', 'Delete the folder and keep its contents?', ...errors]) assert(dict[key]?.trim(), lang + ' ' + key);
  const messages = [...errors, 'That file couldn’t be read.'].map(key => dict[key] || key);
  assert.equal(new Set(messages).size, 3, lang + ' distinct import errors');
}

// Exercise the actual bookmark IPC handlers with stand-ins for native dialogs
// and the existing save call. No vault, passwords or browser profile needed.
async function handlers() {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const code = source.slice(source.indexOf("ipcMain.handle('vault:add'"), source.indexOf("ipcMain.handle('vault:rename'"));
  const actions = {};
  let bytes = Buffer.byteLength(json), reads = 0, content = json;
  let saved, file, writes = 0, fail = false, cancel = false, regular = true, readError = false;
  const sandbox = {
    URL, path, process: { env: {} }, mode: 'real', mainWin: {}, fromUI: e => e === 'UI',
    T: text => text, vaultKey: true, vaultBroken: false, require: () => model,
    favorites: Array.from({ length: 205 }, (_, i) => ({ title: 'Title', url: 'https://old.test/' + i })),
    ipcMain: { handle: (name, fn) => { actions[name] = fn; } },
    dialog: {
      showOpenDialog: async () => ({ canceled: cancel, filePaths: ['Bookmarks'] }),
      showSaveDialog: async () => ({ canceled: cancel, filePath: 'bookmarks.html' }),
    },
    fs: { promises: {
      stat: async () => ({ isFile: () => regular, size: bytes }),
      readFile: async () => { reads++; if (readError) throw Error('Read failed'); return content; },
      writeFile: async (_, content) => { file = content; },
    } },
    saveVault: () => { if (fail) throw new Error('test'); saved = sandbox.favorites; writes++; },
  };
  vm.runInNewContext(code, sandbox);
  const result = await actions['bookmarks:import']('UI', 'file');
  assert.equal(result.added, 3);
  assert.equal(saved.filter(f => f.url).length, 208);
  await actions['bookmarks:import']('UI', 'file');
  assert.equal(writes, 1);
  actions['vault:add']('UI', { title: 'New', url: 'https://new.test' });
  assert.equal(saved.filter(f => f.url).length, 209);
  assert.equal(saved.filter(f => f.imported).length, 1);
  assert((await actions['bookmarks:export']('UI')).ok);
  assert.equal(model.merge([], model.read(file), 'Imported').added, 209);
  fail = true;
  assert(actions['bookmarks:change']('UI', { op: 'delete', target: result.root }).error);
  assert.equal(sandbox.favorites, saved);
  cancel = true;
  assert((await actions['bookmarks:export']('UI')).cancelled);
  assert((await actions['bookmarks:import']('UI', 'file')).cancelled);
  cancel = false;
  assert((await actions['bookmarks:export']('page')).error);
  sandbox.mode = 'decoy';
  assert((await actions['bookmarks:import']('UI', 'file')).error);
  assert((await actions['bookmarks:export']('UI')).error);
  assert(actions['bookmarks:change']('UI', { op: 'folder', title: 'No' }).error);
  assert.equal(writes, 2);
  sandbox.mode = 'real';
  fail = false;
  const limit = 64 * 1024 * 1024;
  const payload = '<DL><DT><a href="https://boundary.test/">東京</a></DL>';
  bytes = limit - 1;
  content = ' '.repeat(bytes - Buffer.byteLength(payload)) + payload;
  assert.equal(Buffer.byteLength(content), bytes);
  assert.equal((await actions['bookmarks:import']('UI', 'file')).added, 1);
  const boundary = sandbox.favorites;
  content = '';
  const count = reads;
  bytes = limit + 1;
  const over = await actions['bookmarks:import']('UI', 'file');
  assert.equal(over.error, 'That file couldn’t be read.');
  assert.equal(reads, count, 'reject before opening an oversized file');
  assert.equal(sandbox.favorites, boundary);
  assert.equal(writes, 3);
  assert.throws(() => model.read(' '.repeat(limit + 1)), /64 MiB/);

  // Distinguish file access, format and corruption at the actual IPC boundary.
  const attempt = async text => {
    content = text;
    bytes = Buffer.byteLength(text);
    return actions['bookmarks:import']('UI', 'file');
  };
  regular = false;
  assert.equal((await attempt(json)).error, over.error);
  regular = true;
  readError = true;
  const io = await attempt(json);
  readError = false;
  assert.equal(io.error, over.error);
  const wrong = await attempt('{"foo":1}');
  const corrupt = await attempt('{bad'.padEnd(64));
  assert.equal(wrong.error, "That isn't a bookmarks file.");
  assert.equal(corrupt.error, 'That file is damaged.');
  assert.equal(new Set([io.error, wrong.error, corrupt.error]).size, 3);
  for (const text of ['plain notes', '[]', '<html><body>Unrelated document</body></html>']) {
    assert.equal((await attempt(text)).error, wrong.error);
  }
  for (const text of ['{"roots":null}', '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<A HREF="https://partial.test/">Unfinished', '<H3>Unfinished',
    '<DL><DT><A HREF="https://broken.test', '<dl><a href="missing>bad</a></dl>',
    '<DL><DT><A HREF="https://partial.test/">Visible</A><DT><H3>Unfinished',
    '<DL><DT><A HREF="https://partial.test/">Visible</A></DL><DT']) {
    assert.equal((await attempt(text)).error, corrupt.error, text);
  }
  const empty = await attempt('<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p></DL><p>');
  assert(empty.ok && empty.added === 0);
  assert.equal(sandbox.favorites, boundary);
  assert.equal(writes, 3, 'no partial writes for rejected imports or empty exports');
  assert.equal((await attempt(broken)).added, 3, 'recover useful links around a broken row');
  console.log('PASS  bookmark model, 50,000 levels, file errors, 55 languages and simulated IPC');
}
handlers().catch(err => { console.error(err); process.exitCode = 1; });
