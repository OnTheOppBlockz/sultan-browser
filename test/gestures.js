// Everything Sultan's own texts promise about dragging, wheel, hover, right, middle and Ctrl clicks, done with a real mouse. Run: node test/gestures.js
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { sleep, start, step, done } = require('./app');
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Page ' + q.url.slice(1) + '</title><body style="margin:0"><a href="/far" style="display:block;height:90px;background:#ddd">link</a>Page ' + q.url.slice(1)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = 'http://localhost:' + srv.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-gestures-')));
  const m = await s.unlock('gesture-test-12', true);
  const mid = (q, i = 0) => m.evaluate((c, n) => { const e = document.querySelectorAll(c)[n]; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + Math.min(r.width / 2, 60), r.top + r.height / 2]; }, q, i);
  const drag = async (a, b) => { await m.mouse.move(...a); await m.mouse.down(); await m.mouse.move(a[0] + (b[0] > a[0] ? 9 : -9), a[1] + (b[1] > a[1] ? 9 : -9), { steps: 3 }); await m.mouse.move(...b, { steps: 8 }); await sleep(120); await m.mouse.move(b[0] + 1, b[1]); await sleep(120); await m.mouse.up(); await sleep(350); };
  await m.evaluate(async (a) => { document.getElementById('nagbar').hidden = true; for (const n of ['one', 'two', 'three', 'four']) newTab(a + n, { quiet: true }); closeTab(tabs[0].id); activate(tabs[0].id); await new Promise((r) => setTimeout(r, 2500)); }, at);
  const names = () => m.evaluate(() => tabs.map((t) => t.title.replace('Page ', '')).join());

  for (const side of ['top', 'side']) {
    await m.evaluate((x) => saveSetting({ tabPosition: x }), side); await sleep(300);
    const w = side === 'side' ? ' (tabs on the side)' : '';
    await step('dragging a tab onto the page\u2019s right half opens split screen' + w, async () => { const v = await m.evaluate(() => { const r = document.getElementById('views').getBoundingClientRect(); return [r.right - r.width / 4, r.top + r.height / 2]; }); await drag(await mid('.tab', 2), v); return m.evaluate(() => document.querySelectorAll('webview.split-left, webview.split-right').length === 2); });
    await step('clicking the other side moves the address bar to it' + w, async () => {
      const spot = (c) => m.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .7]; }, c), url = () => m.evaluate(() => urlEl.value);
      await m.mouse.click(...await spot('webview.split-right')); await sleep(400); const a = await url(); await m.mouse.click(...await spot('webview.split-left')); await sleep(400); const b = await url(); return (a.endsWith('three') && b.endsWith('one')) || [a, b]; });
    await step('dragging the line resizes it, a double click ends it' + w, async () => { const b = await m.evaluate(() => { const r = document.querySelector('.split-bar').getBoundingClientRect(); return [r.left + r.width / 2, 500]; }); await drag(b, [b[0] - 150, 500]); const w1 = await m.evaluate(() => document.querySelector('.split-left').offsetWidth < document.querySelector('.split-right').offsetWidth - 200); await sleep(450); await m.mouse.click(b[0] - 150, 500, { count: 2 }); await sleep(300); return (w1 && await m.evaluate(() => !document.getElementById('views').classList.contains('split'))) || w1; });
    await step('resting on a tab shows its preview' + w, async () => { await m.mouse.move(700, 600); await m.mouse.move(...await mid('.tab', 3), { steps: 4 }); await sleep(900); const ok = await m.evaluate(() => !tabPreview.hidden && tabPreview.textContent.includes('Page four')); await m.mouse.move(700, 600, { steps: 3 }); await sleep(500); return (ok && await m.evaluate(() => tabPreview.hidden)) || ok; });
    await step('the middle button closes a tab' + w, async () => { await m.evaluate((a) => { newTab(a + 'extra', { quiet: true }); activate(tabs[0].id); }, at); await sleep(900); const n = await m.evaluate(() => tabs.length); await m.mouse.click(...await mid('.tab', n - 1), { button: 'middle' }); await sleep(300); const now = await names(); return now === 'one,two,three,four' || now; });
  }
  await m.evaluate(() => saveSetting({ tabPosition: 'top' }));
  await step('the wheel scrolls a crowded strip', async () => { await m.evaluate((a) => { for (let i = 0; i < 90; i++) newTab(a + 'w' + i, { quiet: true, restored: { title: 'w' + i } }); activate(tabs[0].id); }, at); await sleep(600); const from = await m.evaluate(() => (tabsEl.scrollLeft = 0)); await m.mouse.move(400, 24); await m.mouse.wheel({ deltaY: 400 }); await sleep(400); const to = await m.evaluate(() => tabsEl.scrollLeft); await m.evaluate(() => { for (const t of tabs.slice(4)) closeTab(t.id); }); return to > from + 100 || [from, to]; });
  for (const side of ['top', 'side']) await step('holding a dragged tab at the edge scrolls to the hidden ones' + (side === 'side' ? ' (tabs on the side)' : ''), async () => {
    await m.evaluate(async (a, x) => { await saveSetting({ tabPosition: x }); for (let i = 0; i < 90; i++) newTab(a + 'e' + i, { quiet: true, restored: { title: 'e' + i } }); activate(tabs[0].id); }, at, side); await sleep(700);
    const [from, edge, inView] = await m.evaluate((x) => { const r = tabsEl.getBoundingClientRect(), t = tabs[1].tab.getBoundingClientRect(); return [[t.left + Math.min(30, t.width / 2), t.top + t.height / 2], x === 'side' ? [r.left + 60, r.bottom - 12] : [r.right - 12, r.top + r.height / 2], tabs.filter((v) => { const b = v.tab.getBoundingClientRect(); return x === 'side' ? b.top < r.bottom : b.left < r.right; }).length]; }, side); // the last number: how many tabs can be reached without scrolling
    const id = await m.evaluate(() => tabs[1].id); await m.mouse.move(...from); await m.mouse.down(); await m.mouse.move(...edge, { steps: 8 }); await sleep(1500); await m.mouse.up(); await sleep(400);
    const r = await m.evaluate((i) => ({ p: tabs.findIndex((t) => t.id === i), n: tabs.length }), id);
    const still = await m.evaluate(async () => { const at = () => tabsEl.scrollLeft + tabsEl.scrollTop, a = at(); await new Promise((x) => setTimeout(x, 200)); return a === at(); });
    await m.evaluate((i) => { for (const t of [...tabs]) if (/^e\d/.test(t.title) || /\/e\d+$/.test(tabUrl(t))) closeTab(t.id); const t = tabs.find((x) => x.id === i); tabs[0].tab.after(t.tab); syncStrip(); return saveSetting({ tabPosition: 'top' }); }, id);
    return (r.p > inView + 2 && still) || { ...r, inView, still };
  });
  await step('resting on a link shows where it goes', async () => { await sleep(300); const v = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.left + 200, r.top + 40]; }); await m.mouse.move(v[0], v[1] + 200); await m.mouse.move(...v, { steps: 4 }); await sleep(600); return m.evaluate(() => linkHint.classList.contains('on') && linkHint.textContent.endsWith('/far')); });
  await step('the middle button opens a link behind the page', async () => { const v = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.left + 200, r.top + 40]; }); await m.mouse.click(...v, { button: 'middle' }); await sleep(1200); const x = await m.evaluate(() => [tabs.length, current().title, tabs[1].title]); await m.evaluate(() => { if (tabs[1].title.includes('far')) closeTab(tabs[1].id); }); return x.join() === '5,Page one,Page far' || x; });
  await step('Watch later: dragging changes the order, Ctrl+click opens a new tab', async () => {
    await m.evaluate(async (a) => { for (const x of ['c', 'b', 'a']) watchLater = await window.sultan.laterAdd({ title: 'clip ' + x, url: a + 'clip-' + x }); }, at); await m.click('#btn-later'); await sleep(500);
    const order = () => m.evaluate(() => [...document.querySelectorAll('.fav.later')].map((x) => x.textContent.match(/clip (.)/)[1]).join('')); const o0 = await order();
    const a = await mid('.fav.later', 0), c = await m.evaluate(() => { const r = [...document.querySelectorAll('.fav.later')].pop().getBoundingClientRect(); return [r.left + 60, r.bottom - 4]; }); await drag(a, c); const o1 = await order();
    const kept = (await m.evaluate(async () => (await window.sultan.laterList()).map((x) => x.title.slice(-1)))).join('');
    const n = await m.evaluate(() => tabs.length); await m.keyboard.down('Control'); await m.mouse.click(...await mid('.fav.later', 0)); await m.keyboard.up('Control'); await sleep(500); const n2 = await m.evaluate(() => tabs.length);
    return (o0 === 'abc' && o1 === 'bca' && kept === o1 && n2 === n + 1) || { o0, o1, kept, n, n2 };
  });
  await step('Favorites: dragging changes the order, and it is kept', async () => {
    await m.evaluate(async (a) => { closePanel(); for (const x of ['c', 'b', 'a']) favorites = await window.sultan.vaultAdd({ title: 'fav ' + x, url: a + 'fav-' + x }); }, at);
    await m.click('#btn-favs'); await sleep(500); const order = () => m.evaluate(() => [...document.querySelectorAll('.drawer .fav')].map((x) => (x.textContent.match(/fav (.)/) || [])[1]).join('')); const o0 = await order();
    const a = await mid('.drawer .fav', 0), c = await m.evaluate(() => { const r = [...document.querySelectorAll('.drawer .fav')].pop().getBoundingClientRect(); return [r.left + 60, r.bottom - 4]; }); await drag(a, c); const o1 = await order(); await m.evaluate(() => closePanel());
    return (o0 === 'abc' && o1 === 'bca') || { o0, o1 };
  });
  await step('a sidebar site opens with a click, its edge can be dragged, a right click removes it', async () => {
    await m.evaluate((a) => { addPanelSite(a + 'panel', 'Panel'); closeWebPanel(); }, at); await sleep(400); await m.mouse.click(...await mid('.wp-btn')); await sleep(900);
    const w0 = await m.evaluate(() => document.getElementById('webpanel').offsetWidth); const g = await m.evaluate(() => { const r = document.getElementById('wp-resize').getBoundingClientRect(); return [r.left + 4, 400]; }); await drag(g, [g[0] + 100, 400]); const w1 = await m.evaluate(() => document.getElementById('webpanel').offsetWidth);
    await m.mouse.click(...await mid('.wp-btn'), { button: 'right' }); await sleep(400); const left = await m.evaluate(() => document.querySelectorAll('.wp-btn').length); return (w0 === 420 && Math.abs(w1 - 520) < 3 && left === 0) || { w0, w1, left };
  });
  await step('nothing is left lying over the window', () => m.evaluate(() => !document.querySelector('.drag-cover, .departing, .dragging, .drop-before, .drop-after')));
  await step('both orders are still there after locking', async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); const n = await s.unlock('gesture-test-12'); const x = await n.evaluate(() => [watchLater, favorites].map((l) => l.map((i) => i.title.slice(-1)).join('')).join()); return x === 'bca,bca' || x; });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); srv.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
