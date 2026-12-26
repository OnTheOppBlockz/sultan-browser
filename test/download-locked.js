// A download goes on while Sultan is locked and is in the list again afterwards, but never for the decoy. Run: node test/download-locked.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const SIZE = 60, open = new Set(); // pieces of 64 KB, one every 200 ms
  const server = http.createServer((q, r) => {
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + q.url.slice(1) + '"', 'Content-Length': SIZE * 65536 });
    let n = 0; open.add(q.url); const t = setInterval(() => { if (n++ < SIZE) r.write(Buffer.alloc(65536, 7)); else { clearInterval(t); r.end(); } }, 200); r.on('close', () => { clearInterval(t); open.delete(q.url); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-dllock-')), files = path.join(dir, 'files'), PW = 'dl-lock-real-12', DECOY = 'dl-lock-decoy-12'; fs.mkdirSync(files);
  const s = await start(path.join(dir, 'data'), { env: { SULTAN_DOWNLOAD_DIR: files } }); let m = await s.unlock(PW, true);
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) || a;
  const get = async (name) => { await m.evaluate((u) => { newTab(u); }, 'http://localhost:' + server.address().port + '/' + name); await sleep(1500); };
  const list = () => m.evaluate(() => [...downloadsList.values()].map((d) => [d.name, d.state]));
  const lock = async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500); };
  await m.evaluate((p) => window.sultan.setDuress(p), DECOY); await m.evaluate(() => saveSetting({ virusCheck: false }));

  await get('film.bin');
  await step('it runs before locking', async () => is(await list(), [['film.bin', 'progressing']]));
  await lock();
  await step('it goes on while Sultan is locked', () => open.has('/film.bin'));
  await step('the decoy shows nothing of it, not even when it is done', async () => {
    m = await s.unlock(DECOY); const texts = await m.evaluate(async () => { const seen = []; new MutationObserver(() => seen.push(document.body.innerText)).observe(document.body, { childList: true, subtree: true, characterData: true }); while (seen.length < 1) { document.body.append(''); await new Promise((r) => setTimeout(r, 50)); } window.seenTexts = seen; return seen.length; });
    for (let i = 0; i < 60 && open.has('/film.bin'); i++) await sleep(300); await sleep(700);
    return is([texts > 0, open.size, await list(), await m.evaluate(() => (seenTexts.join() + document.body.innerText).includes('film'))], [true, 0, [], false]);
  });
  await lock(); m = await s.unlock(PW);
  await step('back with the real password it is in the list, finished', async () => is(await list(), [['film.bin', 'completed']]));
  await step('and the file is whole', () => is(fs.statSync(path.join(files, 'film.bin')).size, SIZE * 65536));
  await get('two.bin'); await lock(); m = await s.unlock(PW);
  await step('one that is still running can be stopped after unlocking', async () => {
    const now = await list(), id = await m.evaluate(() => [...downloadsList.values()].find((d) => d.state === 'progressing')?.id);
    await m.evaluate((id) => window.sultan.downloadAction(id, 'cancel'), id); await sleep(800); return is([now, open.size, (await list())[0][1]], [[['two.bin', 'progressing']], 0, 'cancelled']);
  });
  await get('three.bin');
  await step('erasing everything ends it', async () => { const before = open.size; m.evaluate((p) => window.sultan.wipeNow(p), PW).catch(() => {}); await sleep(2500); return is([before, open.size], [1, 0]); });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
