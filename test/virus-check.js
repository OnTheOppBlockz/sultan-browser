// Finished downloads are checked by Microsoft Defender. On Windows the real one is asked. Run: node test/virus-check.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const { verdict, findDefender } = require('../virus-check');
// The harmless file every scanner reports as a test, in two halves so that nobody takes this file for one
const TEST_VIRUS = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR', '-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
const win = process.platform === 'win32';
(async () => {
  await step('what Defender says is read correctly, and "skipped" is never "safe"', () => {
    const f = 'C:\\x\\skipped 0x80070002.txt', said = (t) => 'Scan starting...\r\nScan finished.\r\nScanning ' + f + ' ' + t, got = [[0, said('found no threats.')], [2, said('found 1 threats.')], [0, said('was skipped.')],
      [2, '[Failed][0x80070002] The system cannot find the file specified.'], [2, 'CmdTool: Failed with hr = 0x800106ba'], [0, ''], [null, ''], ['ENOENT', '']].map((x) => verdict(...x, f)).join();
    return got === 'clean,threat,unchecked,unchecked,unchecked,unchecked,unchecked,unchecked' || got;
  });
  await step('also for names with letters that arrive changed', () => {
    const f = 'C:\\Users\\J\u00f6rg\\Gr\u00fc\u00dfe \u{1F3AC} (1).txt', said = (name, t) => 'Scan starting...\r\nScan finished.\r\nScanning ' + name + ' ' + t;
    const got = [[0, said(f, 'found no threats.')], [0, said('C:\\Users\\J\ufffdrg\\Gr??e  (1).txt', 'found no threats.')], [2, said('C:\\Users\\J?rg\\Gr??e  (1).txt', 'found 1 threats.')], [0, said('C:\\Users\\Other\\Gr??e  (1).txt', 'found no threats.')], [0, said('C:\\Users\\J?rg\\Gr??e  (1).txt', 'was skipped.')]].map(([c, t]) => verdict(c, t, f)).join();
    return got === 'clean,clean,threat,unchecked,unchecked' || got; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-virus-')), hook = path.join(dir, 'hook.js');
  // Elsewhere a stand-in answers, so the rest can be tested on any system
  fs.writeFileSync(hook, "const M = require('module'), load = M._load, fs = require('fs'); M._load = function (n, ...r) { return n === './virus-check' ? { check: (f) => new Promise((ok) => setTimeout(() => ok(f.includes('bad') ? 'threat' : 'clean'), 1500)) } : load.call(this, n, ...r); };");
  const server = http.createServer((req, res) => { const bad = req.url.includes('bad'); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + req.url.slice(1) + '"' }); res.end(bad ? TEST_VIRUS : 'hello'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const s = await start(path.join(dir, 'data'), { env: { SULTAN_DOWNLOAD_DIR: dir, ...(win ? {} : { NODE_OPTIONS: '--require "' + hook + '"' }) } }), m = await s.unlock('virus-test-12', true);
  await m.evaluate(() => { openPanel('downloads', T('Downloads'), renderDownloads); });
  const get = async (name) => {
    await m.evaluate((u) => { newTab(u); }, 'http://localhost:' + server.address().port + '/' + name);
    for (let i = 0; i < 150; i++) { await sleep(200); const d = await m.evaluate((n) => [...downloadsList.values()].find((x) => x.name === n), name); if (d && d.state === 'completed' && d.check !== 'checking') { await sleep(300); return d; } }
    return {};
  };
  const row = (name) => m.evaluate((n) => { const r = [...document.querySelectorAll('.dl')].find((x) => x.querySelector('.name').textContent === n); return r ? r.querySelector('.meta').textContent + ' | ' + [...r.querySelectorAll('button')].map((b) => b.textContent).join() : ''; }, name);
  if (win) console.log('Defender: ' + findDefender());
  await step('a good file is checked and can be opened', async () => { const d = await get('good \u00e9 file.txt'.replace(/[^\x20-\x7e]/g, 'e')); const r = await row(d.name); return d.check === 'clean' && /No threats found \| Open,Show in folder/.test(r) || { d, r }; });
  await step('a file with a (test) virus is reported and does not open', async () => {
    const d = await get('bad.txt'), r = await row('bad.txt'); if (d.check !== 'threat' || !/found a threat \| Delete,Keep at my own risk,Show in folder/.test(r)) return { d, r };
    const act = (a) => m.evaluate((id, x) => window.sultan.downloadAction(id, x), d.id, a);
    return [await act('open'), await act('drag'), fs.existsSync(path.join(dir, 'bad.txt'))].join() === 'false,false,true' || 'opened or gone';
  });
  await step('Delete removes the file and the entry', async () => {
    await m.evaluate(() => { [...document.querySelectorAll('.dl button')].find((b) => b.textContent === 'Delete').click(); }); await sleep(800);
    return !fs.existsSync(path.join(dir, 'bad.txt')) && await row('bad.txt') === '' || 'still there';
  });
  await step('kept at your own risk, it can be opened and the warning stays', async () => {
    const d = await get('bad-again.txt'); if (d.check !== 'threat') return d;
    await m.evaluate(() => { [...document.querySelectorAll('.dl button')].find((b) => b.textContent === 'Keep at my own risk').click(); }); await sleep(800);
    const r = await row('bad-again.txt'), again = await m.evaluate((id) => window.sultan.downloadAction(id, 'keep'), d.id);
    return /found a threat \| Open,Show in folder/.test(r) && again === false && fs.existsSync(path.join(dir, 'bad-again.txt')) || { r, again };
  });
  await step('only a file with a threat can be deleted from here', async () => { const id = await m.evaluate(() => [...downloadsList.values()][0].id); return await m.evaluate(async (x) => await window.sultan.downloadAction(x, 'delete') || await window.sultan.downloadAction(x, 'keep'), id) === false && fs.readdirSync(dir).some((f) => /^good/.test(f)); });
  await step('the check leaves no notes behind', () => { const left = fs.readdirSync(os.tmpdir()).filter((f) => /^sultan-check-/.test(f)); return !left.length || left; });
  await step('switched off, nothing is checked', async () => { await m.evaluate(() => saveSetting({ virusCheck: false })); await sleep(300); const d = await get('later.txt'), r = await row('later.txt'); return d.check === '' && /Open/.test(r) && !/threats/.test(r) || { d, r }; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
