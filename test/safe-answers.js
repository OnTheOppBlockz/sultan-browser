// Answers and passwords: no yes by accident, strict mode for websites, passwords used twice. node test/safe-answers.js
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep, step, done } = require('./app');
const HEAVY = '(() => { const t = performance.now(); let x = 0; for (let i = 0; i < 3e7; i++) x = (x * 31 + i) | 0; return [performance.now() - t, x, typeof WebAssembly].join() })()';
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Trick</title><body>Double-click here'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + srv.address().port + '/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-safe-'));
  let s = await start(dir), m = await s.unlock('safe-answers-123', true);
  await sleep(1200); await m.evaluate((u) => { newTab(u); }, site); await sleep(1500);
  const page = (code) => m.evaluate((c) => current().view.executeJavaScript(c, true), code);
  const ask = () => page('window.got = "waiting"; navigator.geolocation.getCurrentPosition(() => got = "yes", (e) => got = "no " + e.code); 1');
  await step('a click in the first moment is no Allow', async () => {
    await ask();
    await m.waitForSelector('#permbar', { visible: true, timeout: 5000 });
    await m.evaluate(() => document.getElementById('permbar-allow').click());
    if (!(await m.evaluate(() => performance.now() - permShown > 600 || permAllow.disabled))) return 'looks ready too early';
    const r = [await page('got'), await m.evaluate(() => document.getElementById('permbar').hidden), (await m.evaluate(() => window.sultan.permList())).length].join();
    return r === 'waiting,false,0' || r;
  });
  await step('a moment later it is', async () => { await sleep(700); await m.click('#permbar-allow'); await sleep(300); const l = await m.evaluate(() => window.sultan.permList()); return (l.length === 1 && await m.evaluate(() => document.getElementById('permbar').hidden)) || l; });
  await step('Block works at once', async () => { await page('navigator.permissions.query({name:"notifications"}); Notification.requestPermission().then((x) => got = x); 1'); await m.waitForSelector('#permbar', { visible: true, timeout: 5000 }); await m.evaluate(() => document.getElementById('permbar-block').click()); await sleep(300); const r = await page('got'); return r === 'denied' || r; });
  await step('the same for questions in a window (keep a program, open an app)', async () => {
    const r = await m.evaluate(async () => {
      askQueue.push({ id: 'x', kind: 'app', site: 'a.test', name: 'Zoom' }); nextAsk();
      const early = document.querySelector('.open-app'); early.click(); const still = !modalEl.hidden;
      await new Promise((r) => setTimeout(r, 700)); document.querySelector('.open-app').click(); return [still, modalEl.hidden].join();
    });
    return r === 'true,true' || r;
  });
  await step('passwords used twice and short ones are marked, without showing them', async () => {
    const r = await m.evaluate(async () => {
      for (const [url, username, password] of [['https://a.test/', 'jo', 'the-same-secret-1'], ['https://b.test/', 'jo', 'the-same-secret-1'], ['https://c.test/', 'jo', 'one-of-a-kind-22'], ['https://d.test/', 'jo', 'abc12']]) await window.sultan.loginsSave({ url, username, password });
      const list = await window.sultan.loginsList(); document.getElementById('btn-logins').click(); await new Promise((r) => setTimeout(r, 600));
      return JSON.stringify([list.map((l) => [l.sites, l.short]), list.some((l) => 'password' in l), [...document.querySelectorAll('.login-row .risk')].map((x) => x.hidden ? '' : x.textContent)]);
    });
    return r === JSON.stringify([[[2, false], [2, false], [1, false], [1, true]], false, ['Same password on 2 sites', 'Same password on 2 sites', '', 'Short password, easy to guess']]) || r;
  });
  await step('... and typing part of the warning finds them', async () => {
    const r = await m.evaluate(async () => { const f = document.querySelector('#drawer-body input[type=search]'), out = []; for (const q of ['same pass', 'short', 'c.test']) { f.value = q; f.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, 300)); out.push(document.querySelectorAll('.login-row').length); } return out.join(); });
    return r === '2,1,1' || r;
  });
  await step('a login with only a password is kept too', async () => m.evaluate(async () => { await window.sultan.loginsSave({ url: 'https://router.test/', username: '', password: 'only-a-password' }); const [l] = await window.sultan.loginsFor('https://router.test'); return (l?.password === 'only-a-password' && l.username === '') || JSON.stringify(l); }));
  const fast = (await page(HEAVY)).split(',');
  await m.evaluate(() => saveSetting({ strictScripts: true })); await sleep(400); await s.quit();
  s = await start(dir); m = await s.unlock('safe-answers-123'); await sleep(1200); await m.evaluate((u) => { newTab(u); }, site); await sleep(1500);
  await step('strict mode: optimized code is off for websites, everything still works', async () => { const slow = (await page(HEAVY)).split(','); return (slow[1] === fast[1] && slow[2] === 'object' && slow[0] > fast[0] * 1.6) || [fast, slow]; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL ', e); process.exit(1); });
