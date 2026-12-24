// Native Windows restore of a synthetic reported session using the real encrypted vault and renderer.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const appearance = { animations: 'reduced', cornerStyle: 'round', uiDensity: 'compact', sidebarPosition: 'right', wallpaper: 'dunes' };

async function run() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-restore-limit-'));
  const server = require('node:http').createServer((req, res) => {
    res.setHeader('Content-Type', req.url === '/list' ? 'text/plain' : 'text/html');
    res.end(req.url === '/list' ? '! local test filter\n' : '<title>Restore fixture</title>fixture');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
      startPage: 'sultan', widevine: false, autoUpdate: false, restoreTabs: false,
      animations: 'off', adblock: false, clearClipboard: false, blurOnFocusLoss: false,
      lockOnMinimize: false, httpsOnly: false, keepHistory: false
    }));
    for (const phase of ['seed', 'restart', 'disabled-restart']) {
      const child = spawn(require('electron'), ['--user-data-dir=' + profile,
        '--disable-gpu', '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        __filename], { stdio: 'inherit', timeout: 70000,
        env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FAKE_UPDATE: 'restore-test',
          SULTAN_FILTER_LISTS: 'http://127.0.0.1:' + server.address().port + '/list',
          SULTAN_RESTORE_LIMIT: JSON.stringify({ profile, phase, port: server.address().port }) } });
      const [code, signal] = await once(child, 'close');
      assert.equal(code, 0, 'Electron ' + phase + ' failed: ' + signal);
    }
    console.log('PASS all native restore-limit and settings checks');
  } finally { server.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
}

async function check() {
  const { app, BrowserWindow } = require('electron');
  const { profile, phase, port } = JSON.parse(process.env.SULTAN_RESTORE_LIMIT);
  assert.equal(path.resolve(app.getPath('userData')), path.resolve(profile));
  console.log('Native phase:', phase, process.platform, process.versions.electron);
  app.clearRecentDocuments = () => {};
  require('../main');
  const base = 'http://127.0.0.1:' + port + '/';
  const pin = { url: base + 'pin', title: 'Pinned fixture' };
  const regular = Array.from({ length: 50 }, (_, n) => ({
    url: base + 'regular-' + n, title: 'Fixture ' + n, active: n === 47, ws: n === 47 ? 4 : 0,
    ...(n === 47 ? { group: { id: 8, name: 'Research', color: 2, folded: false } } : {})
  }));
  const kept = [...regular.slice(0, 39), regular[47]].map(t => t.url);
  async function until(fn, label) {
    for (let i = 0; i < 500; i++) {
      const result = await fn();
      if (result) return result;
      await delay(20);
    }
    throw Error('Timed out: ' + label);
  }
  const screen = name => until(() => BrowserWindow.getAllWindows().map(w => w.webContents)
    .find(w => w.getURL().endsWith('/' + name + '.html') && !w.isLoadingMainFrame()), name);
  async function unlock(first) {
    const lock = await screen('lock');
    await until(() => lock.executeJavaScript(first ? 'setupMode' : 'subtitle.textContent.includes("Enter")'), 'lock form');
    await lock.executeJavaScript("pw.value = pw2.value = 'local-test-123'; go.click()").catch(e => {
      if (!lock.isDestroyed()) throw e;
    });
    const ui = await screen('index');
    await until(() => ui.executeJavaScript('interfaceReady'), 'shell ready');
    return ui;
  }
  let ui = await unlock(phase === 'seed');
  const js = code => ui.executeJavaScript(code);
  const checkSettings = async enabled => {
    assert.equal(await js('settings.restoreTabs'), enabled);
    const actual = await js('Object.fromEntries(' + JSON.stringify(Object.keys(appearance)) + '.map(k => [k,settings[k]]))');
    assert.deepEqual(actual, appearance);
  };
  async function lock() {
    await js('window.sultan.lock()').catch(e => { if (!ui.isDestroyed()) throw e; });
    await screen('lock');
    await until(() => ui.isDestroyed(), 'previous shell destroyed');
  }
  const state = () => js('tabs.map(t => ({ url: t.sleeping ? t.sleepUrl : safeUrl(t.view), pinned: !!t.pinned, active: t.id === activeId, ws: t.ws || 0, group: t.group || null }))');
  async function verifyRestored() {
    await until(() => js('current() && !current().sleeping && safeUrl(current().view) === ' + JSON.stringify(regular[47].url)), 'selected guest loaded');
    const list = await state();
    assert.equal(list.length, 41);
    assert.deepEqual(list.filter(t => t.pinned).map(t => t.url), [pin.url]);
    assert.deepEqual(list.filter(t => !t.pinned).map(t => t.url), kept);
    const active = list.find(t => t.active);
    assert.equal(active.url, regular[47].url);
    assert.equal(active.ws, 4);
    assert.deepEqual(active.group, regular[47].group);
    assert.equal(await js('tabs.filter(t => !t.sleeping).length'), 1);
    console.log('PASS 40 regular tabs + separate pin, selected #48, group and workspace, one awake tab');
  }
  if (phase === 'seed') {
    await js('saveSetting(' + JSON.stringify({...appearance, restoreTabs: true}) + ')');
    await checkSettings(true);
    assert.equal(await js('window.sultan.pinsSet(' + JSON.stringify([pin]) + ')'), true);
    assert.equal(await js('window.sultan.workspacesSet([{id:4,name:"Research"}])'), true);
    // Seed a synthetic session report; real main-process IPC chooses the bounded snapshot.
    await js('window.sultan.reportTabs(' + JSON.stringify([{...pin, pinned:true}, null, {url:'about:blank'}, ...regular]) + '); window.sultan.lock()')
      .catch(e => { if (!ui.isDestroyed()) throw e; });
    await screen('lock');
    await until(() => ui.isDestroyed(), 'seed shell destroyed');
    ui = await unlock(false);
    await checkSettings(true);
    await verifyRestored();
    // Allow the production interval to report the restored strip before closing.
    await delay(1300);
    await lock();
  } else if (phase === 'restart') {
    await checkSettings(true);
    await verifyRestored();
    console.log('PASS restored session and appearance settings survive process restart');
    await js('saveSetting({restoreTabs:false})');
    await checkSettings(false);
    await lock();
  } else {
    await checkSettings(false);
    const list = await state();
    assert.ok(list.every(t => !t.url.startsWith(base + 'regular-')));
    assert.equal(list.filter(t => t.pinned).length, 1);
    console.log('PASS disabled restore remains disabled after process restart; no regular session recovered');
    await js('saveSetting({restoreTabs:true})');
    await lock();
    ui = await unlock(false);
    assert.ok((await state()).every(t => !t.url.startsWith(base + 'regular-')));
    console.log('PASS re-enabling restore cannot resurrect disabled session');
  }
  app.exit(0);
}
if (process.versions.electron) check().catch(e => { console.error(e); require('electron').app.exit(1); });
else run().catch(e => { console.error(e); process.exitCode = 1; });
