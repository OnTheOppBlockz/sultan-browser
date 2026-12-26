'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const SultanSearch = require('../search-engines');
const text = fs.readFileSync(path.join(__dirname, '../ui-address-bar.js'), 'utf8');
const code = text.slice(text.indexOf('function siteShortcut('), text.indexOf('// The menu and palette')) + '\n' + text.slice(text.indexOf('function buildSuggestions('), text.indexOf('const KIND_LABEL'));
const provider = SultanSearch.selected({});
function fixture(favorites, history = [], tabs = []) {
  const ctx = vm.createContext({ URL, mode:'real', settings:{}, SultanSearch, engine:()=>provider, START_PAGE:'about:blank', calculationRow:()=>null,
    favorites, history, tabs, activeId:-1, tabUrl:t=>t.url, knownTabUrl:t=>t.url, watchLater:[], dismissedSuggestions:new Set() });
  vm.runInContext(code, ctx);
  return input => ctx.buildSuggestions(input);
}
test('decomposed exact title outranks prefix and substring matches', () => {
  const rows = fixture([{title:'Café notes',url:'https://prefix.fixture.invalid/'},{title:'A Café guide',url:'https://substring.fixture.invalid/'},{title:'Cafe\u0301',url:'https://exact.fixture.invalid/'}])('Café');
  assert.equal(rows[1].url,'https://exact.fixture.invalid/');
  assert.equal(rows[1].label,'Cafe\u0301');
  assert.equal(rows[2].url,'https://prefix.fixture.invalid/');
});
test('decomposed query matches composed bookmark and preserves original query encoding', () => {
  const query = 'Cafe\u0301';
  const rows = fixture([{title:'Café',url:'https://exact.fixture.invalid/'}])(query);
  assert.equal(rows[0].url,provider.q + encodeURIComponent(query));
  assert.equal(rows[1].label,'Café');
  assert.equal(rows[1].url,'https://exact.fixture.invalid/');
});
test('canonical equivalents rank consistently across tabs and history', () => {
  const rows = fixture([], [{title:'Cafe\u0301',url:'https://history.fixture.invalid/'}], [{id:1,title:'CAFE\u0301',url:'https://tab.fixture.invalid/'}])('café');
  assert.equal(rows[1].kind,'tab');
  assert.equal(rows[2].kind,'hist');
});
