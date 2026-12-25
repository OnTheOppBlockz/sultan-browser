// Run with Node from a disposable desktop session. See docs/electron-restore.md for isolated Linux settings.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const isolated = process.platform === 'linux' && process.env.SULTAN_TEST_ISOLATED === '1';

async function run() {
  const entry = path.resolve(__dirname, '..', 'main.js');
  const probe = path.join(path.dirname(entry), 'restore-' + process.pid + '.cjs');
  if (isolated) {
    // Ozone headless has no native title bar. Keep production files intact.
    const source = fs.readFileSync(entry, 'utf8')
      .replace(/^    titleBar(Style|Overlay):.*$/gm, '')
      .replaceAll('new BrowserWindow({', 'new BrowserWindow({ show: false,')
      .replaceAll('webPreferences: {', 'webPreferences: { backgroundThrottling: false,');
    fs.writeFileSync(probe, source, { flag: 'wx' });
    process.once('exit', () => fs.rmSync(probe, { force: true }));
  }
  const server = require('node:http').createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>Fixture</title>needle');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    for (const count of [1, 10, 30]) {
      for (let trial = 1; trial <= 3; trial++) {
        const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-restore-'));
        try {
          let profile = path.join(temp, 'seed');
          fs.mkdirSync(profile);
          fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
            startPage: 'sultan', widevine: false, autoUpdate: false, restoreTabs: true, animations: 'off',
            adblock: false, clearClipboard: false, httpsOnly: false, blurOnFocusLoss: false,
          }));
          for (const phase of ['seed', 'cold', 'warm']) {
            if (phase === 'cold') {
              // Restore the same saved tabs with no Chromium profile caches.
              const fresh = path.join(temp, 'run');
              fs.mkdirSync(fresh);
              for (const file of ['auth.json', 'vault.bin', 'settings.json']) {
                fs.copyFileSync(path.join(profile, file), path.join(fresh, file));
              }
              profile = fresh;
            }
            const args = ['--user-data-dir=' + profile, '--disable-gpu', '--disable-component-update',
              '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
            if (isolated) args.push('--ozone-platform=headless', '--no-sandbox');
            const started = Date.now();
            const child = spawn(require('electron'), [...args, __filename], {
              stdio: 'inherit', env: { ...process.env, SULTAN_SKIP_TOUR: '1',
                SULTAN_FILTER_LISTS: 'http://127.0.0.1:' + server.address().port + '/list',
                RESTORE_TEST: JSON.stringify({ probe, profile, count, trial, phase, started, port: server.address().port }) },
              timeout: 35000, killSignal: 'SIGKILL',
            });
            const [code, signal] = await require('node:events').once(child, 'close');
            assert.equal(code, 0, 'Failed ' + phase + signal);
            const row = JSON.parse(fs.readFileSync(path.join(profile, phase + '.json'), 'utf8'));
            if (phase !== 'seed') console.log(JSON.stringify(row));
          }
        } finally { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 }); }
      }
    }
  } finally { server.close(); }
}

