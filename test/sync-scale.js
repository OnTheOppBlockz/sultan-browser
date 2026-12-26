'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../sync');
const { performance } = require('node:perf_hooks');
const key = Buffer.alloc(20, 42);
const now = 1760000000000;
const empty = () => ({ favorites: [], logins: [], watchLater: [] });
function lists() {
  const favorites = [], logins = [];
  for (let i = 0; i < 5000; i++) {
    favorites.push({ type: 'folder', id: 'folder-' + i, title: 'Folder ' + i, folderId: i ? 'folder-' + (i - 1) : '' });
    logins.push({ origin: 'https://login' + i + '.example.invalid', username: 'test', password: 'synthetic-' + i, updated: now });
  }
  for (let i = 0; i < 15000; i++) favorites.push({ url: 'https://favorite' + i + '.example.invalid/', title: 'Favorite ' + i, folderId: 'folder-' + (i % 5000) });
  return { favorites, logins, watchLater: [] };
}
test('three PCs converge with 5,000 logins and 20,000 favorites', t => {
  const start = performance.now(), data = lists();
  const pc = Array.from({length: 3}, (_, i) => sync.stamp({}, {
    favorites: data.favorites.filter((_, n) => n % 3 === i),
    logins: data.logins.filter((_, n) => n % 3 === i), watchLater: [],
  }, now));
  const files = pc.map(s => sync.seal(key, s));
  const snapshots = files.map(b => sync.open(key, b));
  for (let i=0; i<3; i++) {
    const merged = sync.mergePeers(pc[i], snapshots.filter((_, j) => j !== i), false);
    const out = sync.apply(merged, empty());
    assert.equal(out.favorites.length, 20000);
    assert.equal(out.logins.length, 5000);
    assert.equal(out.favorites.find(x => x.id === 'folder-4999').folderId, 'folder-4998');
    assert.equal(out.deferred.length, 0);
    pc[i] = merged;
  }
  assert.deepEqual(pc[0], pc[1]);
  assert.deepEqual(pc[1], pc[2]);
  const full = sync.seal(key, pc[0]);
  assert.deepEqual(sync.open(key, full), pc[0]);
  t.diagnostic('elapsed ms: ' + Math.round(performance.now()-start) + '; combined file bytes: ' + full.length + '; heap used bytes: ' + process.memoryUsage().heapUsed + '; rss bytes: ' + process.memoryUsage().rss);
});
test('folder repair retains list-order semantics for missing parents, cycles, and local duplicate IDs', () => {
  const f = (id, folderId) => ({ type:'folder', id, folderId, title:id });
  const fixtures = [
    [f('a','b'), f('b','c'), f('c','a'), f('d','b')],
    [f('a','missing'), f('b','a'), f('c','b')],
    [f('a',''), f('b','a'), { url:'https://example.invalid/', title:'duplicate id', id:'a', folderId:'b' }],
    [f('a',''), f('a','b'), f('b','a')],
  ];
  let seed = 0x3725ac16;
  const rand = n => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % n; };
  const ids = ['a','b','c','d','missing',''];
  for (let i=0; i<500; i++) {
    const rows = Array.from({length: 8}, (_, j) => j % 3 === 0
      ? {url:'https://example.invalid/' + j, id: ids[rand(5)], folderId:ids[rand(6)]}
      : f(ids[rand(4)], ids[rand(6)]));
    fixtures.push(rows);
  }
  for (const favorites of fixtures) {
    const copies = favorites.map(x=>({...x})), folders = new Map(copies.filter(x=>x.type==='folder').map(x=>[x.id,x]));
    for (const x of copies) {
      const seen = new Set([x.id]);
      for(let at=x.folderId; at; at=folders.get(at).folderId) {
        if(seen.has(at)||!folders.has(at)){ x.folderId=''; break; }
        seen.add(at);
      }
    }
    assert.deepEqual(sync.apply({}, {...empty(), favorites}).favorites, copies);
  }
});
