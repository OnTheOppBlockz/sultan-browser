// A normal evening of 25 local pages, four groups and two workspaces.
// PART=drag|undo|restart node test/native-groups-evening.js
// Run each part with the repository's sandbox-enabled desktop harness, English UI.
// --self-check checks the loopback fixtures and oracle only; it is NOT a native run.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const PARTS = ['drag', 'undo', 'restart'];
const TITLES = [
  'Recipe ideas', 'Groceries', 'Weekend plans', 'Train options', 'Weather',
  'Music library', 'Film list', 'Book reviews', 'Games', 'Evening news',
  'Message draft', 'Shopping list', 'Local calendar',
  'Project notes', 'Design sketch', 'Meeting agenda', 'Reading list', 'Timeline',
  'Reference guide', 'Practice page', 'Sample chart', 'Task list', 'Travel notes',
  'Calculator', 'Scratch note',
];
const NAMES = ['Home plans', 'Relax', 'Project', 'Reference'];
const ids = Array.from({ length: 25 }, (_, i) => i + 1);
const title = n => TITLES[n - 1] + ' — local fixture';
const groupId = n => n <= 5 ? 1 : n <= 10 ? 2 : n >= 14 && n <= 18 ? 3 : n >= 19 && n <= 23 ? 4 : null;
function initial() {
  const groups = NAMES.map((name, i) => ({ id: i + 1, name, color: i, folded: false }));
  return ids.map(n => ({ n, title: title(n), ws: n < 14 ? 0 : 1,
    group: groupId(n) ? { ...groups[groupId(n) - 1] } : null,
    muted: n === 15 || n === 21, selected: n === 11 }));
}
function checkRows(rows) {
  assert.equal(rows.length, 25, 'exactly 25 fixture tabs');
  assert.deepEqual(rows.map(r => r.n).sort((a, b) => a - b), ids, 'every page exactly once');
  assert.equal(rows.filter(r => r.selected).length, 1, 'one selected fixture tab');
  const groups = new Map();
  for (const [i, row] of rows.entries()) {
    assert.equal(row.title, title(row.n), 'title survives');
    assert([0, 1].includes(row.ws), 'only the two fixture workspaces');
    if (!row.group) continue;
    const g = row.group;
    if (!groups.has(g.id)) groups.set(g.id, { ws: row.ws, last: i - 1, group: g });
    const first = groups.get(g.id);
    assert.deepEqual(g, first.group, 'one consistent name, colour and fold state');
    assert.equal(row.ws, first.ws, 'group stays in one workspace');
    assert.equal(first.last + 1, i, 'group is contiguous in the strip');
    first.last = i;
  }
  assert.equal(groups.size, 4, 'four distinct named groups');
}
function makeServer() {
  const hits = [];
  const server = http.createServer((request, response) => {
    const m = /^\/p(\d+)$/.exec(request.url);
    const n = m ? Number(m[1]) : 0;
    if (request.method !== 'GET' || !ids.includes(n)) { response.writeHead(404); response.end(); return; }
    hits.push(n);
    response.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' });
    response.end('<!doctype html><title>' + title(n) + '</title><h1>' + TITLES[n - 1] + '</h1><p>Local test page.</p><input aria-label="Local note">');
  });
  return { server, hits };
}
async function listen(local) {
  await new Promise((resolve, reject) => {
    local.server.once('error', reject); local.server.listen(0, '127.0.0.1', resolve);
  });
  return 'http://127.0.0.1:' + local.server.address().port;
}
async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise(resolve => server.close(resolve));
}
async function selfCheck() {
  assert.equal(new Set(PARTS).size, 3);
  const rows = initial(); checkRows(rows);
  const rejects = [
    r => r.pop(), r => { r[1].n = 1; }, r => { r[1].title = 'wrong'; },
    r => { r[2].ws = 1; }, r => { r[1].group.name = 'wrong'; },
    r => { [r[4], r[5]] = [r[5], r[4]]; }, r => { r[2].selected = true; },
  ];
  for (const mutate of rejects) { const bad = structuredClone(rows); mutate(bad); assert.throws(() => checkRows(bad)); }
  const local = makeServer(), site = await listen(local);
  try {
    for (const n of ids) {
      const r = await fetch(site + '/p' + n); assert.equal(r.status, 200);
      assert((await r.text()).includes('<title>' + title(n) + '</title>'));
    }
    assert.equal((await fetch(site + '/p26')).status, 404);
    assert.deepEqual(local.hits, ids);
  } finally { await closeServer(local.server); }
  console.log('PASS 25 distinct loopback pages, 3 independent parts, 7 rejected corrupt checker snapshots (not native)');
}

