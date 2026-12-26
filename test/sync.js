// node --test test/sync.js
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../sync');

let clock = 1000;
const pc = (favorites = [], logins = [], watchLater = []) => ({ lists: { favorites, logins, watchLater }, state: {} });
// One round for one PC: note own changes, read the others, update the lists
function round(me, ...others) {
  const joining = !Object.keys(me.state).length;
  me.state = sync.stamp(me.state, me.lists, ++clock);
  for (const other of others) if (other.file) me.state = sync.merge(me.state, sync.open('code', other.file), joining);
  me.lists = sync.apply(me.state, me.lists);
  me.file = sync.seal('code', me.state);
}
const link = (n, folderId = '') => ({ title: n, url: 'https://' + n + '.test/', folderId });
const dir = (id, folderId = '') => ({ type: 'folder', id, title: id, folderId });
const login = (password, updated) => ({ origin: 'https://a.test', username: 'jo', password, updated });
const urls = p => p.lists.favorites.filter(f => f.url).map(f => f.title).sort().join();

test('two PCs join without losing anything, then follow each other', () => {
  const a = pc([dir('work'), link('one', 'work')], [login('new', 900)]), b = pc([link('two')], [login('old', 500)], [{ title: 'v', url: 'https://v.test/', added: 5 }]);
  round(a); round(b, a); round(a, b);
  assert.equal(urls(a), 'one,two'); assert.equal(urls(b), 'one,two');
  assert.equal(a.lists.logins[0].password, 'new'); assert.equal(b.lists.logins[0].password, 'new');
  assert.equal(a.lists.watchLater.length, 1);
  a.lists.favorites = a.lists.favorites.filter(f => f.title !== 'one');
  round(a, b); round(b, a);
  assert.equal(urls(b), 'two', 'a deletion arrives');
  round(a, b); assert.equal(urls(a), 'two', 'and does not come back');
});

test('changes made on both PCs at the same time all survive, and a stale file changes nothing', () => {
  const a = pc([link('one')]), b = pc();
  round(a); round(b, a);
  const old = { file: a.file };
  a.lists.favorites.push(link('fromA')); b.lists.favorites.push(link('fromB'));
  round(a, b); round(b, a); round(a, b);
  assert.equal(urls(a), 'fromA,fromB,one'); assert.equal(urls(b), urls(a));
  b.lists.favorites = b.lists.favorites.filter(f => f.title !== 'one');
  round(b, old); assert.equal(urls(b), 'fromA,fromB');
});

test('the same password changed on two PCs: the one changed later wins on both, even if the other PC was offline', () => {
  const login = (password, updated) => ({ origin: 'https://shop.test', username: 'jo', password, updated });
  for (const [first, second] of [['older', 'newer'], ['zzz', 'aaa']]) for (const offline of [false, true]) {
    let a = sync.stamp({}, { favorites: [], watchLater: [], logins: [login('start', 1000)] }, 2000), b = { ...a };
    const la = { favorites: [], watchLater: [], logins: [login(first, 5000)] }, lb = { favorites: [], watchLater: [], logins: [login(second, 6000)] };
    b = sync.stamp(b, lb, 6100); a = sync.stamp(a, la, offline ? 90000 : 5100); // offline: it syncs long after the other one
    const both = [sync.merge(a, b, false), sync.merge(b, a, false)];
    assert.deepEqual(both.map((s, i) => sync.apply(s, i ? lb : la).logins.map((l) => l.password)), [[second], [second]]);
  }
});

test('a PC that joins keeps entries another PC deleted earlier', () => {
  const a = pc([link('one'), link('two')]); round(a);
  a.lists.favorites.pop(); round(a);
  const c = pc([link('two')]); round(c, a); round(a, c);
  assert.equal(urls(c), 'one,two'); assert.equal(urls(a), 'one,two');
});

test('folders that end up inside each other or without a parent stay reachable', () => {
  const a = pc([dir('x'), dir('y'), dir('z')]), b = pc(); round(a); round(b, a);
  a.lists.favorites[0].folderId = 'y'; b.lists.favorites[1].folderId = 'x';
  a.lists.favorites.pop(); b.lists.favorites.push(link('in-z', 'z'));
  for (let i = 0; i < 4; i++) { round(a, b); round(b, a); }
  for (const p of [a, b]) {
    const folders = new Map(p.lists.favorites.filter(f => f.id).map(f => [f.id, f]));
    for (let f of p.lists.favorites) for (let i = 0; f.folderId; i++) { assert.ok(i < 5); f = folders.get(f.folderId); assert.ok(f); }
  }
  assert.deepEqual(a.lists.favorites.map(f => f.id + f.folderId).sort(), b.lists.favorites.map(f => f.id + f.folderId).sort());
});

test('thumbnails stay local, bad entries are ignored, wrong codes and changed files are refused', () => {
  const a = pc([{ ...link('one'), pic: 'data:x' }]); round(a);
  assert.equal(a.lists.favorites[0].pic, 'data:x');
  assert.ok(!JSON.stringify(sync.open('code', a.file)).includes('data:x'));
  const before = JSON.stringify(a.state);
  assert.equal(JSON.stringify(sync.merge(a.state, { 'b:javascript:1': [9e9, { url: 'javascript:1' }], 'b:https://x.test/': [9e9, link('y')], 'l:q': [9e9, 5], 'z:1': [9e9, null], 'b:n': 'x' })), before);
  assert.throws(() => sync.open('other', a.file));
  a.file[a.file.length - 1] ^= 1;
  assert.throws(() => sync.open('code', a.file));
});

test('own ad-block rules and lists follow, also when one is taken out, and bad ones from a file do not', () => {
  const a = pc(), b = pc(); a.lists.ownRules = ['||ad.test^', 'x.test##.promo']; a.lists.ownLists = ['https://l.test/a.txt']; b.lists.ownRules = ['||b.test^'];
  round(a); round(b, a); round(a, b);
  assert.deepEqual([...a.lists.ownRules].sort(), ['x.test##.promo', '||ad.test^', '||b.test^']); assert.deepEqual([...b.lists.ownRules].sort(), [...a.lists.ownRules].sort());
  assert.deepEqual(b.lists.ownLists, ['https://l.test/a.txt']);
  b.lists.ownRules = b.lists.ownRules.filter((r) => r !== '||ad.test^'); round(b, a); round(a, b);
  assert.ok(!a.lists.ownRules.includes('||ad.test^'));
  const state = sync.merge({}, { 'f:http://l.test/a.txt': [9, { url: 'http://l.test/a.txt' }], 'r:x##+js(rpnt, a)': [9, { line: 'x##+js(rpnt, a)' }] }, false);
  assert.deepEqual(state, {});
});
