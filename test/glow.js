// The light behind the sidebar and top bar: follows the mouse, rests, and obeys the Animations setting. Run: node test/glow.js [picture.png]
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-glow-')));
  const m = await s.unlock('glow-test-12', true);
  const spot = () => m.evaluate(() => { const c = getComputedStyle(document.querySelector('#aura .spot')); return { on: document.querySelector('#aura .spot').classList.contains('on'), at: new DOMMatrix(c.transform).e.toFixed() + ',' + new DOMMatrix(c.transform).f.toFixed() }; });
  const running = () => m.evaluate(() => document.querySelector('#aura .wash').getAnimations().filter((a) => a.playState === 'running').length);
  await step('the light is behind the sidebar and the top bar', () => m.evaluate(() => getComputedStyle(document.getElementById('aura')).display === 'block' && ['.sidebar', '.top', '.toolbar', '.main'].every((q) => getComputedStyle(document.querySelector(q)).backgroundColor === 'rgba(0, 0, 0, 0)')));
  await step('it moves by itself', async () => { await m.evaluate(() => SultanGlow.wake()); return (await running()) === 1; });
  await step('it follows the mouse', async () => { await m.evaluate(() => SultanGlow.aim({ x: 30, y: 300 })); await sleep(200); await m.evaluate(() => SultanGlow.aim({ x: 500, y: 20 })); await sleep(1500); const x = await spot(); const [a, b] = x.at.split(',').map(Number); return (x.on && Math.abs(a - 500) < 3 && Math.abs(b - 20) < 3) || x; });
  await step('it fades when the mouse leaves', async () => { await m.evaluate(() => SultanGlow.aim(null)); return !(await spot()).on; });
  await step('it rests when nothing happens', async () => { await m.evaluate(() => SultanGlow.calm()); await sleep(100); return (await running()) === 0; });
  await step('a click leaves no trace behind', async () => { await m.evaluate(() => document.getElementById('btn-reload').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 90, clientY: 60 }))); const n = await m.evaluate(() => document.querySelectorAll('.spark').length); await sleep(700); return (n === 1 && await m.evaluate(() => !document.querySelector('.spark'))) || n; });
  await step('Animations off: nothing moves', async () => { await m.evaluate(() => saveSetting({ animations: 'off' })); await m.evaluate(() => { SultanGlow.wake(); SultanGlow.aim({ x: 9, y: 9 }); }); await sleep(200); return (await m.evaluate(() => document.getAnimations().length)) === 0 && !(await spot()).on; });
  await step('Light and Dark have no light', async () => { await m.evaluate(() => saveSetting({ animations: 'full' })); for (const look of ['dark', 'light']) { if (await m.evaluate((x) => { document.documentElement.dataset.shellTheme = x; reportLook(); return getComputedStyle(document.getElementById('aura')).display !== 'none'; }, look)) return look; } await m.evaluate(() => { document.documentElement.dataset.shellTheme = 'trace'; reportLook(); }); return true; });
  if (process.argv[2] && process.platform === 'win32') { // the real screen, with the Windows buttons
    await m.evaluate(() => { newTab(); SultanGlow.aim({ x: 700, y: 30 }); }); await sleep(1500);
    require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.resolve(process.argv[2])}')`]);
  }
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
