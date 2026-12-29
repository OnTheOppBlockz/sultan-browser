// Not run in the real app. Actual parser, bookmark model and IPC handlers,
// with synthetic files in a temporary directory and a mocked Electron boundary.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const model = require('../bookmarks');
const { parseCsv } = require('../login-import');
const link = (name, url) => ({ type: 'url', name, url });
const folder = (name, children = []) => ({ type: 'folder', name, children });

test('named empty folders, repeats, broken rows, overlong labels and intact URLs', () => {
  const local = [{ url: 'https://old.invalid/', title: 'Untouched' }];
  const nodes = [folder('Empty'), folder('Empty'), folder('Nested', [folder('Child')]),
    link('Old alternative', local[0].url), link('New', 'https://new.invalid/a?q=1'),
    link('Repeat', 'https://new.invalid/a?q=1'), link('Invalid', 'javascript:void(0)'),
    link('x'.repeat(201), 'https://long.invalid/'), folder('y'.repeat(201), [link('Rescued', 'https://rescued.invalid/')])];
  const r = model.merge(local, nodes, 'Imported');
  assert.deepEqual(r.summary, { added: 2, foldersAdded: 4, same: 0, different: 2, invalid: 3 });
  assert.equal(r.items[0], local[0]);
  assert.equal(r.items.filter(x => x.title === 'Empty').length, 2);
  assert(r.items.some(x => x.url === 'https://rescued.invalid/'));
  assert.equal(model.merge(r.items, nodes, 'Imported').items, r.items);
  const empty = model.merge([], model.read('<dl><dt><h3>Empty</h3><dl></dl></dl>'), 'Imported');
  assert.equal(empty.summary.foldersAdded, 1);
  assert.equal(empty.added, 0);
  assert.equal(model.merge([], model.read('<dl></dl>'), 'Imported').items.length, 0);
  const broken = model.merge([], model.read('<dl><a>Missing URL</a><a href="https://good.invalid/">Good</a></dl>'), 'Imported');
  assert.equal(broken.summary.invalid, 1);
  assert.equal(broken.added, 1);
  const overlong = model.merge([], model.read('<dl><a href="https://long.invalid/">' + 'a'.repeat(1500) + '</a></dl>'), 'Imported');
  assert.equal(overlong.summary.invalid, 1);
  assert.equal(overlong.items.length, 0);
});
test('CSV preserves fields and marks unrepresented data without altering row shape', () => {
  const rows = parseCsv('url,username,password,note,OTPAuth\nhttps://a.invalid/,u," x ",note,otp\nhttps://b.invalid/,v,p,,');
  assert.deepEqual(rows[1], ['https://a.invalid/', 'u', ' x ']);
  assert.equal(rows[1].hasExtra, true);
  assert.equal(rows[2].hasExtra, false);
  assert.equal(rows.skipped, 0);
  const bw = parseCsv('type,login_uri,login_username,login_password,login_totp\nnote,,,,\nlogin,https://a.invalid/,u,p,otp');
  assert.equal(bw.skipped, 1);
  assert(bw[1].hasExtra);
});

test('IPC: counts, one left per affected row, no partial write, no deletion offer for partial imports', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-351-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'synthetic.csv'), handlers = {};
  let chosen = file, fail = false, cancel = false, onPick = () => {}, writes = 0;
  const ctx = { mode: 'real', unlocked: Symbol(), vaultKey: Buffer.alloc(32, 1), vaultBroken: false,
    fromUI: e => e === 'UI', T: s => s, favorites: [], logins: [],
    loginsAllowed(e) { return this.fromUI(e) && this.mode === 'real' && !!this.unlocked && !!this.vaultKey; },
    saveVault() { if (fail) throw Error('disk full'); writes++; } };
  const electron = { ipcMain: { handle: (name, fn) => handlers[name] = fn }, dialog: {
    showOpenDialog: async () => { onPick(); return { canceled: cancel, filePaths: [chosen] }; }
  } };
  const loader = name => name === 'electron' ? electron : name.startsWith('.') ? require(path.join(__dirname, '..', name)) : require(name);
  new Function('module', 'require', 'process', fs.readFileSync(path.join(__dirname, '..', 'saved-logins.js'), 'utf8'))(
    { set exports(fn) { fn(ctx); } }, loader, { env: {} });
  const put = data => fs.writeFileSync(chosen, data);
  const run = () => handlers['logins:import']('UI');
  const del = () => handlers['logins:delete-csv']('UI');
  const header = 'url,username,password,note\n';
  put(header + 'https://a.invalid/,u,p,\nhttps://a.invalid/,u,different,note\nhttps://b.invalid/,v,pass,note\nhttps://c.invalid/,' + 'u'.repeat(201) + ',p,\nhttps://d.invalid/,v,' + 'p'.repeat(501) + ',\nhttps://e.invalid/,v,p,\ninvalid,v,p,note\nhttps://a.invalid/,u,p,');
  const r = await run();
  assert.equal(r.added, 3);
  assert.equal(r.left, 5);
  assert.equal(writes, 1);
  assert.equal(del(), false);
  assert(fs.existsSync(file));
  assert.equal(ctx.logins[0].password, 'p');
  put(header + 'https://a.invalid/,u,p,');
  assert.equal((await run()).left, 0);
  assert.equal(del(), true);
  assert(!fs.existsSync(file));
  put(header + 'https://a.invalid/,u,p,');
  assert.equal((await run()).left, 0);
  put('not a CSV');
  assert((await run()).error);
  assert.equal(del(), false);
  const previous = ctx.logins;
  put(header + 'https://f.invalid/,v,new,');
  fail = true;
  assert((await run()).error);
  assert.equal(ctx.logins, previous);
  assert.equal(del(), false);
  fail = false;
  onPick = () => { ctx.unlocked = Symbol(); };
  assert((await run()).error);
  onPick = () => {};
  assert.equal(ctx.logins, previous);
  ctx.mode = 'decoy';
  assert((await run()).error);
  assert.equal(del(), false);
  ctx.mode = 'real';
  chosen = path.join(dir, 'synthetic.html');
  put('<dl><h3>Empty</h3><dl></dl><a href="https://new.invalid/">Good</a><a>Missing</a></dl>');
  const bm = await handlers['bookmarks:import']('UI', 'file');
  assert(bm.ok);
  assert.equal(bm.summary.foldersAdded, 1);
  assert.equal(bm.summary.added, 1);
  assert.equal(bm.summary.invalid, 1);
  const saved = ctx.favorites;
  assert.equal((await handlers['bookmarks:import']('UI', 'file')).summary.same, 2);
  assert.equal(ctx.favorites, saved);
  put('<dl><h3>New empty</h3><dl></dl></dl>');
  fail = true;
  assert((await handlers['bookmarks:import']('UI', 'file')).error);
  assert.equal(ctx.favorites, saved);
  fail = false;
  onPick = () => { ctx.unlocked = Symbol(); };
  assert((await handlers['bookmarks:import']('UI', 'file')).cancelled);
  assert.equal(ctx.favorites, saved);
});
