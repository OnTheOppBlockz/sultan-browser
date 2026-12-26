// Installs version after version over the same data and checks that nothing gets lost on the way.
// Run:  node test/upgrade.js <older> <newer> ...     each one a Sultan source folder or, on Windows, a Setup.exe
// SULTAN_TEST_EXTENSION: a .zip or .crx to add as soon as a version supports extensions (needs the engine's sandbox: TEST_SANDBOX=1)
const { execFileSync, execSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, start, urls, ok, step, done } = require('./app');

const PORT = 8803, SITE = 'http://localhost:' + PORT, PW = 'upgrade-test-1';
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html', ...(req.url === '/login' ? { 'Set-Cookie': 'who=jo; Path=/; Max-Age=999999' } : {}) });
  res.end('<title>' + (req.url === '/me' ? (/who=jo/.test(req.headers.cookie || '') ? 'signed in' : 'signed out') : req.url) + '</title>');
});
const reg = () => { try { return execSync('reg query "HKCU\\Software\\RegisteredApplications" /v Sultan', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).includes('Sultan'); } catch { return false; } };

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-upgrade-')), ud = path.join(root, 'data'), cloud = path.join(root, 'cloud'), into = path.join(root, 'app');
  fs.mkdirSync(cloud);
  const versions = process.argv.slice(2).map((v) => path.resolve(v));
  let first = true, synced = false, extension = false;
  for (const v of versions) {
    let program = v;
    if (v.endsWith('.exe')) { execFileSync(v, ['/S', '/D=' + into], { timeout: 240000 }); program = path.join(into, 'Sultan.exe'); for (let i = 0; i < 60 && !fs.existsSync(program); i++) await sleep(1000); }
    const open = () => start(ud, { program, idleLock: true, env: { SULTAN_DIALOG_PATH: cloud, ...(process.env.SULTAN_TEST_EXTENSION ? { SULTAN_EXTENSION_PATH: process.env.SULTAN_TEST_EXTENSION } : {}) } });
    let s = await open(), m = await s.unlock(PW, first);
    console.log('--- ' + path.basename(v));
    if (first) {
      await m.evaluate(async (u) => {
        await saveSetting({ restoreTabs: true, idleMinutes: 60, wallpaper: 'dunes' });
        favorites = await window.sultan.vaultAdd({ title: 'Old favorite', url: 'https://old.test/' });
        await window.sultan.loginsSave({ origin: 'https://shop.test', username: 'jo', password: 'p\u00e4ss-1' });
        await window.sultan.laterAdd({ url: 'https://film.test/', title: 'Film' });
        for (const p of ['/login', '/a', '/b']) newTab(u + p);
      }, SITE);
      await sleep(2500);
    } else {
      await step('everything from before the update is there', async () => {
        const have = await m.evaluate(async () => ({ fav: favorites.some((f) => f.title === 'Old favorite'), later: (await window.sultan.laterList()).some((w) => w.title === 'Film'), idle: settings.idleMinutes, wall: settings.wallpaper, tabs: settings.restoreTabs,
          pw: ((r) => r && r.password || r)(await window.sultan.loginsReveal({ origin: 'https://shop.test', username: 'jo' })) }));
        const u = await urls(m);
        await m.evaluate((x) => { newTab(x); }, SITE + '/me'); await sleep(2000);
        const inside = await m.evaluate(() => tabs.some((t) => t.title === 'signed in'));
        await m.evaluate(() => closeTab(tabs.at(-1).id));
        // Versions before 2.8.0 could lose a sign-in while closing; nothing the next version does can bring it back
        if (!inside) { console.log('  the previous version lost the sign-in while closing'); await m.evaluate((x) => { newTab(x); }, SITE + '/login'); await sleep(1500); await m.evaluate(() => closeTab(tabs.at(-1).id)); }
        return (have.fav && have.later && have.idle === 60 && have.wall === 'dunes' && have.pw === 'p\u00e4ss-1' && ['/a', '/b'].every((p) => u.some((x) => x.endsWith(p)))) || { have, u, inside };
      });
      if (synced) await step('sync is still on and working', async () => { await m.evaluate(async (t) => { favorites = await window.sultan.vaultAdd({ title: t, url: 'https://' + t + '.test/' }); }, 'sync' + versions.indexOf(v)); const before = fs.statSync(path.join(cloud, fs.readdirSync(cloud).find((f) => f.endsWith('.sultansync')))).mtimeMs; await sleep(6000); const st = await m.evaluate(() => window.sultan.syncStatus()); return (st.on && !st.error && fs.statSync(path.join(cloud, fs.readdirSync(cloud).find((f) => f.endsWith('.sultansync')))).mtimeMs > before) || st; });
      if (extension) await step('the extension is still there and on', async () => { const l = await m.evaluate(() => window.sultan.extList()); return (l.length === 1 && l[0].on && !l[0].error) || l; });
    }
    if (!synced && await m.evaluate(() => !!window.sultan.syncStart)) await step('sync is switched on in this version', async () => { const r = await m.evaluate(() => window.sultan.syncStart()); synced = r.ok; return r.ok || r; });
    if (!extension && process.env.SULTAN_TEST_EXTENSION && await m.evaluate(() => !!window.sultan.extInstall)) await step('an extension is added in this version', async () => {
      await m.evaluate(async () => { await saveSetting({ extensions: true }); }); await sleep(500); await s.quit(); s = await open(); m = await s.unlock(PW);
      const r = await m.evaluate(() => window.sultan.extInstall()); extension = r.ok; return r.ok || r;
    });
    ok(!s.errors.length, 'no script errors ' + s.errors.slice(0, 3).join(' / '));
    ok(await s.quit(), 'it closes by itself');
    if (v === versions.at(-1) && !first) await step('the new version keeps you signed in, every time', async () => {
      for (let i = 0; i < 4; i++) {
        s = await open(); m = await s.unlock(PW); await m.evaluate((x) => { newTab(x); }, SITE + '/me'); await sleep(2000);
        const inside = await m.evaluate(() => tabs.some((t) => t.title === 'signed in')); await m.evaluate((x) => { newTab(x); }, SITE + '/login'); await sleep(500 + i * 900); await s.quit();
        if (!inside) return 'signed out at start ' + (i + 1);
      }
      return true;
    }, 180000);
    if (v === versions.at(-1)) { // for information only: a test machine may have messages switched off
      s = await open(); m = await s.unlock(PW); await m.evaluate(async (x) => { await window.sultan.permSet('localhost', 'notifications', 'allow'); newTab(x); }, SITE + '/note'); await sleep(2500);
      console.log('NOTE  a message from a site: ' + await m.evaluate(() => Promise.race([current().view.executeJavaScript('new Promise((r) => { const n = new Notification("Hello"); n.onshow = () => r("shown"); n.onerror = () => r("refused by Windows"); })'), new Promise((r) => setTimeout(() => r('no answer'), 8000))])).catch((e) => e.message));
      await s.quit();
    }
    first = false;
  }
  if (process.platform === 'win32' && fs.existsSync(into)) {
    await step('removing Sultan takes it off the Windows list of browsers and leaves your data alone', async () => {
      await require('../default-browser').register(path.join(into, 'Sultan.exe')); if (!reg()) return 'was never listed';
      execFileSync(path.join(into, fs.readdirSync(into).find((f) => /^uninstall.*\.exe$/i.test(f))), ['/S', '/currentuser', '_?=' + into], { timeout: 120000 }); await sleep(3000);
      return (!reg() && fs.existsSync(path.join(ud, 'vault.bin'))) || { listed: reg() };
    }, 180000);
  }
  const why = path.join(ud, 'why-sultan-stopped.txt'); if (fs.existsSync(why)) console.log('NOTE  why Sultan stopped or locked:\n' + fs.readFileSync(why, 'utf8'));
  server.close(); try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.error('FAIL ', e && e.stack); process.exit(1); });
