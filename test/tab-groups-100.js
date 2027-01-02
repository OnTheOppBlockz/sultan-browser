// Run: node --test test/tab-groups-100.js
// Exact renderer functions + report/restore path with a simulated strip, not Electron.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const section = (src, start, end) => {
  const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `Missing source boundary: ${start}`);
  return src.slice(a, b);
};
const source = [read('tab-groups.js'), read('ui-tab-select.js'), read('tab-restore.js'),
  section(read('ui-tab-tools.js'), 'function rememberClosed(entries)', '/* ---------- zoom ---------- */')].join('\n');
const report = section(read('ui-start.js'), 'const list = tabs.map((t)', 'const sig = JSON.stringify(list);');
const reportHandler = section(read('main.js'), "ipcMain.on('tabs:report',", '// Tab previews:');
const cap = Number(read('main.js').match(/\bTABS_KEPT\s*=\s*(\d+)/)?.[1]);
assert(cap >= 100, '100-tab fixture must fit the current persistence limit');
const spaces = [{ id: 2, name: 'Work' }];
const urlFor = n => `https://fixture.test/page/${n}`;
const initial = () => ({ restoreTabs: Array.from({ length: 100 }, (_, i) => {
  const n = i + 1, g = Math.floor(i / 8) + 1;
  return { url: urlFor(n), title: `Page ${n} — 検索`, ws: n >= 49 && n <= 96 || n >= 99 ? 2 : 0,
    active: n === 4, tabMuted: n % 7 === 0,
    ...(n <= 96 ? { group: { id: g, name: `Group ${g} · عمل`, color: (g - 1) % 8, folded: g === 3 || g === 10 } } : {}) };
}) });
const plain = v => JSON.parse(JSON.stringify(v));
function fixture(data = initial()) {
  const children = [], events = {}, guests = new Map(), stats = { loads: 0, refreshes: 0, closes: 0 };
  class Node {
    constructor(id) {
      this.id = id; this.hidden = false; this.classes = new Set(); this.attrs = new Map();
      this.style = { setProperty() {}, removeProperty() {} };
      this.classList = { contains: k => this.classes.has(k), toggle: (k, on) => on ? this.classes.add(k) : this.classes.delete(k) };
      this.selector = { setAttribute: (k, v) => this.attrs.set(k, v), focus() {} };
    }
    get offsetWidth() { return this.hidden || ['ws-hidden', 'group-hidden'].some(k => this.classes.has(k)) ? 0 : 20; }
    get nextElementSibling() { return children[children.indexOf(this) + 1]; }
    querySelector() { return this.selector; }
    contains() { return false; }
    remove() { const n = children.indexOf(this); if (n !== -1) children.splice(n, 1); }
    before(node) { if (node !== this) { node.remove(); children.splice(children.indexOf(this), 0, node); } }
    after(node) { if (node !== this) { node.remove(); children.splice(children.indexOf(this) + 1, 0, node); } }
    setAttribute(k, v) { this.attrs.set(k, v); }
    scrollIntoView() {}
  }
  let nextId = 1, menu = '';
  const ctx = {
    tabs: [], tabsEl: { children }, workspaces: structuredClone(spaces), currentWs: 0, activeId: null,
    T: s => s, tabRail: () => false, getComputedStyle: () => ({ direction: 'ltr' }),
    el: (_tag, fields) => Object.assign(new Node('label'), fields),
    inWs: t => !!(t.pinned || t.ws === ctx.currentWs), current: () => ctx.tabs.find(t => t.id === ctx.activeId),
    refreshIslands() { stats.refreshes++; ctx.refreshGroups(); },
    applyWsVisibility() { for (const t of ctx.tabs) t.tab.classList.toggle('ws-hidden', !ctx.inWs(t)); ctx.refreshIslands(); },
    drawWorkspaces() {}, savePins() {}, wsName: () => 'Main', sound() {}, applyAudio() {},
    window: { addEventListener: (k, fn) => { events[k] = fn; }, sultan: { tabsMenu: async () => menu, tabForget() {}, tabWake() {}, tabClosing() {}, tabForgetClosed() {} } },
    modalEl: { hidden: true }, drawer: { hidden: true }, quickEl: { hidden: true },
    tabUrl: t => t.url, knownTabUrl: t => t.url,
    isLocalStart: () => false, hostOf: url => new URL(url).hostname,
    START_PAGE: 'home', localStartURL: 'home', splitPair: null, previewFor: null,
    tabSearch: { hidden: true }, closeTabSearch() { ctx.tabSearch.hidden = true; },
    tabObserver: { unobserve() {} }, askQueue: [], permQueue: [],
    pageFind: { close() {} }, pageSnapshot: { cancel() {} }, document: { activeElement: null, getElementById: () => null },
    closeModal() {}, announceTab() {}, scheduleTabSearchRefresh() {}, fadeTab() {}, hidePreview() {},
    clearTimeout, setTimeout,
    newTab(url = 'home', opts = {}) {
      const tab = new Node(nextId), t = { id: nextId++, tab, url, title: opts.restored?.title || url,
        ws: opts.ws ?? ctx.currentWs, tabMuted: !!opts.tabMuted, pinned: !!opts.pinned, view: null, sleeping: !!opts.restored };
      children.push(tab); ctx.tabs.push(t); if (!opts.restored) ctx.activate(t.id);
      return t;
    },
    activate(id) {
      const t = ctx.tabs.find(x => x.id === id); assert(t, `activation of missing tab ${id}`);
      ctx.activeId = id; if (!t.pinned) ctx.currentWs = t.ws;
      if (!t.view) {
        stats.loads++; t.sleeping = false;
        t.view = { getWebContentsId: () => id, remove() { stats.closes++; } }; guests.set(t.url, t.view);
      }
      ctx.applyWsVisibility();
    },
    ipcMain: { on(channel, fn) { assert.equal(channel, 'tabs:report'); ctx.reportHandler = fn; } },
    TABS_KEPT: cap, reducedStart: false, mode: 'real', fromUI: () => true, isWebUrl: url => /^https?:/.test(url),
    settings: { restoreTabs: false }, tabSaveTimer: null, openTabs: [],
  };
  const sandbox = vm.createContext(ctx);
  const run = script => vm.runInContext(script, sandbox);
  run(source); run(reportHandler);
  ctx.restoreTabStrip(data, ctx.workspaces, ctx.newTab, ctx.activate);
  function persisted() {
    const list = run(`(() => { ${report} return list; })()`);
    ctx.reportHandler({}, plain(list));
    return { restoreTabs: plain(ctx.openTabs) };
  }
  return { ctx, children, guests, stats, run, persisted, events, menu: a => { menu = a; },
    selected: () => Array.from(run('pickedList()')), closed: () => plain(run('closedTabs')) };
}
const num = t => Number(t.url.split('/').pop());
const order = f => Array.from(f.ctx.tabs, num);
const by = (f, n) => f.ctx.tabs.find(t => num(t) === n);
const members = (f, id) => f.ctx.tabs.filter(t => t.group?.id === id);
const numbers = a => Array.from(a, num);
const seq = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
function snapshot(f) {
  return plain(f.ctx.tabs.map(t => [t.url, t.title, t.ws, t.group || null, t.tabMuted, t.id === f.ctx.activeId]));
}
function invariant(f, count = 100, groups = 12) {
  const { ctx } = f;
  assert.equal(ctx.tabs.length, count);
  assert.equal(new Set(order(f)).size, count, 'every URL exactly once');
  assert.deepEqual(f.children.filter(n => n.id !== 'label'), ctx.tabs.map(t => t.tab), 'model order agrees with strip');
  const objects = new Set(ctx.tabs.filter(t => t.group).map(t => t.group));
  assert.equal(objects.size, groups);
  assert.equal(f.run('groupLabels.size'), groups);
  for (const g of objects) {
    const list = ctx.tabs.filter(t => t.group === g), first = ctx.tabs.indexOf(list[0]);
    assert(list.every((t, i) => t === ctx.tabs[first + i]), `contiguous ${g.name}`);
    assert(list.every(t => t.ws === list[0].ws && !t.pinned));
    const label = f.run('groupLabels').get(g);
    assert.equal(label.nextElementSibling, list[0].tab);
    assert.equal(label.hidden, !ctx.inWs(list[0]));
    assert.equal(label.attrs.get('aria-expanded'), String(!g.folded));
    assert(list.every(t => t.tab.classList.contains('group-hidden') === g.folded));
  }
}

