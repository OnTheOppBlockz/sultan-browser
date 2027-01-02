// Tabs on the side, strength of the light, font, and colours that follow Windows. Run: node test/look-choices.js [folder for pictures]
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { sleep, start, step, done } = require('./app');
const pics = process.argv[2];
function nonPinnedTitlesAndClose() {
  const l = tabs.filter(t => !t.pinned);
  return l.length === 28 && l.every(t => t.tab.querySelector('.title').offsetWidth > 90 &&
    t.tab.querySelector('.close').offsetWidth > 0);
}
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Page ' + q.url.slice(1) + '</title><body style="font:20px sans-serif;padding:40px"><h1>Page ' + q.url.slice(1) + '</h1>'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = 'http://localhost:' + srv.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-look-')));
  const m = await s.unlock('look-test-1234', true);
  const pic = async (n) => { if (pics) { await sleep(400); await m.screenshot({ path: path.join(pics, n + '.png') }); } };
  const box = (q) => m.evaluate((c) => { const r = document.querySelector(c).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; }, q);
  const set = (p) => m.evaluate(async (x) => { await saveSetting(x); await new Promise((r) => setTimeout(r, 250)); }, p);
  const order = () => m.evaluate(() => tabs.map((t) => tabUrl(t).split('/').pop().slice(0, 3)).join(' '));
  await m.evaluate(async (a) => { for (let i = 1; i <= 30; i++) newTab(a + i, { quiet: true }); const old = tabs[0]; activate(tabs[3].id); closeTab(old.id); setPinned(tabs[0], true); setPinned(tabs[1], true); await new Promise((r) => setTimeout(r, 2500)); }, at);

  await set({ tabPosition: 'side' });
  await step('tabs stand in a column beside the page', async () => { const t = await box('#tabs'), v = await box('#views'), b = await box('.toolbar'); return (Math.abs(t.r - v.l) <= 1 && Math.abs(t.r - b.l) <= 1 && t.w === 220 && t.b > v.b - 2) || { t, v, b }; });
  await step('every tab shows its title and close button', () => m.evaluate(nonPinnedTitlesAndClose));
  await step('pinned tabs share the first row', () => m.evaluate(() => tabs[0].tab.offsetTop === tabs[1].tab.offsetTop && tabs[2].tab.offsetTop > tabs[1].tab.offsetTop));
  await step('the column scrolls to the tab in front', () => m.evaluate(async () => { activate(tabs[tabs.length - 1].id); await new Promise((r) => setTimeout(r, 300)); const a = tabs[tabs.length - 1].tab.getBoundingClientRect(), b = tabsEl.getBoundingClientRect(); return a.bottom <= b.bottom + 1 && a.top >= b.top; }));
  await m.evaluate(() => activate(tabs[3].id)); await sleep(300);
  await pic('side-trace');
  await step('dragging a tab down moves it down', async () => {
    const before = (await order()).split(' ');
    const p = await m.evaluate(() => [3, 6].map((i) => { const r = tabs[i].tab.getBoundingClientRect(); return [r.left + 60, r.bottom - 6]; }));
    await m.mouse.move(...p[0]); await m.mouse.down(); await m.mouse.move(p[0][0], p[0][1] + 20, { steps: 3 }); await m.mouse.move(...p[1], { steps: 5 }); await pic('side-drag'); await m.mouse.up(); await sleep(200);
    const now = (await order()).split(' ');
    return (now[6] === before[3] && now[3] === before[4]) || { before, now };
  });
  await step('the up and down keys walk through the tabs', () => m.evaluate(() => { const sel = (i) => tabs[i].tab.querySelector('.tab-select'); sel(4).focus(); sel(4).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); return document.activeElement === sel(5); }));
  await step('Ctrl+Shift+Up moves a tab', async () => { const b = (await order()).split(' '); await m.evaluate(() => tabs[5].tab.querySelector('.tab-select').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))); return (await order()).split(' ')[4] === b[5]; });
  await step('the preview opens beside the column', async () => { const p = await m.evaluate(() => { showPreview(tabs[7], true); const r = document.getElementById('tabpreview').getBoundingClientRect(); return { l: r.left, b: r.bottom, w: r.width }; }), t = await box('#tabs'); await pic('side-preview'); await m.evaluate(() => hidePreview()); return p.w && p.l >= t.r && p.b <= await m.evaluate(() => innerHeight) || p; });
  await step('a page is still side by side in split screen', () => m.evaluate(async () => { startSplit(tabs[8]); await new Promise((r) => setTimeout(r, 300)); const ok = document.getElementById('views').classList.contains('split'); return ok; }));
  await step('a double click on the line between them ends it', async () => { const b = await box('.split-bar'); await m.mouse.click((b.l + b.r) / 2, 500, { count: 2 }); await sleep(300); const still = await m.evaluate(() => document.getElementById('views').classList.contains('split')); await m.evaluate(() => { if (splitPair) endSplit(); }); return !still; });
  await step('full screen gives the page the whole window', async () => { await m.evaluate(() => setFullScreen(true)); await sleep(300); const v = await box('#views'), w = await m.evaluate(() => innerWidth); await m.evaluate(() => setFullScreen(false)); await sleep(300); return (v.l === 0 && v.r === w && (await box('#tabs')).w === 220) || v; });
  await step('the column can be made wider with the mouse, and stays so', async () => { const g = await box('#tab-grip'); await m.mouse.move(g.l + 3, 400); await m.mouse.down(); await m.mouse.move(g.l + 40, 400, { steps: 4 }); await m.mouse.move(g.l + 83, 400, { steps: 4 }); await m.mouse.up(); await sleep(300); const t = await box('#tabs'), v = await box('#views'); return (t.w === 300 && Math.abs(t.r - v.l) <= 1 && await m.evaluate(() => settings.tabColumn === 300 && !document.querySelector('.drag-cover'))) || { t, v }; });
  await step('a double click brings the normal width back', async () => { const g = await box('#tab-grip'); await m.mouse.click(g.l + 3, 400, { count: 2 }); await sleep(300); return (await box('#tabs')).w === 220; });
  await step('a video in full screen covers the column too', async () => {
    await m.evaluate(() => current().view.executeJavaScript("document.querySelector('h1').requestFullscreen()", true)); await sleep(900);
    const on = await m.evaluate(() => { const r = current().view.getBoundingClientRect(), hit = document.elementFromPoint(80, 300); return { l: r.left, t: r.top, w: r.width - innerWidth, h: r.height - innerHeight, top: hit?.tagName }; });
    await m.evaluate(() => current().view.executeJavaScript('document.exitFullscreen()', true)); await sleep(900);
    return (on.l === 0 && on.t === 0 && !on.w && !on.h && on.top === 'WEBVIEW' && (await box('#tabs')).w === 220) || on;
  });
  await step('a handful of tabs show their names', async () => {
    const side = await m.evaluate(() => settings.tabPosition); await set({ tabPosition: 'top' });
    await m.setViewport({ width: 1366, height: 700 });
    const r = await m.evaluate(async () => { const had = new Set(tabs), away = tabs.slice(3); for (const t of away) t.tab.classList.add('island-hidden'); for (let i = 0; i < 5; i++) newTab('http://localhost:9/' + i, { quiet: true, restored: { title: 'The Grand Movie part ' + i } }); tabs.at(-2).tab.querySelector('.audio').hidden = false; await new Promise((x) => setTimeout(x, 700)); const w = tabs.filter((t) => !had.has(t)).map((t) => t.tab.querySelector('.title').offsetWidth); for (const t of tabs.filter((x) => !had.has(x))) closeTab(t.id); for (const t of away) t.tab.classList.remove('island-hidden'); return Math.min(...w); });
    await m.setViewport(null); await set({ tabPosition: side }); await sleep(300); return r >= 50 || r; });
  await step('in a narrow window a notice keeps its text readable', async () => { await m.setViewport({ width: 700, height: 560 }); const r = await m.evaluate(async () => { document.getElementById('nagbar').hidden = false; await new Promise((x) => setTimeout(x, 300)); const a = document.getElementById('nagbar-text').getBoundingClientRect(), b = document.getElementById('nagbar-go').getBoundingClientRect(); return { w: a.width, over: !(b.left >= a.right || b.top >= a.bottom), fits: document.getElementById('nagbar').scrollWidth <= document.getElementById('nagbar').clientWidth }; }); await m.setViewport(null); await sleep(300); return (r.w >= 240 && !r.over && r.fits) || r; });
  await set({ compactTabs: true });
  await step('compact tabs make it a slim column of icons', async () => { await pic('side-slim'); const t = await box('#tabs'), v = await box('#views'); return (t.w === 58 && Math.abs(t.r - v.l) <= 1) || t; });
  await set({ compactTabs: false, sidebarPosition: 'right' });
  await step('with the sidebar on the right the tabs are there too', async () => { await pic('side-right'); const t = await box('#tabs'), v = await box('#views'), sb = await box('.sidebar'); return (Math.abs(t.l - v.r) <= 1 && Math.abs(t.r - sb.l) <= 1) || { t, v, sb }; });
  await set({ sidebarPosition: 'left' });
  const visualSet = (k, v) => m.evaluate(async (key, val) => { visual[key] = val; localStorage.setItem('sultan-' + key, val); onSettings(); await new Promise((r) => setTimeout(r, 250)); }, k, v);
  await visualSet('shellScale', '125');
  await step('at 125% nothing overlaps', async () => { await pic('side-125'); const t = await box('#tabs'), v = await box('#views'), b = await box('.toolbar'), top = await box('.top'); return (Math.abs(t.r - v.l) <= 1.5 && Math.abs(t.r - b.l) <= 1.5 && Math.abs(t.t - top.b) <= 1.5) || { t, v, b, top }; });
  await visualSet('shellScale', '100');
  for (const look of ['light', 'dark']) { await visualSet('shellTheme', look); await pic('side-' + look); }
  await step('"Same as Windows" follows a switch to light and back', async () => {
    await visualSet('shellTheme', 'auto'); const out = [];
    for (const value of ['light', 'dark']) { await m.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'no-preference' }]); await sleep(300); out.push(await m.evaluate(() => document.documentElement.dataset.shellTheme)); }
    return out.join() === 'light,trace' || out;
  });
  await set({ tabPosition: 'top' });
  await step('back at the top', async () => { const t = await box('#tabs'), v = await box('#views'); return (t.b <= v.t && v.l <= 57) || { t, v }; });
  await m.evaluate(() => openModal('Settings', renderSettings)); await sleep(400);
  const choose = async (id, v) => { await m.select('#look-' + id, v); await sleep(200); };
  await step('the light can be softer', async () => { await choose('lightLevel', '50'); return (await m.evaluate(() => getComputedStyle(document.getElementById('aura')).opacity)) === '0.5'; });
  await step('and off, without working in the background', async () => { await choose('lightLevel', '0'); return m.evaluate(() => getComputedStyle(document.getElementById('aura')).visibility === 'hidden' && !SultanGlow.lively()); });
  await step('and back', async () => { await choose('lightLevel', '100'); return m.evaluate(() => SultanGlow.lively()); });
  await step('the font changes everywhere', async () => { await choose('shellFont', 'Georgia'); await pic('font'); return m.evaluate(() => [document.body, document.querySelector('#modal .card')].every((n) => getComputedStyle(n).fontFamily.startsWith('Georgia'))); });
  await step('and back to Sultan\'s own', async () => { await choose('shellFont', ''); return m.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Segoe UI Variable')); });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); srv.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
