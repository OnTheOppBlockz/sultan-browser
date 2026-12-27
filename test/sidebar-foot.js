// Settings and Lock stay in reach however full the sidebar is, and sit where they always did when there is room. node test/sidebar-foot.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep, step, done } = require('./app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-foot-')), s = await start(dir), m = await s.unlock('sidebar-foot-123', true);
  const at = () => m.evaluate(() => { const y = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }; return { h: innerHeight, shield: y('btn-shield'), settings: y('btn-settings'), lock: y('btn-lock'), solid: !/, 0\)$|transparent/.test(getComputedStyle(document.getElementById('btn-lock')).backgroundColor) }; });
  await m.setViewport({ width: 1000, height: 900 }); await sleep(500);
  await step('with room: one below the other, nothing behind them', async () => { const p = await at(); return p.h - p.lock[1] === 10 && p.lock[0] - p.settings[1] === 2 && p.settings[0] - p.shield[1] === 2 && !p.solid || p; });
  await m.evaluate(() => { for (let i = 0; i < 8; i++) panelSites.push({ url: 'https://site' + i + '.test/', title: 'Site ' + i }); drawPanelButtons(); });
  await m.setViewport({ width: 860, height: 520 }); await sleep(500);
  await step('eight sites in a low window: both still in view, on solid ground', async () => { const p = await at(); return p.lock[1] <= p.h && p.lock[0] - p.settings[1] === 2 && p.shield[1] > p.h && p.solid || p; });
  await step('scrolled to the end everything is there', async () => { await m.evaluate(() => { document.querySelector('.sidebar').scrollTop = 1e4; }); await sleep(300); const p = await at(); return p.shield[1] < p.settings[0] && !p.solid || p; });
  await s.kill(); fs.rmSync(dir, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL ', e); process.exit(1); });
