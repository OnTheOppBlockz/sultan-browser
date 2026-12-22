// Real Electron/IPC and disk persistence. All entries and profiles are disposable test fixtures.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const deleted = 'https://fixture-delete.invalid/';
const retained = 'https://fixture-retain.invalid/';
const memory = 'https://fixture-memory.invalid/';

async function run() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-history-'));
  const server = require('node:http').createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.end('! local verification filter list\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
      startPage: 'sultan', widevine: false, autoUpdate: false, restoreTabs: false,
      animations: 'off', adblock: false, clearClipboard: false, blurOnFocusLoss: false,
      lockOnMinimize: false, keepHistory: true
    }));
    for (const phase of ['seed', 'restart']) {
      const child = spawn(require('electron'), ['--user-data-dir=' + profile,
        '--disable-gpu', '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        __filename], { stdio: 'inherit', timeout: 70000,
        env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FAKE_UPDATE: 'history-test',
          SULTAN_FILTER_LISTS: 'http://127.0.0.1:' + server.address().port + '/list',
          SULTAN_HISTORY_TEST: JSON.stringify({ profile, phase }) } });
      const [code, signal] = await once(child, 'close');
      assert.equal(code, 0, 'Electron ' + phase + ' failed: ' + signal);
    }
    console.log('PASS all native history checks (real IPC and encrypted profile restart)');
  } finally { server.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
}

async function check() {
  const { app, BrowserWindow } = require('electron');
  const { profile, phase } = JSON.parse(process.env.SULTAN_HISTORY_TEST);
  console.log('Native phase:', phase, process.platform, process.versions.electron);
  assert.equal(path.resolve(app.getPath('userData')), path.resolve(profile));
  // Do not touch the Windows account's recent-documents list.
  app.clearRecentDocuments = () => {};
  require('../main');
  console.log('Main loaded');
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
    console.log('Waiting for lock');
    const lock = await screen('lock');
    console.log('Lock loaded');
    await until(() => lock.executeJavaScript(first ? 'setupMode' : 'subtitle.textContent.includes("Enter")'), 'lock form');
    await lock.executeJavaScript("pw.value = pw2.value = 'local-test-123'; go.click()").catch(e => {
      if (!lock.isDestroyed()) throw e;
    });
    console.log('Password submitted; waiting for shell');
    const ui = await screen('index');
    await until(() => ui.executeJavaScript('interfaceReady'), 'shell ready');
    console.log('Shell ready');
    return ui;
  }
  let ui = await unlock(phase === 'seed');
  const js = code => ui.executeJavaScript(code);
  const urls = () => js('history.map(h => h.url)');
  async function lockAndUnlock() {
    await js('window.sultan.lock()').catch(e => { if (!ui.isDestroyed()) throw e; });
    await screen('lock');
    await until(() => ui.isDestroyed(), 'previous shell destroyed');
    ui = await unlock(false);
  }
  if (phase === 'seed') {
    console.log('Seeding encrypted history');
    assert.equal(await js(`(async () => {
      remember(${JSON.stringify(deleted)}, 'Fixture delete');
      remember(${JSON.stringify(retained)}, 'Fixture retain');
      clearTimeout(historyTimer);
      return window.sultan.historyKeep(history.slice());
    })()`), true);
    assert.ok((await urls()).includes(deleted));
    console.log('Seed persisted; loading lazy History module');
    await js("closePanel(); document.getElementById('btn-history').click()");
    await until(() => js("!!document.querySelector('.history-controls input')"), 'history controls');
    console.log('History loaded; deleting and reopening');
    assert.deepEqual(await js(`(() => {
      const f = document.querySelector('.history-controls input');
      f.value = 'fixture-delete'; f.dispatchEvent(new Event('input'));
      document.querySelector('.history-list .btn').click();
      document.querySelector('.history-question button:last-child').click();
      // Same JS turn: reopen before the real asynchronous IPC response arrives.
      const pending = !!historyDeletion;
      closePanel(); document.getElementById('btn-history').click();
      const again = document.querySelector('.history-controls input');
      again.value = 'fixture-delete'; again.dispatchEvent(new Event('input'));
      document.querySelector('.history-list .btn').focus();
      return [pending, document.querySelectorAll('.history-list .hist').length];
    })()`), [true, 1]);
    console.log('Reopened while save pending');
    await until(() => js('historyDeletion === null'), 'real history save');
    assert.deepEqual(await js(`[
      document.querySelectorAll('.history-list .hist').length,
      document.querySelector('.history-controls input').value,
      document.activeElement === document.querySelector('.history-controls input')
    ]`), [0, 'fixture-delete', true], 'live reopened list remained stale or lost focus');
    assert.ok(!(await urls()).includes(deleted));
    assert.ok((await urls()).includes(retained));
    console.log('PASS same-turn reopen refresh, filter and keyboard focus after real history save');
    await lockAndUnlock();
    assert.ok(!(await urls()).includes(deleted));
    assert.ok((await urls()).includes(retained));
    console.log('PASS encrypted deletion persists across lock/unlock');
  } else {
    assert.ok(!(await urls()).includes(deleted));
    assert.ok((await urls()).includes(retained));
    console.log('PASS encrypted deletion and surviving entry persist across process restart');
    await js('saveSetting({ keepHistory: false })');
    assert.equal(await js('settings.keepHistory'), false);
    await js(`remember(${JSON.stringify(memory)}, 'Fixture memory'); closePanel();
      document.getElementById('btn-history').click();`);
    await until(() => js("!!document.querySelector('.history-controls input')"), 'history controls after restart');
    await js(`const input = document.querySelector('.history-controls input'); input.value = 'fixture-memory';
      input.dispatchEvent(new Event('input'));
      document.querySelector('.history-list .btn').click();
      document.querySelector('.history-question button:last-child').click();`);
    assert.ok(!(await urls()).includes(memory));
    assert.ok((await urls()).includes(retained));
    console.log('PASS disabled retention permits memory-only deletion');
    await lockAndUnlock();
    assert.ok(!(await urls()).includes(retained));
    assert.ok(!(await urls()).includes(memory));
    // Re-enable and lock again so disabled filtering cannot mask stale encrypted data.
    await js('saveSetting({ keepHistory: true })');
    await lockAndUnlock();
    assert.ok(!(await urls()).includes(retained));
    assert.ok(!(await urls()).includes(memory));
    console.log('PASS disabling retention wipes persisted history even after re-enable and lock');
  }
  app.exit(0);
}
if (process.versions.electron) check().catch(e => { console.error(e); require('electron').app.exit(1); });
else run().catch(e => { console.error(e); process.exitCode = 1; });
