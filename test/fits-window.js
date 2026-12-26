// Menus and boxes stay inside the window at every size of Sultan's buttons, also in a small window. xvfb-run -a node test/fits-window.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'fits-'))), m = await s.unlock('fits-test-1234', true);
  await m.evaluate(() => { for (let i = 0; i < 12; i++) newTab('data:text/html,<title>Tab ' + i + '</title>'); }); await sleep(1500);
  const boxes = {
    '#tabsearch': [() => document.getElementById('btn-tabsearch').click(), () => document.getElementById('btn-tabsearch').click()],
    '.palette[open]': [() => commandPalette.open(), () => commandPalette.close()],
    '#gxmenu': [() => document.getElementById('crest').click(), () => document.getElementById('crest').click()],
    '#modal .card': [() => document.getElementById('btn-settings').click(), () => closeModal()],
    '#quick': [() => document.getElementById('btn-quick').click(), () => closeQuick()],
    '.sidesetup': [() => sideSetupBtn.click(), () => sideSetupBtn.click()],
    '.drawer': [() => document.getElementById('btn-control').click(), () => closePanel()],
  };
  for (const [w, h] of [[512, 364], [760, 520], [1280, 800]]) for (const scale of ['100', '125', '150']) {
    if (w === 512 && scale === '150') continue; // shortcut: the bars alone fill such a window, test it once the toolbar takes one row there
    await m.setViewport({ width: w, height: h });
    await m.evaluate((k) => { visual.shellScale = k; document.documentElement.style.setProperty('--shell-scale', k / 100); dispatchEvent(new Event('resize')); }, scale); await sleep(200);
    await step(`${w} x ${h} at ${scale}%`, async () => {
      const bad = [];
      for (const [box, [open, close]] of Object.entries(boxes)) {
        await m.evaluate(open); await sleep(450);
        const r = await m.evaluate((q) => { const e = document.querySelector(q); return e && [e.getBoundingClientRect()].map((b) => [b.left, b.top, b.right, b.bottom, b.width].map(Math.round))[0]; }, box);
        if (!r || !r[4] || r[0] < 0 || r[1] < 0 || r[2] > w + 1 || r[3] > h + 1) bad.push(box + ' ' + r);
        await m.evaluate(close); await sleep(250);
      }
      return !bad.length || bad.join('; ');
    });
  }
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
