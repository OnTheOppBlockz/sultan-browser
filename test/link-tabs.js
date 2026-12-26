// Links open behind the page you're on, in the order you clicked. Run: node test/link-tabs.js (starts the real Sultan)
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, urls, step, done } = require('./app');
const LINKS = 12;
const server = http.createServer((req, res) => {
  const name = req.url.slice(1);
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><title>' + name + '</title>' + Array.from({ length: LINKS }, (_, i) => `<p><a id="l${i}" target="_blank" href="/${name}-${i}">link ${i}</a></p>`).join(''));
});
function stripAgrees() {
  const children = [...tabsEl.children];
  return tabs.length > 0 && children.length === tabs.length &&
    children.every((x, i) => tabs[i].tab === x);
}
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-links-')));
  const m = await s.unlock('link-tabs-12', true);
  const names = async () => (await urls(m)).map((u) => u.replace(site, ''));
  const strip = () => m.evaluate(stripAgrees);
  const page = async (name) => { for (let i = 0; i < 60; i++) { const t = (await s.browser.targets()).find((x) => x.type() === 'webview' && x.url() === site + name); if (t) return t.page(); await sleep(250); } throw new Error('no page ' + name); };
  const front = () => m.evaluate(() => current().view.getURL());
  const is = (got, want) => JSON.stringify(got) === JSON.stringify(want) || got;

  await m.evaluate((u) => { newTab('about:blank'); activate(tabs[0].id); current().view.loadURL(u).catch(() => {}); }, site + 'a');
  const a = await page('a'); await sleep(1500);
  const want = ['a', ...Array.from({ length: LINKS }, (_, i) => 'a-' + i), 'about:blank'];
  await step('a dozen links open in the order of the clicks', async () => {
    for (let i = 0; i < LINKS; i++) { await a.click('#l' + i); await sleep(120); }
    await sleep(2500); return is(await names(), want);
  });
  await step('you stay on the page you were reading', async () => is(await front(), site + 'a'));
  await step('the pages behind have loaded', async () => is(await m.evaluate(() => tabs.slice(1, 13).map((t) => t.title)), want.slice(1, 13)));
  await step('a link tab with its own link tabs does not break the row', async () => {
    await m.evaluate(() => { while (tabs.length > 3) closeTab(tabs[2].id); activate(tabs[1].id); });
    const b = await page('a-0'); await sleep(800); await b.click('#l1'); await sleep(900);
    await m.evaluate(() => activate(tabs[0].id)); await sleep(800); await a.click('#l5'); await sleep(900);
    return is(await names(), ['a', 'a-0', 'a-0-1', 'a-5', 'about:blank']);
  });
  await step('nor does closing the tab in between', async () => {
    await m.evaluate(() => closeTab(tabs[1].id)); await sleep(400); await a.click('#l6'); await sleep(900);
    return is(await names(), ['a', 'a-0-1', 'a-5', 'a-6', 'about:blank']);
  });
  await step('a link lands beside its own page even when you already moved on', async () => {
    a.click('#l7').catch(() => {}); await sleep(150); // not awaited: the page is hidden a moment later
    await m.evaluate(() => activate(tabs.at(-1).id)); await sleep(1500);
    return is([await names(), await front()], [['a', 'a-0-1', 'a-5', 'a-6', 'a-7', 'about:blank'], 'about:blank']);
  });
  await step('the + button still opens a tab to type in, at the end', async () => {
    await m.evaluate(() => document.getElementById('btn-newtab').click()); await sleep(600);
    return is(await m.evaluate(() => tabs.indexOf(current()) === tabs.length - 1), true);
  });
  await step('a tab can be dragged by its icon', async () => {
    const [from, to, id] = await m.evaluate(() => { const at = (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }; tabs[0].tab.scrollIntoView(); const f = tabs[0].tab.querySelector('.fav'); f.src = 'assets/sultan.png'; f.hidden = false; return [at(f), at(tabs[2].tab), tabs[0].id]; });
    await m.mouse.move(...from); await m.mouse.down(); await m.mouse.move(to[0] + 40, to[1], { steps: 8 }); await m.mouse.up();
    return await m.evaluate((id) => tabs.findIndex((t) => t.id === id), id) > 0;
  });
  await step('a link dropped on the tab strip opens in a new tab', async () => {
    const n = await m.evaluate((u) => { const d = new DataTransfer(); d.setData('text/uri-list', u + 'dropped'); document.querySelector('.top').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); return tabs.length; }, site); await sleep(900);
    return (await names()).includes('dropped') || n;
  });
  await step('the strip and the list agree', async () => is(await strip(), true));
  await step('no errors in the window', async () => is(s.errors, []));
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