async function native(part, root) {
  const { start, sleep } = require('./app');
  const local = makeServer(), site = await listen(local), profile = path.join(root, 'profile');
  const password = 'evening-disposable-profile-only';
  let app, page;
  const open = async first => {
    app = await start(profile, { idleLock: true, env: { SULTAN_TAB_SAVE: '200' } });
    page = await app.unlock(password, first);
  };
  const wait = (fn, ...args) => page.waitForFunction(fn, { timeout: 8500 }, ...args);
  async function ready(n) {
    await wait((site, n, title) => {
      const t = current(); return t?.view && knownTabUrl(t) === site + '/p' + n && t.title === title;
    }, site, n, title(n));
    await sleep(700);
  }
  const read = () => page.evaluate(site => {
    const local = tabs.filter(t => knownTabUrl(t).startsWith(site + '/p'));
    const number = t => Number(knownTabUrl(t).slice((site + '/p').length));
    return {
      rows: local.map(t => ({ n: number(t), title: t.title, ws: t.ws, group: t.group ? { ...t.group } : null,
        muted: !!t.tabMuted, selected: t.id === activeId })),
      total: tabs.length, ws: currentWs, workspaces: workspaces.map(w => ({ id: w.id, name: w.name })),
      order: [...tabsEl.children].map(node => local.find(t => t.tab === node)).filter(Boolean).map(number),
      groupObjects: new Set(local.filter(t => t.group).map(t => t.group)).size,
      labels: [...groupLabels].map(([group, label]) => ({ id: group.id, name: group.name, hidden: label.hidden, expanded: label.getAttribute('aria-expanded') })),
      picked: pickedList().map(number), live: local.filter(t => t.view).map(number),
    };
  }, site);
  async function inspect() {
    const s = await read(); checkRows(s.rows);
    assert.equal(s.total, 25, 'no extra start tab');
    assert.deepEqual(s.workspaces, [{ id: 1, name: 'Work' }]);
    assert.deepEqual(s.order, s.rows.map(r => r.n), 'DOM/model strip order agree');
    assert.equal(s.groupObjects, 4);
    assert.equal(s.labels.length, 4);
    for (const l of s.labels) {
      const r = s.rows.find(r => r.group?.id === l.id);
      assert(r); assert.equal(l.name, r.group.name);
      assert.equal(l.hidden, r.ws !== s.ws);
      assert.equal(l.expanded, String(!r.group.folded));
    }
    return s;
  }
  const activatePage = async n => {
    await page.evaluate((site, n) => activate(tabs.find(t => knownTabUrl(t) === site + '/p' + n).id), site, n);
    await ready(n);
  };
  const tabPoint = (n, fraction = 0.43, scroll = false) => page.evaluate((site, n, fraction, scroll) => {
    const t = tabs.find(t => knownTabUrl(t) === site + '/p' + n);
    if (!t) return null;
    if (scroll) t.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = t.tab.getBoundingClientRect(), strip = tabsEl.getBoundingClientRect();
    const x = r.x + r.width * fraction, y = r.y + r.height / 2;
    return r.width > 0 && x > strip.left && x < strip.right && y > strip.top && y < strip.bottom ? [x, y] : null;
  }, site, n, fraction, scroll);
  const groupPoint = id => page.evaluate(id => {
    const entry = [...groupLabels].find(([g]) => g.id === id);
    if (!entry || entry[1].hidden) return null;
    const label = entry[1]; label.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = label.getBoundingClientRect();
    return r.width > 0 ? [r.x + r.width / 2, r.y + r.height / 2] : null;
  }, id);
  async function clickGroup(id, button = 'left') {
    const p = await groupPoint(id); assert(p, 'group label visible');
    await page.mouse.click(...p, { button });
  }
  async function drag(from, to) {
    // Nearby tabs keep both drag endpoints visible; use actual pointer input, not a direct group action.
    await tabPoint(from, .35, true); await tabPoint(to, .7, true); await sleep(100);
    const a = await tabPoint(from, .35), b = await tabPoint(to, .7);
    assert(a && b, 'both drag endpoints visible in the strip');
    await page.mouse.move(...a); await page.mouse.down();
    await page.mouse.move(...b, { steps: 10 }); await page.mouse.up();
    await sleep(150);
  }
  async function rename(id, name) {
    await clickGroup(id, 'right');
    await page.waitForSelector('.group-editor .field', { visible: true, timeout: 5000 });
    await sleep(400); // on Windows a click in the first moments still reaches the page behind the new window
    await page.click('.group-editor .field');
    await page.keyboard.down('Control'); await page.keyboard.press('A'); await page.keyboard.up('Control');
    await page.keyboard.type(name); await page.click('.group-editor button[type="submit"]');
    await wait((id, name) => [...groupLabels].some(([g]) => g.id === id && g.name === name), id, name);
  }
  const groupMembers = (state, id) => state.rows.filter(r => r.group?.id === id).map(r => r.n);
  const selectedNumber = state => state.rows.find(r => r.selected).n;
  try {
    await open(true);
    // Seed ordinary tabs as lazy restored rows, avoiding 25 simultaneous page loads.
    // User-facing pointer interactions below change real group membership and labels.
    await page.evaluate(async (site, rows) => {
      await saveSetting({ restoreTabs: true });
      addWorkspace('Work');
      const home = current();
      const groups = new Map();
      for (const r of rows) {
        const url = site + '/p' + r.n;
        const t = newTab(url, { quiet: true, restored: { url, title: r.title }, ws: r.ws, tabMuted: r.muted });
        if (r.group) {
          if (!groups.has(r.group.id)) groups.set(r.group.id, r.group);
          t.group = groups.get(r.group.id);
        }
      }
      refreshIslands();
      activate(tabs.find(t => knownTabUrl(t) === site + '/p11').id);
      if (home && tabs.includes(home)) closeTab(home.id);
      clearRecentlyClosed();
    }, site, initial());
    await ready(11);
    const baseline = await inspect(); assert.deepEqual(baseline.rows, initial());
    if (part === 'drag') {
      // Keep page 11's live guest while moving its strip tab into Relax.
      await page.evaluate(() => { window.eveningGuest = current().view; });
      await drag(11, 10);
      let s = await inspect();
      assert.deepEqual(groupMembers(s, 2).sort((a,b) => a-b), [6,7,8,9,10,11]);
      assert(await page.evaluate(site => tabs.find(t => knownTabUrl(t) === site + '/p11').view === window.eveningGuest, site), 'drag retained guest');
      await drag(10, 12);
      s = await inspect();
      assert.deepEqual(groupMembers(s, 2).sort((a,b) => a-b), [6,7,8,9,11]);
      assert.equal(s.rows.find(r => r.n === 10).group, null, 'drag out leaves loose tab');
      await rename(2, 'Evening reading');
      s = await inspect(); assert.equal(s.rows.find(r => r.n === 11).group.name, 'Evening reading');
      // Selection spans one grouped and one loose tab. Folding must not hide a selected item.
      await activatePage(12);
      const point = await tabPoint(11, .38, true); assert(point);
      await page.keyboard.down('Control'); try { await page.mouse.click(...point); } finally { await page.keyboard.up('Control'); }
      assert.deepEqual((await inspect()).picked.sort((a,b) => a-b), [11,12]);
      await clickGroup(2);
      s = await inspect(); assert(s.rows.find(r => r.n === 11).group.folded);
      assert.deepEqual(s.picked, [], 'folding clears a selection containing hidden members');
      await clickGroup(2);
      assert.equal((await inspect()).rows.find(r => r.n === 11).group.folded, false);
      await page.click('.ws-btn[title="Work (workspace)"]');
      s = await inspect(); assert.equal(s.ws, 1); assert(s.labels.find(l => l.id === 2).hidden);
      await page.click('.ws-btn[title="Main (workspace)"]');
      assert.equal((await inspect()).ws, 0);
      console.log('PASS real pointer drags in/out, rename, fold/unfold, hidden-selection regression, workspace switches and retained guest');
    } else if (part === 'undo') {
      await activatePage(16);
      const before = await inspect(), group = before.rows.find(r => r.n === 16).group;
      const expected = before.rows.filter(r => r.group?.id === group.id);
      // The OS context menu is not a DOM target. Invoke its existing renderer action with
      // the real current tab and menu plan; actual menu selection remains a manual check.
      await page.evaluate(() => { const t = current(); tabAction(t, 'close-group', tabClosePlan(t)); });
      const closed = await read();
      assert.equal(closed.rows.length, 20); assert.equal(closed.total, 20);
      assert.deepEqual(closed.rows.map(r => r.n), before.rows.filter(r => r.group?.id !== group.id).map(r => r.n));
      assert.equal(await page.evaluate(() => closedTabs.length), 1);
      await page.evaluate(() => HOTKEYS['reopen-tab']()); // existing reopen shortcut's action
      await ready(16);
      const after = await inspect(), rebuilt = after.rows.find(r => r.n === 16).group;
      assert.equal(rebuilt.name, group.name); assert.equal(rebuilt.color, group.color); assert.equal(after.ws, before.ws);
      assert.equal(selectedNumber(after), 16);
      const actual = after.rows.filter(r => r.group?.id === rebuilt.id);
      assert.deepEqual(actual.map(r => [r.n,r.title,r.ws,r.muted]), expected.map(r => [r.n,r.title,r.ws,r.muted]));
      assert.deepEqual(after.rows.filter(r => r.group?.id !== rebuilt.id).map(r => r.n),
        before.rows.filter(r => r.group?.id !== group.id).map(r => r.n));
      assert.equal(await page.evaluate(() => closedTabs.length), 0);
      console.log('PASS close-group action, reopen shortcut handler, ordered member metadata and unaffected tabs; native context menu and physical Ctrl+Shift+T manual');
    } else {
      await rename(1, 'Weekend plans');
      await clickGroup(1);
      await activatePage(16); // Work workspace
      await clickGroup(4);
      const before = await inspect();
      assert(before.rows.find(r => r.n === 1).group.folded && before.rows.find(r => r.n === 19).group.folded);
      await sleep(2300); // periodic strip report and existing save debounce
      assert.equal(app.errors.length, 0); assert(await app.quit(), 'normal shutdown'); app = null;
      local.hits.length = 0;
      await open(false); await ready(16);
      const after = await inspect();
      assert.deepEqual(after.rows, before.rows, 'ordered titles, group state, workspaces, mutes and active tab');
      assert.equal(after.ws, 1); assert.equal(await page.evaluate(() => closedTabs.length), 0);
      assert.deepEqual(after.live, [16], 'only active fixture guest is attached on restart');
      assert(local.hits.every(n => n === 16), 'background fixtures did not reload');
      console.log('PASS normal restart preserves 25 rows, four groups, folds, name, workspaces, mutes and active page');
    }
    assert.equal(app.errors.length, 0, 'no renderer errors');
    assert(await app.quit(), 'normal shutdown'); app = null;
  } finally {
    if (app) await app.kill().catch(() => {});
    await closeServer(local.server);
  }
}
async function main() {
  if (process.argv.includes('--self-check')) return selfCheck();
  const part = process.env.PART;
  assert(PARTS.includes(part), 'Set PART=drag, undo or restart');
  if (process.argv.includes('--child')) return native(part, process.argv[process.argv.indexOf('--child') + 1]);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-groups-evening-'));
  const child = spawn(process.execPath, [__filename, '--child', root], { stdio: 'inherit', env: { ...process.env }, detached: process.platform !== 'win32' });
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true; console.error('FAIL 57-second watchdog: ' + part);
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }
  }, 57000);
  try {
    const result = await new Promise((resolve, reject) => {
      child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    if (timedOut || result.signal || result.code !== 0) process.exitCode = 1;
  } finally {
    clearTimeout(watchdog);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
  }
}
main().catch(e => { console.error('FAIL ' + (process.env.PART || 'self-check') + ': ' + e.stack); process.exitCode = 1; });
