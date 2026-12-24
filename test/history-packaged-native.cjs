'use strict';
// Hosted Windows verification only: real unpacked Sultan.exe, disposable profile, local CDP.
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

const root = path.resolve(__dirname, '..');
const parent = '30817af93c8ef08f3f5412170b2800caadd268fd';
const product = '795fb418d0a99fe3b3a4c6bf321202853b12e3e9';
const branch = 'refs/heads/verify/windows/astra7-history-packaged';
const markers = ['reopened-panel', 'lock-unlock', 'process-restart', 'memory-only-deletion',
  'reenable-lock', 'reenable-restart'];
const fixtures = {
  deleted: 'https://fixture-delete.invalid/',
  retained: 'https://fixture-retain.invalid/',
  memory: 'https://fixture-memory.invalid/'
};

function assertHosted(platform, env) {
  assert.equal(platform, 'win32', 'Packaged check requires Windows');
  assert.equal(env.GITHUB_ACTIONS, 'true', 'Do not run against a personal profile');
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted', 'Requires disposable hosted runner');
  assert.equal(env.GITHUB_REF, branch, 'Verification branch only');
}
function packagePaths(base, requested) {
  assert(requested && path.isAbsolute(requested), 'Explicit unpacked executable required');
  const exe = path.join(base, 'dist', 'win-unpacked', 'Sultan.exe');
  assert.equal(fs.realpathSync(requested), fs.realpathSync(exe), 'Wrong packaged executable');
  assert(fs.statSync(exe).isFile(), 'Missing packaged executable');
  const asar = path.join(path.dirname(exe), 'resources', 'app.asar');
  assert(fs.statSync(asar).isFile(), 'Missing packaged asar');
  return { exe: fs.realpathSync(exe), asar: fs.realpathSync(asar) };
}
function exactRows(rows) {
  assert.deepEqual(rows.map(x => x.name), markers);
  assert(rows.every(x => x.status === 'pass'));
}
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const digestFile = file => sha256(fs.readFileSync(file));
function samePath(a, b) { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(); }
function packagedPage(url, asar, page) {
  try {
    return samePath(fileURLToPath(url), path.join(asar, page + '.html'));
  } catch { return false; }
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
  const until = Date.now() + ms;
  // Do not swallow assertion failures or unexpected protocol errors.
  do {
    const result = await fn();
    if (result) return result;
    await delay(100);
  } while (Date.now() < until);
  throw Error('Timed out: ' + label);
}
async function withDeadline(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Timed out: ' + label)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
async function transition(page, expression) {
  try { await page.evaluate(expression); }
  catch (e) {
    // Successful unlock/lock destroys the old target. Subsequent gates require the
    // actual expected new target, not merely a rejected command.
    if (!page.isClosed() && !/Target closed|Session closed|Execution context was destroyed/i.test(e.message)) throw e;
  }
}
function vaultState(profile) {
  const vault = path.join(profile, 'vault.bin');
  assert(fs.statSync(path.join(profile, 'auth.json')).isFile(), 'No auth file in isolated profile');
  const bytes = fs.readFileSync(vault);
  assert(bytes.length > 32, 'No encrypted vault in isolated profile');
  for (const url of Object.values(fixtures)) assert(!bytes.includes(Buffer.from(url)), 'Plaintext fixture in vault');
  return { bytes: bytes.length, sha256: sha256(bytes) };
}

async function run() {
  assertHosted(process.platform, process.env);
  assert(samePath(root, process.env.GITHUB_WORKSPACE), 'Wrong checkout directory');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD^'), parent, 'Wrong verification parent');
  assert.equal(git('merge-base', product, parent), product, 'Wrong shipping candidate ancestry');
  assert.equal(git('rev-list', '--count', product + '..' + parent), '4');
  assert.deepEqual(git('diff', '--name-only', product, parent).split(/\r?\n/).sort(),
    ['.github/workflows/windows-verification.yml', 'test/history-native.cjs',
      'test/history-reopen-baseline.js', 'test/smoke.js']);
  assert.deepEqual(git('diff', '--name-only', parent, 'HEAD').split(/\r?\n/).sort(),
    ['test/history-packaged-native-check.cjs', 'test/history-packaged-native.cjs', 'test/smoke.js']);
  assert.equal(git('diff', '--name-only', 'HEAD'), '', 'Tracked product inputs changed before packaged check');
  const { exe, asar } = packagePaths(root, process.env.SULTAN_SMOKE_EXE);
  const puppeteer = require('puppeteer-core');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-packaged-history-'));
  const server = http.createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.end('! local verification filter list\n');
  });
  const dir = path.join(root, 'evidence', 'history-packaged');
  fs.mkdirSync(dir);
  const evidence = { head: git('rev-parse', 'HEAD'), parent, product, executable: exe,
    exeSha256: digestFile(exe), asarSha256: digestFile(asar), profile, phases: [], rows: [] };
  const save = () => fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(evidence, null, 2));
  function pass(name) {
    evidence.rows.push({ name, status: 'pass' }); save();
    console.log('PACKAGED_HISTORY_PASS ' + name);
  }
  save();
  try {
    const filterPort = await listen(server);
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
      startPage: 'sultan', widevine: false, autoUpdate: false, restoreTabs: false,
      animations: 'off', adblock: false, clearClipboard: false, blurOnFocusLoss: false,
      lockOnMinimize: false, lockOnSleep: false, keepSignedIn: false, keepHistory: true,
      language: 'en-US', langV: 1
    }));
    for (const name of ['seed', 'restart', 'final-restart']) {
      const port = await freePort();
      let browser, log = '', exited = false;
      const child = spawn(exe, [
        '--user-data-dir=' + profile, '--disable-gpu', '--disable-component-update',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port
      ], { cwd: path.dirname(exe), stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FAKE_UPDATE: 'history-test',
          SULTAN_FILTER_LISTS: 'http://127.0.0.1:' + filterPort + '/list' } });
      const closed = new Promise(resolve => {
        child.once('error', error => { exited = true; resolve({ error: error.message }); });
        child.once('close', (code, signal) => { exited = true; resolve({ code, signal }); });
      });
      // Bound the diagnostic output from this disposable process.
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', data => { log = (log + data.toString()).slice(-262144); });
      }
      const phase = { name, pid: child.pid, port, status: 'running' };
      evidence.phases.push(phase); save();
      try {
        browser = await waitFor(async () => {
          assert(!exited, 'Packaged process exited before debugging connection');
          try {
            return await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + port,
              defaultViewport: null, protocolTimeout: 20000 });
          } catch { return false; }
        }, 'packaged CDP');
        phase.browser = await browser.version();
        assert.match(phase.browser, /(?:Chrome|Electron)\//i);
        const getPage = page => waitFor(async () => (await browser.pages())
          .find(p => !p.isClosed() && packagedPage(p.url(), asar, page)), 'packaged ' + page);
        async function unlock(first) {
          const lock = await getPage('lock');
          await waitFor(() => lock.evaluate(first ? 'typeof setupMode !== "undefined" && setupMode' :
            'typeof subtitle !== "undefined" && subtitle.textContent.includes("Enter")'), 'lock form');
          await lock.bringToFront();
          await transition(lock, "pw.value = pw2.value = 'local-test-123'; go.click()");
          const ui = await getPage('index');
          await waitFor(() => ui.evaluate('typeof interfaceReady !== "undefined" && interfaceReady'), 'shell ready');
          await ui.bringToFront();
          assert.equal(await ui.evaluate('mode'), 'real');
          return ui;
        }
        let ui = await unlock(name === 'seed');
        const js = code => ui.evaluate(code);
        const urls = () => js('history.map(h => h.url)');
        async function has(expected, absent) {
          const actual = await urls();
          for (const url of expected) assert(actual.includes(url), 'Missing fixture ' + url);
          for (const url of absent) assert(!actual.includes(url), 'Unexpected retained fixture ' + url);
        }
        async function lockAndUnlock() {
          const previous = ui;
          await transition(ui, 'window.sultan.lock()');
          await getPage('lock');
          await waitFor(() => previous.isClosed(), 'old shell closed');
          ui = await unlock(false);
          assert.notEqual(ui, previous, 'New shell required');
        }
        async function openHistory() {
          await js("closePanel(); document.getElementById('btn-history').click()");
          await waitFor(() => js("!!document.querySelector('.history-controls input')"), 'History controls');
        }

        if (name === 'seed') {
          assert.equal(await js('settings.keepHistory'), true);
          assert.equal(await js(`(async () => {
            remember(${JSON.stringify(fixtures.deleted)}, 'Fixture delete');
            remember(${JSON.stringify(fixtures.retained)}, 'Fixture retain');
            clearTimeout(historyTimer);
            return window.sultan.historyKeep(history.slice());
          })()`), true);
          await has([fixtures.deleted, fixtures.retained], []);
          phase.seedVault = vaultState(profile); save();
          await openHistory();
          assert.deepEqual(await js(`(() => {
            const f = document.querySelector('.history-controls input');
            f.value = 'fixture-delete'; f.dispatchEvent(new Event('input'));
            document.querySelector('.history-list .btn').click();
            document.querySelector('.history-question button:last-child').click();
            const pending = !!historyDeletion;
            closePanel(); document.getElementById('btn-history').click();
            const again = document.querySelector('.history-controls input');
            again.value = 'fixture-delete'; again.dispatchEvent(new Event('input'));
            document.querySelector('.history-list .btn').focus();
            return [pending, document.querySelectorAll('.history-list .hist').length];
          })()`), [true, 1]);
          await waitFor(() => js('historyDeletion === null'), 'real history IPC save');
          assert.deepEqual(await js(`[
            document.querySelectorAll('.history-list .hist').length,
            document.querySelector('.history-controls input').value,
            document.activeElement === document.querySelector('.history-controls input')
          ]`), [0, 'fixture-delete', true]);
          await has([fixtures.retained], [fixtures.deleted]);
          phase.deletedVault = vaultState(profile);
          assert.notEqual(phase.deletedVault.sha256, phase.seedVault.sha256, 'Vault did not change');
          pass('reopened-panel');
          await lockAndUnlock();
          await has([fixtures.retained], [fixtures.deleted]);
          pass('lock-unlock');
        } else if (name === 'restart') {
          assert.equal(await js('settings.keepHistory'), true);
          await has([fixtures.retained], [fixtures.deleted]);
          pass('process-restart');
          await js('saveSetting({ keepHistory: false })');
          assert.equal(await js('settings.keepHistory'), false);
          assert.equal(JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).keepHistory, false);
          await js(`remember(${JSON.stringify(fixtures.memory)}, 'Fixture memory');`);
          await openHistory();
          await has([fixtures.memory, fixtures.retained], [fixtures.deleted]);
          await js(`(() => {
            const f = document.querySelector('.history-controls input');
            f.value = 'fixture-memory'; f.dispatchEvent(new Event('input'));
            document.querySelector('.history-list .btn').click();
            document.querySelector('.history-question button:last-child').click();
          })()`);
          await has([fixtures.retained], [fixtures.memory, fixtures.deleted]);
          pass('memory-only-deletion');
          await lockAndUnlock();
          await has([], Object.values(fixtures));
          await js('saveSetting({ keepHistory: true })');
          assert.equal(await js('settings.keepHistory'), true);
          await lockAndUnlock();
          await has([], Object.values(fixtures));
          pass('reenable-lock');
        } else {
          assert.equal(await js('settings.keepHistory'), true);
          await has([], Object.values(fixtures));
          vaultState(profile);
          pass('reenable-restart');
        }
        // Real packaged IPC invokes app.quit; a normal zero exit is mandatory.
        await transition(ui, 'window.sultan.quit()');
        const result = await withDeadline(closed, 15000, 'clean packaged exit');
        assert.deepEqual(result, { code: 0, signal: null });
        phase.exit = result;
        phase.vault = vaultState(profile);
        phase.status = 'pass';
      } catch (error) {
        phase.status = 'fail'; phase.error = error.message;
        throw error;
      } finally {
        if (browser) { try { browser.disconnect(); } catch { /* disconnected */ } }
        if (!exited && child.pid) {
          // Failure cleanup only; never use termination as a passing restart.
          try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 10000 }); }
          catch { child.kill(); }
          await withDeadline(closed, 15000, 'failed process cleanup');
        }
        fs.writeFileSync(path.join(dir, name + '.log'), log);
        save();
      }
    }
    exactRows(evidence.rows);
    assert.deepEqual(evidence.phases.map(p => [p.name, p.status]),
      [['seed', 'pass'], ['restart', 'pass'], ['final-restart', 'pass']]);
    console.log('PACKAGED_HISTORY_COMPLETE ' + JSON.stringify({
      head: evidence.head, product, rows: evidence.rows.length, phases: evidence.phases.length,
      browser: evidence.phases.map(p => p.browser), exeSha256: evidence.exeSha256, asarSha256: evidence.asarSha256
    }));
  } finally {
    server.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}
if (require.main === module) run().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
module.exports = { assertHosted, packagePaths, packagedPage, exactRows, markers };
