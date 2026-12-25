// Theater mode: Esc in the page or in an embedded player ends all of it, and the toolbar button follows. Run: node test/theater.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const VIDEO = '<video id="v" src="/clip.webm" width="640" height="360" muted loop autoplay></video>';
(async () => {
  const clip = fs.readFileSync(path.join(__dirname, 'clip.webm'));
  const server = http.createServer((q, r) => {
    if (q.url === '/clip.webm') { r.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': clip.length }); return r.end(clip); }
    r.setHeader('Content-Type', 'text/html');
    r.end('<!doctype html><title>' + q.url + '</title>' + (q.url === '/outer' ? '<h1>Film</h1><iframe src="http://127.0.0.1:' + server.address().port + '/player" width="640" height="360" allowfullscreen></iframe>' : VIDEO));
  });
  await new Promise((r) => server.listen(0, r)); const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-theater-'))), m = await s.unlock('theater-test-12', true);
  await m.bringToFront();
  const lit = () => m.evaluate(() => document.getElementById('btn-theater').classList.contains('active'));
  const inside = async (at) => { for (const w of m.frames ? await s.browser.targets() : []) if (w.url() === site + at) return w.page(); };
  const marked = (f) => f.evaluate(() => !!document.getElementById('__sultan_theater'));
  const toggle = () => m.evaluate(() => toggleTheater()).then(() => sleep(400));
  const esc = (f) => f.evaluate(() => { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }).then(() => sleep(700));
  for (const at of ['/video', '/outer']) {
    await m.evaluate((u) => { newTab(u); }, site + at); await sleep(2500);
    const page = await inside(at), embedded = at === '/outer' ? page.frames().find((f) => f.url().endsWith('/player')) : page;
    const state = async () => [await lit(), await marked(page), await marked(embedded)].join();
    await step(at + ': on and off with the button', async () => { await toggle(); const on = await state(); await toggle(); return on + ' ' + await state() === 'true,true,true false,false,false' || on + ' ' + await state(); });
    await step(at + ': Esc ends it everywhere', async () => { await toggle(); const on = await state(); await esc(embedded); return on + ' ' + await state() === 'true,true,true false,false,false' || on + ' ' + await state(); });
    await step(at + ': and it starts again after that', async () => { await toggle(); const on = await state(); await esc(page); return on + ' ' + await state() === 'true,true,true false,false,false' || on + ' ' + await state(); });
  }
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
