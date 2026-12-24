'use strict';
// Actual Electron DownloadItem, real IPC and local HTTP bytes; hosted CI only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { fileURLToPath } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const ROOT = path.resolve(__dirname, '..');
const parent = '75ea438047115cd8dc5f90ae394f1b48a206325f';
const product = 'fb1d6e50e36b1996e8b6ec8b258e607882417bad';
const branch = 'refs/heads/verify/windows/astra7-native-download-clear';
const finishedName = 'fixture-finished.txt';
const activeName = 'fixture-active.txt';
const finishedBody = Buffer.from('Sultan completed fixture - real download bytes\n'.repeat(4096));
const prefix = Buffer.alloc(1024 * 1024, 0x41);
const suffix = Buffer.alloc(5 * 1024 * 1024, 0x62);
const activeBody = Buffer.concat([prefix, suffix]);
const required = ['finished-disk', 'real-active-held', 'clear-keeps-active', 'native-forget-rejected',
  'active-completes-disk', 'final-clear-keeps-files'];
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
function assertHosted(platform, env) {
  assert.equal(platform, 'win32');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted');
  assert.equal(env.GITHUB_REF, branch);
}
function exactRows(rows) {
  assert.deepEqual(rows.map(x => x.name), required);
  assert(rows.every(x => x.status === 'pass'));
}
function samePath(a, b) { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(); }
function exactPage(url, base, name) {
  try { return samePath(fileURLToPath(url), path.join(base, name + '.html')); }
  catch { return false; }
}
function createFixture() {
  const state = { finishedRequests: 0, activeRequests: 0, activeOpened: false,
    activeClosed: false, released: false, sent: 0 };
  let held;
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/page.html') {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Local download fixture</title><a id="finished" href="/finished">Finished</a> <a id="active" href="/active">Active</a>');
    } else if (req.url === '/list') {
      res.end('! local verification list\n');
    } else if (req.url === '/finished') {
      state.finishedRequests++;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="' + finishedName + '"', 'Content-Length': finishedBody.length });
      res.end(finishedBody);
    } else if (req.url === '/active' && !held) {
      state.activeRequests++;
      held = res;
      state.activeOpened = true;
      res.on('close', () => { state.activeClosed = true; });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="' + activeName + '"', 'Content-Length': activeBody.length });
      res.write(prefix);
      state.sent = prefix.length;
    } else { res.writeHead(404); res.end(); }
  });
  function release() {
    assert(held && state.activeOpened && !state.activeClosed && !state.released, 'No live held response');
    state.released = true;
    held.end(suffix);
    state.sent = activeBody.length;
  }
  async function close() {
    if (held && !held.writableEnded) held.destroy();
    server.closeAllConnections();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
  return { server, state, release, close };
}
async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}
async function freePort() {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve, reject) => probe.close(e => e ? reject(e) : resolve()));
  return port;
}
async function waitFor(fn, label, ms = 30000) {
  const end = Date.now() + ms;
  do {
    const result = await fn();
    if (result) return result;
    await delay(100);
  } while (Date.now() < end);
  throw Error('Timed out: ' + label);
}
async function deadline(promise, label, ms = 15000) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Timed out: ' + label)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
async function transition(page, expression) {
  try { await page.evaluate(expression); }
  catch (error) {
    if (!page.isClosed() && !/Target closed|Session closed|Execution context was destroyed/i.test(error.message)) throw error;
  }
}
function verifyFile(directory, name, bytes) {
  const actual = fs.readFileSync(path.join(directory, name));
  assert.equal(actual.length, bytes.length, name + ' byte count');
  assert.equal(digest(actual), digest(bytes), name + ' exact bytes');
  return { name, bytes: actual.length, sha256: digest(actual) };
}

