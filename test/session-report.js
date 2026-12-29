// node --test test/session-report.js
// Run the production report and save decisions without opening a user profile.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = require('./source')('main.js');

function block(start, end) {
  const pos = source.indexOf(start);
  const stop = source.indexOf(end, pos);
  assert(pos >= 0 && stop > pos, start);
  return source.slice(pos, stop + end.length);
}

function snapshot(list, { enabled = true, panic = false } = {}) {
  const context = {
    ipcMain: { on(name, fn) { assert.equal(name, 'tabs:report'); context.report = fn; } },
    fromUI: () => true, mode: 'real', settings: { restoreTabs: enabled },
    reducedStart: false, unsaved: false, vaultKey: true, saveVault() {}, openTabs: [], lastTabs: [],
    process: { env: {} }, TABS_KEPT: 40, TAB_SAVE_MS: 0, tabSaveTimer: null, setTimeout() { return 1; }, // a small limit keeps the lists short
    savedGroup: require('../tab-restore').savedGroup,
  };
  vm.runInNewContext([
    block('const isWebUrl =', ';'),
    block("ipcMain.on('tabs:report'", '\n});'),
    block('function rememberTabs(', '\n}'),
  ].join('\n'), context);
  context.report({}, list);
  context.rememberTabs(panic);
  return structuredClone(context.lastTabs);
}

const tabs = n => Array.from({ length: n }, (_, i) => ({ url: 'https://example.test/' + i }));
const urls = list => list.map(t => t.url);

test('pins use their own storage and do not displace any of 40 regular tabs', () => {
  const regular = tabs(40);
  const pin = { url: 'https://pinned.test/', pinned: true };
  assert.deepEqual(urls(snapshot([pin, null, { url: 'about:blank' }, ...regular])), urls(regular));
});

test('the active tab beyond the limit keeps its position relative to earlier tabs', () => {
  const list = tabs(50);
  const group = { id: 8, name: 'Research', color: 2, folded: false };
  Object.assign(list[47], { group, active: true, ws: 4, title: 'Result' });
  const result = snapshot(list);
  assert.deepEqual(urls(result), urls([...list.slice(0, 39), list[47]]));
  assert.deepEqual(result[39], { ...list[47], pinned: false });
});

test('keep the first 40 when the active tab is already present or absent', () => {
  const list = tabs(50);
  assert.deepEqual(urls(snapshot(list)), urls(list.slice(0, 40)));
  list[39].active = true;
  assert.deepEqual(urls(snapshot(list)), urls(list.slice(0, 40)));
  assert.equal(snapshot(list)[39].active, true);
});

test('panic and disabled restore never save a session', () => {
  assert.deepEqual(snapshot(tabs(50), { enabled: false }), []);
  assert.deepEqual(snapshot(tabs(50), { panic: true }), []);
});
