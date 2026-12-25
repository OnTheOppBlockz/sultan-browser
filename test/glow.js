// The light behind the sidebar and top bar: follows the mouse, rests, and obeys the Animations setting. Run: node test/glow.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-glow-')));
  const m = await s.unlock('glow-test-12', true);
  await m.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]); // test machines often have animations off in Windows
  await m.evaluate(() => reportLook());
  const spot = () => m.evaluate(() => { const c = getComputedStyle(document.querySelector('#aura .spot')); return { on: document.querySelector('#aura .spot').classList.contains('on'), at: new DOMMatrix(c.transform).e.toFixed() + ',' + new DOMMatrix(c.transform).f.toFixed() }; });
  const running = () => m.evaluate(() => document.querySelector('#aura .wash').getAnimations().filter((a) => a.playState === 'running').length);
  await step('the light is behind the sidebar and the top bar', () => m.evaluate(() => getComputedStyle(document.getElementById('aura')).display === 'block' && ['.sidebar', '.top', '.toolbar', '.main'].every((q) => getComputedStyle(document.querySelector(q)).backgroundColor === 'rgba(0, 0, 0, 0)')));
  await step('it moves by itself', async () => { await m.evaluate(() => SultanGlow.wake()); return (await running()) === 1; });
  await step('it follows the mouse', async () => { await m.evaluate(() => SultanGlow.aim({ x: 30, y: 300 })); await sleep(200); await m.evaluate(() => SultanGlow.aim({ x: 500, y: 20 })); await sleep(1500); const x = await spot(); const [a, b] = x.at.split(',').map(Number); return (x.on && Math.abs(a - 500) < 3 && Math.abs(b - 20) < 3) || x; });
  await step('it fades when the mouse leaves', async () => { await m.evaluate(() => SultanGlow.aim(null)); return !(await spot()).on; });
  await step('it stops while the mouse is over the page', async () => { await m.evaluate(() => { SultanGlow.aim({ x: 30, y: 300 }); SultanGlow.aim({ x: innerWidth - 100, y: innerHeight - 60 }); }); return !(await spot()).on; });
  await step('it rests when nothing happens', async () => { await m.evaluate(() => SultanGlow.calm()); await sleep(100); return (await running()) === 0; });
  await step('the warm light trails behind, then catches up', async () => { const at = (q) => m.evaluate((c) => new DOMMatrix(getComputedStyle(document.querySelector(c)).transform).e, q); await m.evaluate(() => { SultanGlow.aim(null); SultanGlow.aim({ x: 100, y: 20 }); SultanGlow.aim({ x: 700, y: 20 }); }); await sleep(120); const a = [await at('#aura .spot'), await at('#aura .tail')]; await sleep(2500); const b = await at('#aura .tail'); return (a[1] < a[0] && Math.abs(b - 700) < 3) || [a, b]; });
  await step('fast clicking makes three waves at most, and they go', async () => { const n = await m.evaluate(() => { for (let i = 0; i < 9; i++) document.getElementById('btn-reload').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 90, clientY: 60 })); return document.querySelectorAll('#aura .wave').length; }); await sleep(1300); return (n === 3 && await m.evaluate(() => !document.querySelector('#aura .wave'))) || n; });
  await step('a click leaves no trace behind', async () => { await m.evaluate(() => document.getElementById('btn-reload').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 90, clientY: 60 }))); const n = await m.evaluate(() => document.querySelectorAll('.spark').length); await sleep(700); return (n === 1 && await m.evaluate(() => !document.querySelector('.spark'))) || n; });
  await step('a sweep of light when unlocking, then gone', async () => { await m.evaluate(() => SultanGlow.sweep()); const n = await m.evaluate(() => document.querySelectorAll('.sweep').length); await sleep(1700); return (n === 1 && await m.evaluate(() => !document.querySelector('.sweep'))) || n; });
  await step('with the sidebar on the right the light is there too', async () => { await m.evaluate(async () => { await saveSetting({ sidebarPosition: 'right' }); await new Promise((r) => setTimeout(r, 300)); /* the real mouse reports itself first */ SultanGlow.aim({ x: innerWidth - 20, y: 300 }); }); await sleep(1500); const x = await m.evaluate(() => { const r = document.querySelector('#aura .spot').getBoundingClientRect(); return Math.round(innerWidth - (r.x + r.width / 2)); }); await m.evaluate(() => saveSetting({ sidebarPosition: 'left' })); return Math.abs(x - 20) < 3 || x; });
  await step('Animations off: nothing moves', async () => { await m.evaluate(() => saveSetting({ animations: 'off' })); await m.evaluate(() => { SultanGlow.wake(); SultanGlow.aim({ x: 9, y: 9 }); }); await sleep(200); return (await m.evaluate(() => document.getAnimations().length)) === 0 && !(await spot()).on; });
  await step('Light and Dark have no light', async () => { await m.evaluate(() => saveSetting({ animations: 'full' })); for (const look of ['dark', 'light']) { if (await m.evaluate((x) => { document.documentElement.dataset.shellTheme = x; reportLook(); return getComputedStyle(document.getElementById('aura')).display !== 'none'; }, look)) return look; } await m.evaluate(() => { document.documentElement.dataset.shellTheme = 'trace'; reportLook(); }); return true; });
  if (process.platform === 'win32') await step('the light shows behind the Windows buttons too', async () => {
    // colours on the real screen just left of the buttons and just inside them
    const at = await m.evaluate(async () => { SultanGlow.calm(); const r = navigator.windowControlsOverlay.getTitlebarAreaRect(); return { x: Math.round((screenX + r.right) * devicePixelRatio), y: Math.round((screenY + 4) * devicePixelRatio) }; });
    const out = require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $i=New-Object Drawing.Bitmap 40,1; [Drawing.Graphics]::FromImage($i).CopyFromScreen(${at.x - 20},${at.y},0,0,$i.Size); foreach($x in 5,35){$c=$i.GetPixel($x,0); "$($c.R),$($c.G),$($c.B)"}`], { encoding: 'utf8' }).trim().split(/\r?\n/).map((l) => l.split(',').map(Number));
    console.log('  left of the buttons ' + out[0] + ', behind them ' + out[1]);
    return (out[0][2] > 20 && out[0].every((v, k) => Math.abs(v - out[1][k]) < 24)) || out;
  });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