async function run() {
  assertHosted(process.platform, process.env);
  assert(samePath(ROOT, process.env.GITHUB_WORKSPACE));
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD^'), parent);
  assert.equal(git('rev-parse', 'HEAD^^'), product);
  assert.equal(git('diff', '--name-only', 'HEAD'), '', 'Product checkout changed');
  const puppeteer = require('puppeteer-core');
  const packaged = path.join(ROOT, 'dist', 'win-unpacked', 'Sultan.exe');
  const asar = path.join(path.dirname(packaged), 'resources', 'app.asar');
  assert(fs.statSync(packaged).isFile() && fs.statSync(asar).isFile());
  const dir = path.join(ROOT, 'evidence', 'native-download-clear');
  fs.mkdirSync(dir);
  const all = { head: git('rev-parse', 'HEAD'), parent, product, targets: [] };
  const save = () => fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(all, null, 2));
  for (const target of [
    { name: 'source', exe: require('electron'), base: ROOT, args: [ROOT] },
    { name: 'packaged', exe: packaged, base: asar, args: [] }
  ]) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-real-download-'));
    const profile = path.join(tmp, 'profile'), downloads = path.join(tmp, 'downloads');
    fs.mkdirSync(profile); fs.mkdirSync(downloads);
    const fixture = createFixture();
    let child, closed, exited = false, browser, log = '';
    const evidence = { target: target.name, executable: target.exe, rows: [], status: 'running' };
    all.targets.push(evidence); save();
    const pass = (name, data = {}) => {
      evidence.rows.push({ name, status: 'pass', ...data });
      save(); console.log('NATIVE_DOWNLOAD_PASS', target.name, name, JSON.stringify(data));
    };
    try {
      const httpPort = await listen(fixture.server);
      const debugPort = await freePort();
      const url = 'http://127.0.0.1:' + httpPort;
      fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
        startPage: 'sultan', widevine: false, autoUpdate: false, restoreTabs: false, animations: 'off',
        adblock: false, httpsOnly: false, clearClipboard: false, blurOnFocusLoss: false,
        lockOnMinimize: false, lockOnSleep: false, keepSignedIn: false, language: 'en-US', langV: 1
      }));
      child = spawn(target.exe, [...target.args, '--user-data-dir=' + profile, '--disable-gpu',
        '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + debugPort], {
        cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FAKE_UPDATE: 'verification-only',
          SULTAN_FILTER_LISTS: url + '/list', SULTAN_DOWNLOAD_DIR: downloads }
      });
      closed = new Promise(resolve => {
        child.once('error', error => { exited = true; resolve({ error: error.message }); });
        child.once('close', (code, signal) => { exited = true; resolve({ code, signal }); });
      });
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', chunk => { log = (log + chunk).slice(-200000); });
      }
      browser = await waitFor(async () => {
        assert(!exited, 'Application exited during startup');
        try { return await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + debugPort,
          defaultViewport: null, protocolTimeout: 20000 }); } catch { return false; }
      }, 'real native CDP');
      evidence.browser = await browser.version();
      const page = name => waitFor(async () => (await browser.pages())
        .find(p => !p.isClosed() && exactPage(p.url(), target.base, name)), name);
      const lock = await page('lock');
      await waitFor(() => lock.evaluate('typeof setupMode !== "undefined" && setupMode'), 'setup screen');
      await transition(lock, "pw.value = pw2.value = 'local-test-123'; go.click()");
      const ui = await page('index');
      await waitFor(() => ui.evaluate('typeof interfaceReady !== "undefined" && interfaceReady'), 'shell ready');
      assert.equal(await ui.evaluate('mode'), 'real');
      assert(fs.statSync(path.join(profile, 'auth.json')).isFile(), 'Wrong disposable profile');
      await ui.evaluate(url => tabs[0].view.loadURL(url), url + '/page.html');
      await waitFor(() => ui.evaluate(() => tabs[0].view.executeJavaScript('!!document.querySelector("#finished")')), 'guest fixture page');
      const list = () => ui.evaluate(() => [...downloadsList.values()].map(({id, name, state, received, total}) =>
        ({ id, name, state, received, total })));
      async function waitItem(name, state, extra = () => true) {
        return waitFor(async () => (await list()).find(d => d.name === name && d.state === state && extra(d)), name + ' ' + state);
      }
      async function clickGuest(id) {
        await ui.evaluate(id => tabs[0].view.executeJavaScript('document.getElementById(' + JSON.stringify(id) + ').click()', true), id);
      }
      await clickGuest('finished');
      const finished = await waitItem(finishedName, 'completed');
      assert.equal(fixture.state.finishedRequests, 1);
      const finishedFile = verifyFile(downloads, finishedName, finishedBody);
      pass('finished-disk', { id: finished.id, ...finishedFile });

      await clickGuest('active');
      const active = await waitItem(activeName, 'progressing', d => d.received > 0 && d.received < d.total);
      assert.equal(active.total, activeBody.length);
      assert.equal(fixture.state.activeRequests, 1);
      assert(fixture.state.activeOpened && !fixture.state.activeClosed && !fixture.state.released);
      assert.equal(fixture.state.sent, prefix.length);
      await ui.bringToFront();
      await ui.evaluate("closePanel(); document.getElementById('btn-downloads').click()");
      await waitFor(() => ui.evaluate("!!document.querySelector('[data-operation=clear]')"), 'Clear finished control');
      pass('real-active-held', { id: active.id, received: active.received, total: active.total });

      async function clear() {
        await ui.focus('[data-operation=clear]');
        assert(await ui.evaluate("document.activeElement === document.querySelector('[data-operation=clear]')"));
        await ui.keyboard.press('Enter');
        await waitFor(() => ui.evaluate("!pendingDownloadControls.has('clear')"), 'clear IPC settled');
      }
      await clear();
      await waitFor(async () => !(await list()).some(d => d.id === finished.id), 'completed row removed');
      const retained = (await list()).find(d => d.id === active.id);
      assert(retained && retained.state === 'progressing', 'Clear removed active download');
      assert(fixture.state.activeOpened && !fixture.state.activeClosed && !fixture.state.released);
      const row = '.download-list .dl[data-download="' + active.id + '"]';
      assert(await ui.evaluate(selector => !!document.querySelector(selector + ' .prog') && !dlBadge.hidden, row));
      await waitFor(() => ui.evaluate("!document.querySelector('[data-operation=clear]')"), 'terminal Clear control gone');
      verifyFile(downloads, finishedName, finishedBody);
      pass('clear-keeps-active', { active: retained.id, finishedRemoved: finished.id });

      assert.equal(await ui.evaluate(id => window.sultan.downloadAction(id, 'forget'), active.id), false);
      assert((await list()).some(d => d.id === active.id && d.state === 'progressing'));
      assert(!fixture.state.activeClosed);
      pass('native-forget-rejected', { id: active.id });

      fixture.release();
      const completed = await waitItem(activeName, 'completed');
      assert.equal(completed.id, active.id, 'Active item replaced instead of completing');
      assert.equal(completed.total, activeBody.length);
      assert.equal(completed.received, activeBody.length);
      assert.equal(fixture.state.activeRequests, 1);
      await waitFor(() => fixture.state.activeClosed, 'real HTTP stream closed');
      const activeFile = verifyFile(downloads, activeName, activeBody);
      pass('active-completes-disk', { id: completed.id, ...activeFile });

      await waitFor(() => ui.evaluate("!!document.querySelector('[data-operation=clear]')"), 'final Clear finished');
      await clear();
      await waitFor(async () => (await list()).length === 0, 'all terminal items cleared');
      assert(await ui.evaluate('dlBadge.hidden'));
      assert.deepEqual(fs.readdirSync(downloads).sort(), [activeName, finishedName]);
      pass('final-clear-keeps-files', {
        finished: verifyFile(downloads, finishedName, finishedBody),
        active: verifyFile(downloads, activeName, activeBody)
      });
      exactRows(evidence.rows);
      await transition(ui, 'window.sultan.quit()');
      assert.deepEqual(await deadline(closed, 'clean native exit'), { code: 0, signal: null });
      evidence.status = 'pass';
    } catch (error) {
      evidence.status = 'fail'; evidence.error = error.message; throw error;
    } finally {
      evidence.http = fixture.state;
      fs.writeFileSync(path.join(dir, target.name + '.log'), log);
      save();
      if (browser) { try { browser.disconnect(); } catch { /* gone */ } }
      if (child && child.pid && !exited) {
        try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 10000 }); }
        catch { child.kill(); }
        await deadline(closed, 'failed process cleanup');
      }
      await fixture.close();
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    }
  }
  assert.deepEqual(all.targets.map(x => [x.target, x.status]), [['source', 'pass'], ['packaged', 'pass']]);
  console.log('NATIVE_DOWNLOAD_COMPLETE ' + JSON.stringify({ head: all.head, product,
    targets: all.targets.map(x => ({ name: x.target, rows: x.rows.length, browser: x.browser })),
    finishedSha256: digest(finishedBody), activeSha256: digest(activeBody) }));
}
if (require.main === module) run().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
module.exports = { assertHosted, exactRows, exactPage, createFixture, listen, verifyFile, required,
  finishedBody, activeBody, prefix };
