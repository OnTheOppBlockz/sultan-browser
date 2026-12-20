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

for (const lang of CODES.filter(code => code !== 'en-US')) {
  const dict = require('../i18n/' + lang + '.json');
  for (const key of ['Bookmarks bar', 'Folder', 'New folder', 'Imported', 'Export bookmarks',
    'This address is already saved.', 'Delete the folder and keep its contents?']) assert(dict[key]?.trim(), lang + ' ' + key);
}

// Exercise the actual bookmark IPC handlers with stand-ins for native dialogs
// and the existing save call. No vault, passwords or browser profile needed.
async function handlers() {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const code = source.slice(source.indexOf("ipcMain.handle('vault:add'"), source.indexOf("ipcMain.handle('vault:rename'"));
  const actions = {};
  let saved, file, writes = 0, fail = false, cancel = false;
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
      stat: async () => ({ isFile: () => true, size: json.length }),
      readFile: async () => json, writeFile: async (_, content) => { file = content; },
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
  console.log('PASS  bookmark model, file round trips, 55 languages and simulated IPC');
}
handlers().catch(err => { console.error(err); process.exitCode = 1; });