async function measure() {
  const { app, BrowserWindow, webContents } = require('electron');
  const { probe, profile, count, phase, trial, started, port } = JSON.parse(process.env.RESTORE_TEST);
  assert.equal(path.resolve(app.getPath('userData')), path.resolve(profile));
  const result = { count, trial, phase, isolated, platform: process.platform, electron: process.versions.electron, chrome: process.versions.chrome };
  const elapsed = () => Date.now() - started;
  async function until(fn, label) {
    for (let i = 0; i < 500; i++) {
      const value = await fn();
      if (value) return value;
      await delay(20);
    }
    throw Error('Timed out waiting for ' + label);
  }
  const screen = file => until(() => BrowserWindow.getAllWindows().map(w => w.webContents)
    .find(w => w.getURL().endsWith('/' + file + '.html') && !w.isLoadingMainFrame()), file);
  if (isolated) {
    app.requestSingleInstanceLock = () => true;
    require('electron').globalShortcut.register = () => false;
    require('electron').clipboard.read = async () => [];
    require('electron').clipboard.availableFormats = () => { throw Error('No clipboard'); };
  }
  app.clearRecentDocuments = () => {};
  require(isolated ? probe : '../main');
  const lock = await screen('lock');
  await until(() => lock.executeJavaScript(phase === 'seed' ? 'setupMode' : 'subtitle.textContent.includes("Enter")'), 'lock form');
  result.lockMs = elapsed();
  await lock.executeJavaScript("pw.value = pw2.value = 'local-test-123'; go.click()");
  const ui = await screen('index');
  const js = code => ui.executeJavaScript(code);
  await until(() => js('interfaceReady'), 'shell');
  result.readyMs = elapsed();
  if (phase === 'seed') {
    await delay(500);
    const saved = Array.from({ length: count }, (_, n) => ({
      url: 'http://127.0.0.1:' + port + '/' + n, title: 'Tab ' + n, active: n === 0, ws: 0,
    }));
    await js('window.sultan.reportTabs(' + JSON.stringify(saved) + '); window.sultan.lock()');
    await screen('lock');
  } else {
    assert.equal(await js('tabs.length'), count);
    await until(() => webContents.getAllWebContents().some(w => w.getType() === 'webview' &&
      w.getTitle() === 'Fixture' && !w.isLoading()), 'local guest');
    result.guestMs = elapsed();
    await delay(500);
    const metrics = app.getAppMetrics();
    const memory = rows => rows.reduce((sum, row) => sum + row.memory.workingSetSize, 0);
    result.rendererKiB = memory(metrics.filter(m => m.type === 'Tab'));
    result.totalKiB = memory(metrics);
    assert.ok(result.rendererKiB > 0 && result.totalKiB > result.rendererKiB);
    assert.equal(await js('tabs.filter(t => !t.sleeping).length'), 1);
    await js('closeModal(); closeQuick(); closePanel(); current().tabMuted = true; applyAudio(); pageFind.open()');
    await until(() => js("!document.getElementById('findbar').hidden"), 'Find open');
    await js("const field = document.getElementById('find-input'); field.value='needle'; field.dispatchEvent(new Event('input'))");
    await until(() => js("document.getElementById('find-count').textContent === '1 / 1'"), 'Find result');
    await js('pageFind.close(false)');
    await js("document.getElementById('btn-history').click()");
    await until(() => js("!!document.querySelector('.history-page')"), 'History loaded');
    await js('closePanel()');
    ui.debugger.attach();
    result.panels = [];
    for (const cycles of [0, 25, 50]) {
      if (cycles) await js(`(async () => {
        for (let n = 0; n < 25; n++) {
          document.getElementById('btn-history').click();
          if (drawer.hidden) throw Error('History failed');
          closePanel();
          toolbarEditor.open();
          if (modalEl.hidden) throw Error('Toolbar failed');
          closeModal();
          openQuick();
          closeQuick();
        }
      })()`);
      await delay(250);
      await ui.debugger.sendCommand('HeapProfiler.collectGarbage');
      const { usedSize } = await ui.debugger.sendCommand('Runtime.getHeapUsage');
      const guests = webContents.getAllWebContents().filter(w => w.getType() === 'webview');
      assert.equal(guests.length, 1);
      assert.ok(guests[0].isAudioMuted());
      result.panels.push({ cycles, guests: guests.length, heapBytes: usedSize });
    }
    ui.debugger.detach();
    await js('current().tabMuted = false; applyAudio()');
    await until(() => !webContents.getAllWebContents().find(w => w.getType() === 'webview').isAudioMuted(), 'unmute');
  }
  fs.writeFileSync(path.join(profile, phase + '.json'), JSON.stringify(result));
  app.exit(0);
}

if (process.versions.electron) measure().catch(error => { console.error(error); require('electron').app.exit(1); });
else run().catch(error => { console.error(error); process.exitCode = 1; });
