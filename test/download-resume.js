// A connection that breaks: the download goes on by itself where it stopped; if the site stays away, it waits for Resume. Run: node test/download-resume.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const whole = Buffer.alloc(3000000, 'Sultan resumes '), asked = [];
  let away = false; // the site can't be reached for a while
  const server = http.createServer((q, r) => {
    if (away) return q.socket.destroy();
    const from = Number(/bytes=(\d+)-/.exec(q.headers.range || '')?.[1] || 0); asked.push(from);
    r.writeHead(from ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="big.bin"', 'Accept-Ranges': 'bytes', ETag: '"one"', 'Content-Length': whole.length - from, ...(from ? { 'Content-Range': 'bytes ' + from + '-' + (whole.length - 1) + '/' + whole.length } : {}) });
    if (from) return r.end(whole.subarray(from));
    r.write(whole.subarray(0, 1000000)); setTimeout(() => { away = /away/.test(q.url); r.destroy(); }, 700);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-resume-')), files = path.join(dir, 'files'); fs.mkdirSync(files);
  const s = await start(path.join(dir, 'data'), { env: { SULTAN_DOWNLOAD_DIR: files } }), m = await s.unlock('resume-test-12', true);
  const get = async (name) => { asked.length = 0; await m.evaluate((u) => { newTab(u); }, 'http://localhost:' + server.address().port + '/' + name); await sleep(3500); };
  await m.evaluate(() => saveSetting({ virusCheck: false }));
  const now = () => m.evaluate(() => [...downloadsList.values()].map((d) => [d.state, !!d.paused]).at(-1));
  await step('a short break: it goes on by itself, from where it stopped', async () => { await get('big.bin'); const x = await now(); return (x?.[0] === 'completed' && asked.length === 2 && asked[1] > 0 && fs.readFileSync(path.join(files, 'big.bin')).equals(whole)) || [x, asked]; });
  fs.rmSync(path.join(files, 'big.bin'));
  await step('the site stays away: it waits and can be resumed, instead of looking busy for ever', async () => { await get('away.bin'); const x = await now(); return x?.join() === 'progressing,true' || x; });
  await step('Resume in the list finishes it from where it stopped', async () => {
    away = false;
    await m.evaluate(() => document.getElementById('btn-downloads').click()); await m.waitForSelector('.dl [data-action=pause]', { timeout: 5000 }); await sleep(700); await m.evaluate(() => document.querySelector('.dl [data-action=pause]').click()); // (one button for both)
    await sleep(2500);
    const x = await now(); return (x?.[0] === 'completed' && asked.length === 2 && asked[1] > 0) || [x, asked];
  });
  await step('the file is whole', () => fs.readFileSync(path.join(files, 'big.bin')).equals(whole));
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
