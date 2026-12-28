// Chrome switcher's first hour. Native: PART=onboard|import|browse-signin|download|update|second-pc node test/native-first-hour.js
// Run on an English desktop with the repository's sandbox-enabled native runner.
// --self-check exercises ONLY the synthetic files and localhost HTTP server; never a native PASS.
// All profiles and downloaded/exported files are disposable. No real account, cloud, installer or update is used.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const PARTS = ['onboard', 'import', 'browse-signin', 'download', 'update', 'second-pc'];
const USER = 'first-hour@example.test';
const FIXTURE_PASSWORD = 'first-hour-fake-site-only';
const LOCK_PASSWORD = 'first-hour-disposable-profile';
const BOOKMARK = 'First hour fixture favorite';
const DOWNLOAD = 'first-hour.txt';
const BODY = 'Sultan first-hour disposable download.\n';
const READY_VERSION = '99.0.0'; // display fixture, not an actual release
const form = '<!doctype html><title>First hour sign-in</title><body style="margin:32px">' +
  '<h1>Local fixture sign-in</h1><form action="/signed-in" method="post">' +
  '<label>Email <input name="username" type="email" autocomplete="username" required></label><br>' +
  '<label>Password <input name="password" type="password" autocomplete="current-password" required></label><br>' +
  '<button>Sign in</button></form></body>';
function makeServer() {
  let successfulPosts = 0;
  const server = http.createServer((req, res) => {
    const reply = (code, body, type = 'text/html; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body);
    };
    if (req.method === 'GET' && req.url === '/') return reply(200,
      '<!doctype html><title>First hour home</title><h1>Local first hour</h1><a href="/signin">Sign in</a><p><a href="/download">Download sample</a></p>');
    if (req.method === 'GET' && req.url === '/signin') return reply(200, form);
    if (req.method === 'POST' && req.url === '/signed-in') {
      let body = '';
      req.on('data', chunk => { body += chunk; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        const fields = new URLSearchParams(body);
        const accepted = fields.get('username') === USER && fields.get('password') === FIXTURE_PASSWORD;
        if (accepted) successfulPosts++;
        reply(accepted ? 200 : 400, '<!doctype html><title>' +
          (accepted ? 'Fixture signed in' : 'Fixture sign-in failed') + '</title><p>Local test only.</p>');
      });
      return;
    }
    if (req.method === 'GET' && req.url === '/download') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="' + DOWNLOAD + '"', 'Cache-Control': 'no-store' });
      return res.end(BODY);
    }
    reply(404, 'Not found', 'text/plain');
  });
  return { server, get posts() { return successfulPosts; } };
}
async function fixture(dir) {
  const local = makeServer();
  await new Promise((resolve, reject) => {
    local.server.once('error', reject); local.server.listen(0, '127.0.0.1', resolve);
  });
  const site = 'http://127.0.0.1:' + local.server.address().port;
  const bookmarks = path.join(dir, 'chrome-bookmarks.html'), passwords = path.join(dir, 'chrome-passwords.csv');
  const downloads = path.join(dir, 'Downloads'), syncFolder = path.join(dir, 'sync-folder');
  fs.mkdirSync(downloads); fs.mkdirSync(syncFolder);
  fs.writeFileSync(bookmarks, '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n<DT><A HREF="' + site + '/">' + BOOKMARK + '</A>\n</DL><p>\n');
  fs.writeFileSync(passwords, 'name,url,username,password\nFixture,' + site + '/signin,' + USER + ',' + FIXTURE_PASSWORD + '\n');
  // Existing native download-folder test uses the same app.getPath fixture. Redirect only
  // Downloads, not Electron's security settings or any other path.
  const hook = path.join(dir, 'fixture-download-dir.js');
  fs.writeFileSync(hook, "const M=require('module'),load=M._load; M._load=function(n,...r){const x=load.call(this,n,...r);if(n==='electron'&&x.app&&!x.app.firstHourDownloadDir){x.app.firstHourDownloadDir=true;const get=x.app.getPath.bind(x.app);x.app.getPath=k=>k==='downloads'?process.env.FIRST_HOUR_DOWNLOADS:get(k);}return x;};\n");
  return { local, site, bookmarks, passwords, downloads, syncFolder, hook };
}
async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise(resolve => server.close(resolve));
}
async function selfCheck() {
  assert.equal(new Set(PARTS).size, 6);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-first-hour-fixtures-'));
  let f;
  try {
    f = await fixture(dir);
    assert(fs.readFileSync(f.bookmarks, 'utf8').includes('HREF="' + f.site + '/">' + BOOKMARK));
    assert.equal(fs.readFileSync(f.passwords, 'utf8').trim().split('\n').length, 2);
    assert.equal(fs.readFileSync(f.passwords, 'utf8').trim().split('\n')[1].split(',').length, 4);
    assert.equal((await fetch(f.site + '/')).status, 200);
    assert.match(await (await fetch(f.site + '/signin')).text(), /method="post"/);
    const post = values => fetch(f.site + '/signed-in', { method: 'POST', body: new URLSearchParams(values) });
    assert.equal((await post({ username: USER, password: 'wrong-fixture' })).status, 400);
    assert.equal(f.local.posts, 0);
    assert.match(await (await post({ username: USER, password: FIXTURE_PASSWORD })).text(), /Fixture signed in/);
    assert.equal(f.local.posts, 1);
    const download = await fetch(f.site + '/download');
    assert.equal(download.headers.get('content-disposition'), 'attachment; filename="' + DOWNLOAD + '"');
    assert.equal(await download.text(), BODY);
    assert.equal((await fetch(f.site + '/other')).status, 404);
    console.log('PASS six parts; local bookmarks, CSV, site, sign-in success/failure, downloadable bytes, 404 (fixture checks only)');
  } finally { if (f) await closeServer(f.local.server); fs.rmSync(dir, { recursive: true, force: true }); }
}

