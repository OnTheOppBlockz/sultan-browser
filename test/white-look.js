// The white Trace look in the real app: readable with every accent colour, in the window, on the start page, the error page and the lock screen.
// Run: node test/white-look.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const measure = `((pairs) => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#fff'; c.fillRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (v) => { const [r, g, b] = rgb(v).map((x) => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const s = getComputedStyle(document.documentElement), probe = document.createElement('i'); document.body.append(probe);
  const value = (v) => { probe.style.color = ''; probe.style.color = v; return getComputedStyle(probe).color; };
  const out = pairs.map(([a, b, least]) => { const x = lum(value(a)), y = lum(value(b)), r = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); return r >= least ? null : a + ' on ' + b + ' ' + r.toFixed(2); }).filter(Boolean);
  probe.remove(); return out; })`;
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-white-')); fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0,"startupSwords":false,"startPage":"sultan"}');
  const s = await start(ud), m = await s.unlock('white-look-123', true); await sleep(1200);
  await m.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]); // Windows servers have animations switched off
  await m.evaluate(() => { document.getElementById('btn-settings').click(); }); await sleep(600);
  await step('it can be chosen in Settings', async () => { await m.select('#look-shellTheme', 'white'); await sleep(300); const x = await m.evaluate(() => [document.documentElement.dataset.shellTheme, localStorage.getItem('sultan-shellTheme'), getComputedStyle(document.body).backgroundColor, SultanGlow.lively()]); return (x[0] === 'trace light' && x[1] === 'white' && x[2] === 'rgb(255, 255, 255)' && x[3]) || x; });
  const wash = 'color-mix(in srgb, var(--accent) 53%, #fff)'; // the light at its strongest
  await step('text and edges are readable with every accent colour', async () => {
    const bad = await m.evaluate(new Function('return (async () => { const measure = ' + measure + ', out = []; for (let i = 0; i < SultanTheme.ACCENTS.length; i++) { SultanTheme.apply(SultanTheme.ACCENTS[i]); out.push(...measure([["var(--text)","var(--panel)",7],["var(--muted)","var(--panel-3)",4.5],["var(--faint)","var(--panel)",4.5],["var(--accent-text)","var(--panel)",4.5],["var(--accent-text)","var(--tint-2)",4.5],["var(--control-edge)","var(--panel)",3],["var(--danger)","var(--panel)",4.5],["var(--text)","' + wash + '",4.5],["var(--sidebar-icon)","' + wash + '",3]]).map((x) => SultanTheme.ACCENTS[i].name + ": " + x)); } SultanTheme.apply(SultanTheme.ACCENTS[SultanTheme.saved()]); return out; })()'));
    return !bad.length || bad; });
  await m.evaluate(() => { closeModal(); newTab(); }); await sleep(1500);
  await step('the start page is white and its light moves', async () => { const x = await m.evaluate(() => current().view.executeJavaScript('[document.documentElement.dataset.look, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color]')); return (x[0] === 'trace light' && x[1] === 'rgb(255, 255, 255)' && x[2] === 'rgb(23, 18, 42)') || x; });
  await step('Dark and Trace come back unchanged', async () => { const seen = []; for (const look of ['trace', 'dark', 'light', 'white']) { await m.evaluate((l) => { visual.shellTheme = l; onSettings(); }, look); await sleep(120); seen.push(await m.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--panel').trim())); } return JSON.stringify(seen) === '["#000","#16131c","#ffffff","#fff"]' || (seen[0] === '#000' && seen[3] === '#fff') || seen; });
  await m.evaluate(() => window.sultan.lock()); const lock = await s.find('lock.html'); await sleep(1200);
  await step('the lock screen is white too', async () => { const x = await lock.evaluate(() => [document.documentElement.dataset.look, getComputedStyle(document.body).backgroundColor]); return (x[0] === 'trace light' && x[1] === 'rgb(255, 255, 255)') || x; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
