// Crashes, power cuts and damaged files: what you had must come back.
// Run:  xvfb-run -a node test/recovery.js        (Linux)   or   node test/recovery.js   (Windows)
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, start, urls, ok, step, done } = require('./app');

const PORT = 8799, SITE = 'http://localhost:' + PORT, PW = 'recovery-test-1';
const server = http.createServer((req, res) => {
  const signedIn = /who=jo/.test(req.headers.cookie || '');
  res.writeHead(200, { 'Content-Type': 'text/html', ...(req.url === '/login' ? { 'Set-Cookie': 'who=jo; Path=/; Max-Age=999999' } : {}) });
  res.end('<title>' + (req.url === '/me' ? (signedIn ? 'signed in' : 'signed out') : req.url) + '</title>' + req.url);
});

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-recovery-'));
  const add = (m, title) => m.evaluate(async (t, u) => { favorites = await window.sultan.vaultAdd({ title: t, url: u }); }, title, SITE + '/fav-' + title);
  const names = (m) => m.evaluate(() => favorites.map((f) => f.title));
  const titles = (m) => m.evaluate(() => tabs.map((t) => { try { return t.view.getTitle(); } catch { return ''; } }));
  let s = await start(ud), m = await s.unlock(PW, true);

  await m.evaluate(async () => { await saveSetting({ restoreTabs: true }); });
  await add(m, 'one');
  await m.evaluate(() => window.sultan.loginsSave({ origin: 'https://shop.test', username: 'jo', password: 'secret-1' }));
  await m.evaluate((u) => { for (const p of ['/login', '/a', '/b', '/c']) newTab(u + p); }, SITE);

  await step('one page crashes: it says so, the other tabs carry on, and a reload brings it back', async () => {
    await sleep(2500);
    const wc = (await s.browser.targets()).find((t) => t.type() === 'webview' && t.url().endsWith('/b'));
    const c = await wc.createCDPSession(); c.send('Page.crash').catch(() => {});
    await sleep(2500);
    const after = await urls(m); if (!after.some((u) => u.includes('error.html'))) return after;
    if (!(await m.evaluate(() => tabs.some((t) => t.view && t.view.getURL().endsWith('/a'))))) return 'other tab gone';
    const e = (await s.browser.targets()).find((t) => t.type() === 'webview' && t.url().includes('error.html') && t.url().includes('%2Fb'));
    await m.evaluate((u) => { const t = tabs.find((x) => x.view && x.view.getURL().includes('error.html') && x.view.getURL().includes('%2Fb')); t.view.loadURL(u); }, SITE + '/b');
    await sleep(1200); return (!!e && (await urls(m)).some((u) => u.endsWith('/b'))) || 'did not come back';
  });

  await step('the graphics and network parts crash: pages still load', async () => {
    const c = await s.browser.target().createCDPSession();
    c.send('Browser.crashGpuProcess').catch(() => {});
    if (process.platform !== 'win32') { try { require('child_process').execSync(`pkill -KILL -f -- '--type=utility.*network.*${path.basename(ud)}'`); } catch { /* none */ } }
    await sleep(2500); await m.evaluate((u) => { newTab(u); }, SITE + '/after-gpu'); await sleep(2500);
    return (await titles(m)).includes('/after-gpu') || (await titles(m));
  });
  await step('and you are still signed in', async () => { await m.evaluate((x) => { newTab(x); }, SITE + '/me'); await sleep(2000); return (await titles(m)).includes('signed in') || (await titles(m)); });

  await step("Sultan's own window crashes: it locks, and your tabs are back after unlocking", async () => {
    await sleep(1500);
    const c = await m.createCDPSession(); c.send('Page.crash').catch(() => {});
    m = await s.unlock(PW); await sleep(1500);
    const u = await urls(m); return (['/a', '/b', '/c'].every((p) => u.some((x) => x.endsWith(p))) && !!s.app.pid && s.app.exitCode === null) || u;
  });

  await step('a power cut: favorites, logins, sign-ins and open tabs are back', async () => {
    await add(m, 'two'); await m.evaluate((u) => { newTab(u); }, SITE + '/late'); await sleep(36000);
    await s.kill(); s = await start(ud); m = await s.unlock(PW);
    const u = await urls(m), n = await names(m);
    const pw = await m.evaluate(async () => (await window.sultan.loginsFor('https://shop.test')).length);
    await m.evaluate((x) => { newTab(x); }, SITE + '/me'); await sleep(2000);
    const inside = (await titles(m)).includes('signed in');
    return (u.some((x) => x.endsWith('/late')) && u.some((x) => x.endsWith('/a')) && n.includes('one') && n.includes('two') && pw === 1 && inside) || { u, n, pw, inside };
  }, 150000);

  await step('eight power cuts in the middle of saving: nothing that was saved is ever lost', async () => {
    let saved = 0;
    for (let round = 0; round < 8; round++) {
      const from = saved;
      m.evaluate(async (first, site) => { window.savedUpTo = first; for (let i = first + 1; i < first + 500; i++) { favorites = await window.sultan.vaultAdd({ title: 'n' + i, url: site + '/n' + i }); window.savedUpTo = i; } }, from, SITE).catch(() => {});
      await sleep(150 + round * 97);
      saved = await m.evaluate(() => window.savedUpTo);
      await s.kill(); s = await start(ud); m = await s.unlock(PW);
      const n = new Set(await names(m));
      for (let i = 1; i <= saved; i++) if (!n.has('n' + i)) return { round, lost: i, saved };
      if (!n.has('one')) return 'old favorites lost';
      saved = [...n].filter((x) => /^n\d+$/.test(x)).length;
    }
    return saved > 8 || 'nothing was saved';
  }, 300000);

  const damage = async (file, how) => { await sleep(500); await s.kill(); const f = path.join(ud, file), b = fs.readFileSync(f); fs.writeFileSync(f, how(b)); s = await start(ud); m = await s.unlock(PW); };
  await step('a half-written data file: the copy before it opens', async () => { await damage('vault.bin', (b) => b.subarray(0, b.length >> 1)); return (await names(m)).includes('one') || 'lost'; });
  await step('and saving works again afterwards', async () => { await add(m, 'three'); await sleep(500); await s.kill(); s = await start(ud); m = await s.unlock(PW); const n = await names(m); return (n.includes('three') && n.includes('one')) || n.slice(-3); });
  await step('the damaged file never takes the place of the good copy', async () => { await damage('vault.bin', (b) => b.subarray(0, b.length >> 1)); await add(m, 'four'); await damage('vault.bin', () => Buffer.alloc(0)); return (await names(m)).includes('three') || 'lost'; });
  await step('cut after writing, before it took its place', async () => { await sleep(500); await s.kill(); fs.renameSync(path.join(ud, 'vault.bin'), path.join(ud, 'vault.bin.tmp')); fs.rmSync(path.join(ud, 'vault.prev.bin'), { force: true }); s = await start(ud); m = await s.unlock(PW); return (await names(m)).includes('three') || 'lost'; });
  for (const [what, how] of [['emptied', () => Buffer.alloc(0)], ['full of zeros', (b) => Buffer.alloc(b.length)], ['changed by one letter', (b) => Buffer.from(b.toString().replace(/("hash":")(.)/, (_, a, c) => a + (c === '0' ? '1' : '0')))]]) await step('the key file is ' + what + ': your password still opens everything', async () => { await damage('auth.json', how); return (await names(m)).includes('three') || 'lost'; });
  await step('both key files are there and the same again', () => fs.readFileSync(path.join(ud, 'auth.json'), 'utf8') === fs.readFileSync(path.join(ud, 'auth.copy.json'), 'utf8'));
  await step('an empty settings file: Sultan starts with its normal settings', async () => { await damage('settings.json', () => Buffer.alloc(0)); return (await names(m)).includes('three') || 'lost'; });
  await step('closing the window normally keeps everything too', async () => {
    await m.evaluate(async () => { await saveSetting({ restoreTabs: true }); }); await m.evaluate((u) => { newTab(u); }, SITE + '/closing'); await sleep(2000);
    const closed = await s.quit(); s = await start(ud); m = await s.unlock(PW); const u = await urls(m);
    return (closed && u.some((x) => x.endsWith('/closing'))) || { closed, u };
  });
  await step('both key files are gone: a new start that saves, and the old vault is set aside', async () => {
    await s.kill(); for (const f of ['auth.json', 'auth.copy.json']) fs.rmSync(path.join(ud, f)); s = await start(ud); m = await s.unlock('recovery-new-22', true); await add(m, 'fresh'); await sleep(500);
    await s.kill(); s = await start(ud); m = await s.unlock('recovery-new-22'); const n = await names(m); return (n.join() === 'fresh' && fs.readdirSync(ud).some((f) => /^vault\.damaged-/.test(f))) || n; });
  ok(!s.errors.length, 'no script errors in Sultan ' + s.errors.slice(0, 3).join(' / '));
  await s.kill(); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.error('FAIL ', e && e.stack); process.exit(1); });
