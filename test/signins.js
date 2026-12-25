// Your sign-ins survive locking, quick unlocking and closing at any moment. Run: node test/signins.js [rounds]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PW = 'sign-ins-test-1', ROUNDS = Number(process.argv[2]) || 4;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html', ...(req.url === '/login' ? { 'Set-Cookie': 'who=jo; Path=/; Max-Age=999999' } : {}) });
  res.end('<title>' + (req.url === '/me' ? (/who=jo/.test(req.headers.cookie || '') ? 'signed in' : 'signed out') : req.url) + '</title>');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-signins-'));
  // something in the cache, so erasing the session takes a moment like on a used PC
  let s = await start(ud), m = await s.unlock(PW, true);
  const open = async (p) => { await m.evaluate((u) => { newTab(u); }, site + p); await sleep(900); };
  const signedIn = async () => { await open('/me'); const t = await m.evaluate(() => current().view.getTitle()); return t === 'signed in' || t; };
  await open('/login');
  await step('locked and unlocked straight away, ' + ROUNDS + ' times', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      m.evaluate(() => window.sultan.lock()).catch(() => {});
      const lock = await s.find('lock.html');
      await lock.waitForFunction(() => typeof submit === 'function' && document.activeElement?.id === 'pw'); // ready for typing
      await lock.evaluate((pw) => { document.getElementById('pw').value = pw; document.getElementById('go').click(); }, PW).catch(() => {});
      await sleep(400); m = s.main = await s.find('index.html');
      await m.waitForFunction(() => typeof tabs !== 'undefined' && tabs.length > 0 && typeof settings !== 'undefined');
      const x = await signedIn(); if (x !== true) return 'round ' + (i + 1) + ': ' + x;
    }
    return true;
  }, 180000);
  await step('closed at different moments after a sign-in changed, ' + ROUNDS + ' times', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await open('/login'); await sleep(2600 + i * 350); await s.quit();
      s = await start(ud); m = await s.unlock(PW);
      const x = await signedIn(); if (x !== true) return 'round ' + (i + 1) + ': ' + x;
    }
    return true;
  }, 240000);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
