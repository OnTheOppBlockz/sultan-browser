// A site's video speed is remembered, and a private video goes on where you stopped (page-extras-preload.js).
// Run: node test/video-memory.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const wav = (seconds, rate = 8000) => { // a minute of silence is video enough for a <video>
  const head = Buffer.alloc(44), n = seconds * rate;
  head.write('RIFF', 0); head.writeUInt32LE(36 + n, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write('data', 36); head.writeUInt32LE(n, 40);
  return Buffer.concat([head, Buffer.alloc(n, 128)]);
};
(async () => {
  const film = wav(60), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-video-memory-')), own = path.join(ud, 'holiday.mp4'); fs.writeFileSync(own, film);
  const server = http.createServer((q, r) => {
    if (q.url === '/film') { r.setHeader('Content-Type', 'audio/wav'); r.setHeader('Content-Length', film.length); return r.end(film); }
    r.setHeader('Content-Type', 'text/html'); r.end('<title>Films</title><video src="/film" preload="auto" controls></video>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(ud, { env: { SULTAN_DIALOG_PATH: own } }), m = await s.unlock('video-memory-12', true);
  const open = async (url) => { await m.evaluate((u) => { newTab(u); }, url); await sleep(2600); };
  const page = (code) => m.evaluate((c) => current().view.executeJavaScript(c, true), code);
  const until = async (ask, good) => { let v; for (const end = Date.now() + 8000; Date.now() < end; await sleep(300)) { v = await ask(); if (good(v)) return true; } return v; };
  await open(site);
  await page('document.querySelector("video").playbackRate = 1.5; 0'); await sleep(1200);
  await open(site + 'next');
  await step('the next video on this site has the speed you chose', () => until(() => page('document.querySelector("video").playbackRate'), (v) => v === 1.5));
  const added = await m.evaluate(() => window.sultan.videosImport());
  await step('a private video is added', () => added.added === 1 || added);
  await open(await m.evaluate(async () => videoUrl((await window.sultan.videosList())[0])));
  await page('(async () => { const v = document.querySelector("video"); v.muted = true; v.currentTime = 20; await v.play(); await new Promise((r) => setTimeout(r, 400)); v.pause(); })()');
  await step('and Sultan knows where you stopped', () => until(() => m.evaluate(async () => (await window.sultan.videosList())[0].pos), (v) => v >= 20 && v < 30));
  await s.kill(); server.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
