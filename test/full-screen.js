// F11 gives the page the whole screen; the bars come back at the edge. Run: node test/full-screen.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-full-')));
  const m = await s.unlock('full-screen-1', true);
  const see = () => m.evaluate(() => { const v = current().view.getBoundingClientRect(), t = document.querySelector('.toolbar').getBoundingClientRect(), l = document.querySelector('.sidebar').getBoundingClientRect(); return { page: Math.round(v.left) === 0 && Math.round(v.width) === innerWidth, bar: t.bottom > 0, side: l.right > 0 }; });
  await step('the bars go away', async () => { await m.evaluate(() => { document.getElementById('nagbar').hidden = true; setFullScreen(true); }); await sleep(400); const x = await see(); return (x.page && !x.bar && !x.side) || x; });
  await step('the top edge brings them back', async () => { await m.evaluate(() => peekBars({ x: 500, y: 0 })); await sleep(400); const x = await see(); return (x.page && x.bar && x.side) || x; });
  await step('they stay while you use them', async () => { await m.evaluate(() => peekBars({ x: 500, y: 60 })); await sleep(300); return (await see()).bar; });
  await step('and leave when you go back to the page', async () => { await m.evaluate(() => peekBars({ x: 500, y: 400 })); await sleep(400); return !(await see()).bar; });
  await step('Ctrl+L shows the address bar', async () => { await m.evaluate(() => { urlEl.focus(); }); await sleep(400); const a = (await see()).bar; await m.evaluate(() => urlEl.blur()); await sleep(400); return a && !(await see()).bar; });
  await step('normal again', async () => { await m.evaluate(() => setFullScreen(false)); await sleep(300); const x = await see(); return (!x.page && x.bar && x.side) || x; });
  await step('a site that fills the screen is named, with the way out', async () => {
    const http = require('http'), server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>x</title><button id=b style="width:300px;height:200px" onclick="document.documentElement.requestFullscreen()">go</button>'); });
    await new Promise((r) => server.listen(0, r)); const long = 'www.my-bank.example.com.' + 'a'.repeat(40) + '.evil.localhost', url = 'http://' + long + ':' + server.address().port + '/';
    await m.evaluate((u) => { newTab(u); }, url); await sleep(1500);
    const p = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x + 80, r.y + 60]; }); await m.mouse.click(...p); await sleep(900);
    if (process.env.SHOT) await m.screenshot({ path: process.env.SHOT });
    const note = await m.evaluate(() => { const n = document.getElementById('full-note'), r = n.getBoundingClientRect(); return [!n.matches(':popover-open'), n.textContent, r.left >= 0 && r.right <= innerWidth && r.top >= 0, { x: r.x, y: r.y, width: r.width, height: r.height }]; });
    const look = () => m.screenshot({ clip: note[3], encoding: 'base64' }), shown = await look(); // is it above the page, not only there?
    await m.evaluate(() => { document.getElementById('full-note').style.visibility = 'hidden'; }); const seen = shown !== await look(); await m.evaluate(() => { document.getElementById('full-note').style.visibility = ''; });
    await m.evaluate(() => current().view.executeJavaScript('document.exitFullscreen()')); await sleep(700);
    const gone = await m.evaluate(() => !document.getElementById('full-note').matches(':popover-open')); server.closeAllConnections(); server.close();
    return (!note[0] && note[1].startsWith(long) && /Full screen.*Esc/.test(note[1]) && note[2] && seen && gone) || [note, seen, gone]; });
  if (process.platform === 'win32') await step('F11 itself does it', async () => {
    // a real key press: the ones from the test tool never reach Sultan's shortcuts
    const key = () => require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', "(New-Object -ComObject WScript.Shell).SendKeys('{F11}')"]);
    await m.bringToFront(); key(); await sleep(2500);
    const on = await m.evaluate(() => document.body.classList.contains('full'));
    key(); await sleep(2500);
    return (on && !(await m.evaluate(() => document.body.classList.contains('full')))) || on;
  });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
