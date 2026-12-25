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