async function native(part, dir) {
  const { start, sleep } = require('./app');
  const f = await fixture(dir);
  const profile = path.join(dir, 'profile');
  let app, page;
  const wait = (fn, ...args) => page.waitForFunction(fn, { timeout: 8500 }, ...args);
  async function open(ud, first, env = {}) {
    console.log('RUN open disposable profile (' + (first ? 'new' : 'existing') + ')');
    app = await start(ud, { idleLock: true, env });
    page = await app.unlock(LOCK_PASSWORD, first);
    await sleep(900); // the window has just opened
    await page.evaluate(() => saveSetting({ idleMinutes: 0 })); // nobody touches a test machine: Sultan would rightly lock
  }
  async function quit() {
    assert.equal(app.errors.length, 0, 'shell page errors');
    assert(await app.quit(), 'normal quit did not finish');
    app = null;
  }
  async function label(name, parent = 'body') {
    console.log('RUN click: ' + name);
    await wait((name, parent) => [...document.querySelectorAll(parent + ' button')].some(b =>
      b.textContent.trim() === name && !b.disabled && b.getClientRects().length), name, parent);
    await sleep(400); // a panel that just opened: on Windows a faster click still reaches the page behind it
    const handle = await page.evaluateHandle((name, parent) => [...document.querySelectorAll(parent + ' button')].find(b =>
      b.textContent.trim() === name && !b.disabled && b.getClientRects().length), name, parent);
    const button = handle.asElement();
    assert(button, 'expected visible button');
    try { await button.click(); } finally { await handle.dispose(); }
  }
  const visible = selector => page.waitForSelector(selector, { visible: true, timeout: 8500 });
  async function favoriteImport() {
    await page.click('#btn-favs');
    await label('Import bookmarks');
    await wait((title, url) => favorites.some(b => b.title === title && b.url === url), BOOKMARK, f.site + '/');
    const search = 'input[placeholder="Search favorites"]';
    await visible(search); await sleep(400); await page.type(search, BOOKMARK);
    await wait(title => document.body.innerText.includes(title), BOOKMARK);
  }
  async function lockSettings() {
    await page.click('#btn-settings');
    await visible('[data-category="lock"]');
    await sleep(400);
    await page.click('[data-category="lock"]');
  }
  async function guestTitle(title) {
    console.log('RUN expected page: ' + title);
    await wait(title => current().view && current().view.executeJavaScript('document.title').then(t => t === title).catch(() => false), title);
    await sleep(700);
  }
  async function go(url, title) {
    await page.click('#url');
    await page.keyboard.down('Control'); await page.keyboard.press('A'); await page.keyboard.up('Control');
    await page.keyboard.type(url); await page.keyboard.press('Enter');
    await guestTitle(title);
  }
  async function guestClick(selector) {
    const p = await page.evaluate(async selector => {
      const view = current().view;
      const box = view.getBoundingClientRect();
      const pos = await view.executeJavaScript('(() => {const e=document.querySelector(' + JSON.stringify(selector) + ');if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
      return pos && [box.x + pos[0], box.y + pos[1]];
    }, selector);
    assert(p, 'fixture control absent');
    await page.mouse.click(...p);
  }
  try {
    if (part === 'onboard') {
      await open(profile, true, { SULTAN_SKIP_TOUR: '' });
      await visible('.tour');
      await label('Create recovery key', '.tour');
      await label('Create recovery key', '#modal-body');
      await visible('#modal-body .recovery-key');
      // Don't copy, read or print the synthetic key.
      await label('I’ve saved it', '#modal-body');
      await wait(() => document.querySelector('#modal-body').innerText.includes('Recovery key created'));
      await page.click('#modal-close');
      assert(await page.evaluate(() => document.querySelector('#nagbar').hidden));
      console.log('PASS first password setup, welcome guide and recovery key acknowledgement');
      console.log('MANUAL packaged install, OS prompts and storing the key safely');
    } else if (part === 'import') {
      // Existing chooser fixture accepts exactly one disposable path per process.
      await open(profile, true, { SULTAN_DIALOG_PATH: f.bookmarks });
      await favoriteImport(); await quit();
      await open(profile, false, { SULTAN_DIALOG_PATH: f.passwords });
      await page.click('#btn-logins');
      await label('Import from a CSV file…');
      await wait(user => document.body.innerText.includes('Imported 1 login.') && document.body.innerText.includes(user), USER);
      assert(fs.existsSync(f.passwords), 'import must not erase the file without confirmation');
      await label('Delete the file');
      await wait(() => document.body.innerText.includes('The file was deleted.'));
      assert(!fs.existsSync(f.passwords), 'fixture CSV should be explicitly deleted');
      console.log('PASS Chrome-format favorite and password migration, CSV warning and confirmed deletion');
      console.log('MANUAL actual export from Chrome and native file chooser');
    } else if (part === 'browse-signin') {
      await open(profile, true);
      await go(f.site + '/', 'First hour home');
      await guestClick('a[href="/signin"]'); await guestTitle('First hour sign-in');
      await guestClick('[name=username]'); await page.keyboard.type(USER);
      await guestClick('[name=password]'); await page.keyboard.type(FIXTURE_PASSWORD);
      await guestClick('button'); await guestTitle('Fixture signed in');
      assert.equal(f.local.posts, 1);
      console.log('PASS first address, link navigation and manually entered local sign-in');
      console.log('MANUAL real-world HTTPS login/autofill, with a test account only');
    } else if (part === 'download') {
      await open(profile, true, { NODE_OPTIONS: '--require "' + f.hook.replace(/\\/g, '/') + '"', FIRST_HOUR_DOWNLOADS: f.downloads });
      await go(f.site + '/', 'First hour home');
      await guestClick('a[href="/download"]');
      const target = path.join(f.downloads, DOWNLOAD);
      for (let n = 0; n < 36 && !fs.existsSync(target); n++) await sleep(250);
      assert.equal(fs.readFileSync(target, 'utf8'), BODY);
      await page.click('#btn-downloads');
      await wait(name => [...document.querySelectorAll('.dl')].some(row => row.innerText.includes(name)), DOWNLOAD);
      console.log('PASS fixture download bytes and visible Downloads entry');
      console.log('MANUAL native Downloads path, OS scan and Open in folder');
    } else if (part === 'update') {
      await open(profile, true, { SULTAN_FAKE_UPDATE: READY_VERSION });
      await visible('#updatebar');
      assert(await page.evaluate(v => document.querySelector('#updatebar-text').innerText.includes(v), READY_VERSION));
      await visible('#updatebar-go');
      await sleep(400);
      await page.click('#updatebar-later');
      await wait(() => document.querySelector('#updatebar').hidden);
      console.log('PASS available-update message, Restart now affordance and Later dismissal');
      console.log('MANUAL signed packaged update and retained data after restart; no install performed');
    } else if (part === 'second-pc') {
      // Both profiles use only the same disposable local folder. Never a real cloud account.
      await open(profile, true, { SULTAN_DIALOG_PATH: f.bookmarks });
      await favoriteImport(); await quit();
      await open(profile, false, { SULTAN_DIALOG_PATH: f.syncFolder });
      await lockSettings();
      await label('Set up on the first PC…', '#modal-body');
      await visible('#modal-body .recovery-key');
      // Transfer only this artificial profile's displayed sync code directly to the second
      // disposable profile, in memory. Do not log, persist or use the system clipboard.
      const code = await page.$eval('#modal-body .recovery-key', el => el.textContent.trim());
      assert(code.length > 0, 'fixture sync code not shown');
      await quit();
      await open(path.join(dir, 'second-profile'), true, { SULTAN_DIALOG_PATH: f.syncFolder });
      await lockSettings();
      const field = 'input[placeholder="Sync code from your other PC"]';
      await visible(field); await sleep(400); await page.type(field, code);
      await label('Join with a code…', '#modal-body');
      await wait(() => document.querySelector('#modal-body').innerText.includes('Sync is on'));
      await page.click('#modal-close');
      await page.click('#btn-favs');
      const search = 'input[placeholder="Search favorites"]';
      await visible(search); await sleep(400); await page.type(search, BOOKMARK);
      await wait(title => [...document.querySelectorAll('button')].some(b => b.innerText.trim() === title) || document.body.innerText.includes(title), BOOKMARK);
      console.log('PASS first-PC setup, second disposable PC join and visible migrated favorite');
      console.log('MANUAL cloud-provider propagation and separate-machine account setup');
    }
    await quit();
  } finally {
    if (app) await app.kill().catch(() => {});
    await closeServer(f.local.server);
  }
}

async function main() {
  const part = process.env.PART;
  if (process.argv.includes('--self-check') || process.argv.includes('--fixtures-only')) return selfCheck();
  assert(PARTS.includes(part), 'Set PART to one of: ' + PARTS.join(', '));
  if (process.argv.includes('--child')) return native(part, process.argv[process.argv.indexOf('--child') + 1]);
  // One bounded attempt per independently runnable stage. Kill only the spawned test tree.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-first-hour-native-'));
  const child = spawn(process.execPath, [__filename, '--child', dir], { stdio: 'inherit', env: { ...process.env }, detached: process.platform !== 'win32' });
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    console.error('FAIL native part exceeded 57s: ' + part);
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
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
  }
}
main().catch(error => {
  // Avoid printing test inputs, local key material or complete app logs.
  console.error('FAIL first-hour ' + (process.env.PART || 'fixture') + ': ' + (error.name || 'Error') + ' ' + (/first-hour\.js:\d+/.exec((error.stack || '').split('\n').filter((l) => /first-hour/.test(l)).slice(-2).join(' ')) || '') + ' ' + String(error.message).slice(0, 120));
  process.exitCode = 1;
});
