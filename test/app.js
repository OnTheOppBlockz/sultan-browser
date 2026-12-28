// Shared by the longer tests: starts Sultan on a data folder, unlocks it, and can kill it like a power cut would.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { errorDetail } = require('./error-detail');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 9400 + process.pid % 5000 * 4; // several tests may run side by side

// `program` is a Sultan source folder or an installed Sultan.exe
async function start(ud, { env = {}, program = ROOT, args = [], idleLock = false } = {}) {
  // Nobody moves the mouse on a test machine, so Sultan would lock itself in the middle of a test
  if (!idleLock && !fs.existsSync(path.join(ud, 'settings.json'))) { fs.mkdirSync(ud, { recursive: true }); fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0}'); }
  const debug = port++;
  const exe = program.endsWith('.exe') ? program : require(path.join(ROOT, 'node_modules', 'electron'));
  const app = spawn(exe, [...(exe === program ? [] : [program]), ...(process.env.TEST_SANDBOX ? [] : ['--no-sandbox']), '--disable-gpu', '--remote-debugging-port=' + debug, '--user-data-dir=' + ud, ...args], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: 'http://localhost:1/none', SULTAN_SITE_LISTS: '{}', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const s = { app, log: '', errors: [], gone: new Promise((r) => app.once('exit', r)) };
  for (const out of [app.stdout, app.stderr]) out.on('data', (d) => { s.log += d; });
  for (let i = 0; i < 120 && !s.browser; i++) { await sleep(500); try { s.browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + debug, defaultViewport: null, protocolTimeout: 120000 }); } catch { /* not up yet */ } }
  if (!s.browser) throw new Error('Sultan did not start: ' + s.log.slice(-400));
  s.find = async (part, tries = 80) => { for (let i = 0; i < tries; i++) { const p = (await s.browser.pages().catch(() => [])).find((x) => x.url().includes(part)); if (p) return p; await sleep(250); } throw new Error('no window: ' + part); };
  s.unlock = async (password, first) => {
    const lock = await s.find('lock.html'); await sleep(800); await lock.evaluate(async () => { await window.sultan.authState(); await new Promise((r) => setTimeout(r, 100)); }); // it knows whether there is a password
    await lock.evaluate((pw, ids) => { for (const id of ids) document.getElementById(id).value = pw; }, password, first ? ['pw', 'pw2'] : ['pw']);
    try { await lock.evaluate(() => document.getElementById('go').click()); } catch { /* the window closes */ }
    s.main = await s.find('index.html');
    s.main.on('pageerror', (e) => s.errors.push(e.message));
    await s.main.waitForFunction(() => typeof tabs !== 'undefined' && tabs.length > 0 && typeof settings !== 'undefined');
    if (!idleLock) await s.main.evaluate(() => saveSetting({ idleMinutes: 0 }));
    await sleep(1500);
    return s.main;
  };
  s.kill = async () => {
    if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ } } else app.kill('SIGKILL');
    await Promise.race([s.gone, sleep(8000)]); s.browser.disconnect(); await sleep(800);
  };
  // Closes Sultan's window, the way people do
  s.quit = async () => {
    s.main.evaluate(() => window.close()).catch(() => {});
    const closed = await Promise.race([s.gone.then(() => true), sleep(12000)]);
    if (!closed) await s.kill(); else { s.browser.disconnect(); await sleep(800); }
    return !!closed;
  };
  return s;
}
const urls = (page) => page.evaluate(() => tabs.map((t) => { try { return t.sleeping ? t.sleepUrl : t.view.getURL(); } catch { return ''; } }));

let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };
const step = async (name, fn, ms = 90000) => { try { const v = await Promise.race([fn(), sleep(ms).then(() => 'no answer in time')]); ok(v === true, name + (v === true ? '' : ' -> ' + JSON.stringify(v))); } catch (e) { ok(false, name + ' -> ' + errorDetail(e, 200)); } };
const done = () => { console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed'); process.exit(failures ? 1 : 0); };
module.exports = { ROOT, sleep, start, urls, ok, step, done };
