// Native checks; run each independently: PART=move|lock|restart node test/native-groups-100.js
// Disposable profile and local fixture only. 57-second watchdog per part.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const PARTS = ['move', 'lock', 'restart'];
const part = process.env.PART;
if (process.argv[2] === '--self-check') {
  assert.deepEqual(new Set(PARTS).size, 3);
  console.log('PASS three independent parts (no native app run)');
} else if (!process.argv.includes('--child')) {
  assert(PARTS.includes(part), 'Set PART=move, lock or restart');
  const child = spawn(process.execPath, [__filename, '--child'], { stdio: 'inherit', env: { ...process.env, TEST_SANDBOX: '1' }, detached: process.platform !== 'win32' });
  const watchdog = setTimeout(() => {
    console.error('FAIL native part exceeded 57s');
    if (process.platform === 'win32') require('node:child_process').spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* done */ } }
    process.exitCode = 1;
  }, 57000);
  child.on('exit', (code, signal) => { clearTimeout(watchdog); process.exitCode ||= code || (signal ? 1 : 0); });
  child.on('error', e => { clearTimeout(watchdog); console.error(e); process.exitCode = 1; });
} else main().catch(e => { console.error(e); process.exitCode = 1; });

async function main() {
  assert(PARTS.includes(part));
  const { start, sleep } = require('./app');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-groups-100-'));
  const password = 'fixture-groups-100-only';
  const hits = new Set();
  const server = http.createServer((req, res) => {
    const m = /^\/p(\d+)$/.exec(req.url);
    if (!m) { res.writeHead(404); res.end(); return; }
    hits.add(Number(m[1]));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end(`<title>Page ${m[1]} — 検索</title><p>Local fixture</p>`);
  });
  let app;
  const open = () => start(profile, { env: { SULTAN_TAB_SAVE: '200' } });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const site = 'http://127.0.0.1:' + server.address().port;
    app = await open(); let page = await app.unlock(password, true);
    await page.evaluate(async site => {
      await saveSetting({ restoreTabs: true }); addWorkspace('Work'); const work = workspaces.at(-1).id;
      const groups = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Group ${i + 1} · عمل`, color: i % 8, folded: i === 2 || i === 9 }));
      for (let n = 1; n <= 100; n++) {
        const url = site + '/p' + n;
        const t = newTab(url, { quiet: true, restored: { url, title: `Page ${n} — 検索` }, ws: (n >= 49 && n <= 96 || n >= 99) ? work : 0, tabMuted: n % 7 === 0 });
        if (n <= 96) t.group = groups[Math.floor((n - 1) / 8)];
      }
      refreshIslands(); activate(tabs.find(t => knownTabUrl(t) === site + '/p4').id);
    }, site);
    const read = () => page.evaluate(site => tabs.filter(t => knownTabUrl(t).startsWith(site + '/p')).map(t => ({
      n: Number(knownTabUrl(t).slice((site + '/p').length)), title: t.title, ws: t.ws, group: t.group ? { ...t.group } : null,
      muted: !!t.tabMuted, selected: t.id === activeId,
    })), site);
    const ready = async n => page.waitForFunction((site, n) => {
      const t = current(); return t?.view && knownTabUrl(t) === site + '/p' + n && t.title === `Page ${n} — 検索`;
    }, { timeout: 10000 }, site, n);
    await ready(4);
    const baseline = await read();
    assert.equal(baseline.length, 100); assert.equal(new Set(baseline.filter(t => t.group).map(t => t.group.id)).size, 12);
    assert.deepEqual(baseline.map(t => t.n), Array.from({ length: 100 }, (_, i) => i + 1));
    if (part === 'move') {
      const kept = await page.evaluate(site => {
        const by = n => tabs.find(t => knownTabUrl(t) === site + '/p' + n);
        const firstView = by(4).view;
        pickTab(by(4), true, by(2)); moveTabsToGroup(pickedList(), by(9).group);
        const kept = by(4).view === firstView; clearPicked(); activate(by(51).id); return kept;
      }, site);
      await ready(51);
      const state = await page.evaluate(site => {
        const old = current(), ws = old.ws, group = old.group;
        tabAction(old, 'close-group'); const entry = closedTabs.at(-1);
        const closed = entry?.members?.length === 8; reopenClosed(entry.id);
        const restored = current().group, list = tabs.filter(t => t.group === restored);
        return { closed, ws, newWs: currentWs, name: restored.name, expectedName: group.name,
          fresh: restored.id !== group.id, members: list.map(t => Number(knownTabUrl(t).split('/p').pop())),
          selected: current() === list[2], mute: list[0].tabMuted, group2: tabs.filter(t => t.group?.id === 2).map(t => Number(knownTabUrl(t).split('/p').pop())) };
      }, site);
      assert(kept && state.closed && state.fresh && state.selected && state.mute);
      assert.equal(state.ws, state.newWs); assert.equal(state.name, state.expectedName);
      assert.deepEqual(state.members, [49,50,51,52,53,54,55,56]);
      assert.deepEqual(state.group2, [9,10,11,12,13,14,15,16,2,3,4]);
      await ready(51); assert.equal((await read()).length, 100);
      assert.equal(await page.evaluate(() => closedTabs.length), 0);
    } else {
      await page.evaluate(site => { const t = tabs.find(t => knownTabUrl(t) === site + '/p7'); closeTab(t.id); }, site);
      assert.equal(await page.evaluate(() => closedTabs.length), 1);
      await sleep(2200); const before = await read(); assert.equal(before.length, 99); hits.clear();
      if (part === 'lock') {
        page.evaluate(() => window.sultan.lock()).catch(() => {});
        await app.find('lock.html'); page = await app.unlock(password);
      } else {
        assert.deepEqual(app.errors, []); await app.kill(); app = null; app = await open(); page = await app.unlock(password);
      }
      await ready(4);
      assert.deepEqual(await read(), before, 'all surviving rows and group metadata in exact order');
      assert.equal(await page.evaluate(() => closedTabs.length), 0);
      const views = await page.evaluate(site => tabs.filter(t => knownTabUrl(t).startsWith(site + '/p') && t.view).length, site);
      assert.equal(views, 1, 'only active fixture guest is awake');
      assert([...hits].every(n => n === 4), 'no background fixture navigation after lock/restart');
    }
    assert.deepEqual(app.errors, []);
    console.log(`PASS native ${part}`);
  } finally {
    if (app) await app.kill();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}