test('100 tabs, twelve distinct groups, two workspaces and folded labels restore exactly', () => {
  const f = fixture(); invariant(f); assert.deepEqual(order(f), seq(1, 100));
  assert.deepEqual(f.persisted().restoreTabs.map(t => t.url), initial().restoreTabs.map(t => t.url));
  assert.equal(f.stats.loads, 1); assert.equal(num(f.ctx.current()), 4);
  for (let id = 1; id <= 12; id++) assert.deepEqual(numbers(members(f, id)), seq((id - 1) * 8 + 1, id * 8));
  assert.equal(by(f, 17).tab.offsetWidth, 0); assert.equal(by(f, 49).tab.offsetWidth, 0);
});
test('selected move into another group keeps relative order and existing guests; cross-workspace move is ignored', async () => {
  const f = fixture(); const originalView = by(f, 4).view;
  f.ctx.pickTab(by(f, 4), true, by(f, 2)); assert.deepEqual(numbers(f.selected()), [2, 3, 4]);
  f.menu('group-2'); await f.ctx.pickedMenu(by(f, 2));
  assert.deepEqual(numbers(members(f, 1)), [1, 5, 6, 7, 8]);
  assert.deepEqual(numbers(members(f, 2)), [...seq(9, 16), 2, 3, 4]);
  const before = order(f); assert.equal(f.ctx.moveToGroup(by(f, 2), by(f, 49).group), false);
  assert.deepEqual(order(f), before); assert.equal(by(f, 4).view, originalView); assert.equal(f.stats.loads, 1);
  invariant(f);
});
test('drag selected members to another group, then serialize and restore exact global order', () => {
  const f = fixture(); f.ctx.pickTab(by(f, 11), true, by(f, 9)); const selected = f.selected();
  f.ctx.placeTab(by(f, 10), by(f, 29), false); f.ctx.bringPicked(by(f, 10), selected);
  assert.deepEqual(numbers(members(f, 2)), seq(12, 16));
  assert.deepEqual(numbers(members(f, 4)), [25, 26, 27, 28, 29, 9, 10, 11, 30, 31, 32]);
  invariant(f); const restarted = fixture(f.persisted()); invariant(restarted);
  assert.deepEqual(snapshot(restarted), snapshot(f)); assert.equal(restarted.stats.loads, 1);
});
test('range skips folded group and hidden workspace, group labels follow workspace', () => {
  const f = fixture(); f.ctx.pickTab(by(f, 26), true, by(f, 15));
  assert.deepEqual(numbers(f.selected()), [15, 16, 25, 26]);
  f.events.keydown({ key: 'Escape', preventDefault() {} }); assert.equal(f.selected().length, 0);
  f.ctx.activate(by(f, 55).id);
  assert.equal(f.ctx.currentWs, 2); f.ctx.pickTab(by(f, 57), true, by(f, 55));
  assert.deepEqual(numbers(f.selected()), [55, 56, 57]); invariant(f);
});
test('close a named group and reopen: member order, title, mute, workspace and selected member survive', () => {
  const f = fixture(); f.ctx.activate(by(f, 51).id); const before = snapshot(f);
  const anchor = by(f, 51), id = anchor.id, group = anchor.group;
  const keep = order(f).filter(n => n < 49 || n > 56); const loads = f.stats.loads;
  f.ctx.tabAction(anchor, 'close-group'); assert.deepEqual(order(f), keep); invariant(f, 92, 11);
  assert.equal(f.closed().length, 1); assert.deepEqual(f.closed()[0].members.map(m => m.url), seq(49, 56).map(urlFor));
  assert(f.stats.loads <= loads + 1, 'closing does not load every member');
  f.ctx.reopenClosed(id); invariant(f); assert.deepEqual(order(f), [...keep, ...seq(49, 56)]);
  const rebuilt = by(f, 51).group; assert.notEqual(rebuilt, group); assert.notEqual(rebuilt.id, group.id);
  assert.equal(rebuilt.name, group.name); assert.equal(rebuilt.color, group.color); assert.equal(num(f.ctx.current()), 51);
  assert.equal(f.ctx.currentWs, 2); assert.equal(f.closed().length, 0);
  for (const row of before.filter(row => seq(49, 56).map(urlFor).includes(row[0]))) {
    const t = f.ctx.tabs.find(t => t.url === row[0]); assert.equal(t.title, row[1]); assert.equal(t.ws, row[2]); assert.equal(t.tabMuted, row[4]);
  }
  assert.equal(f.ctx.tabs.filter(t => t.group === rebuilt && t.view).length, 1);
});
test('close selected tabs across groups: only the chosen tabs disappear, undo individual entries restores their URLs', () => {
  const f = fixture(); f.ctx.activate(by(f, 8).id); f.ctx.pickTab(by(f, 11), true, by(f, 8));
  const selected = f.selected(), removed = numbers(selected), saved = f.stats.loads;
  f.ctx.closePicked(selected); assert.deepEqual(removed, [8, 9, 10, 11]);
  assert.deepEqual(order(f), seq(1, 100).filter(n => !removed.includes(n))); invariant(f, 96);
  assert.equal(num(f.ctx.current()), 7); assert.equal(f.selected().length, 0); assert(f.stats.loads <= saved + 1);
  const entries = f.closed(); assert.deepEqual(entries.map(c => c.url), removed.map(urlFor));
  // Existing individual undo opens each address as a new loose tab rather than reconstructing original groups.
  for (const e of entries) f.ctx.reopenClosed(e.id);
  assert.deepEqual(order(f).slice(-4), removed); invariant(f); assert.equal(f.closed().length, 0);
});
test('lock clears recently closed state, reopening saved strip in a fresh context restores only surviving tabs', () => {
  const f = fixture(); f.ctx.closeTab(by(f, 7).id); assert.equal(f.closed().length, 1);
  f.ctx.tabSearch.hidden = false; const saved = f.persisted(); const before = snapshot(f);
  f.ctx.clearRecentlyClosed(); assert.equal(f.closed().length, 0); assert.equal(f.ctx.tabSearch.hidden, true);
  const restored = fixture(saved); invariant(restored, 99); assert.deepEqual(snapshot(restored), before);
  assert.equal(restored.closed().length, 0); assert.equal(restored.stats.loads, 1); assert(!by(restored, 7));
});

test('folding a group with picked tabs ends the selection before hidden tabs can be acted on', () => {
  const f = fixture();
  f.ctx.pickTab(by(f, 9), true, by(f, 7));
  assert.deepEqual(numbers(f.selected()), [7, 8, 9]);
  const group = by(f, 7).group;
  f.run('groupLabels').get(group).onclick();
  assert(group.folded);
  assert.equal(by(f, 7).tab.offsetWidth, 0);
  assert.equal(f.selected().length, 0, 'folding must not leave a hidden bulk selection');
  assert(f.ctx.tabs.every(t => !t.tab.classList.contains('picked')));
  assert.equal(f.run('pickAnchor'), null);
  // Unfolding does not reconstruct the old selection. Folding a different
  // group must not discard a wholly visible selection.
  f.run('groupLabels').get(group).onclick();
  assert.equal(f.selected().length, 0);
  f.ctx.pickTab(by(f, 10), true, by(f, 9));
  assert.deepEqual(numbers(f.selected()), [9, 10]);
  f.run('groupLabels').get(group).onclick();
  assert.deepEqual(numbers(f.selected()), [9, 10]);
  invariant(f);
});
