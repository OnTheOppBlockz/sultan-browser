// Sultan never mutes by itself. Real pages with real sound. Run: node test/sound-stays.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
// one minute of a quiet tone
const rate = 8000, wav = Buffer.alloc(44 + rate * 60, 128);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * 60, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(rate * 60, 40);
for (let i = 44; i < wav.length; i++) wav[i] = 128 + Math.round(20 * Math.sin(i / 3));
const server = http.createServer((req, res) => {
  if (req.url === '/tone.wav') { res.setHeader('Content-Type', 'audio/wav'); return res.end(wav); }
  res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>music</title><audio autoplay loop src="/tone.wav"></audio>');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-sound-')));
  const m = await s.unlock('sound-stays-12', true);
  const state = (i) => m.evaluate(async (i) => { const v = tabs[i].view; return { muted: v.isAudioMuted(), playing: await v.executeJavaScript('!document.querySelector("audio").paused') }; }, i);
  const plays = async (i) => { const x = await state(i); return (!x.muted && x.playing) || x; };
  await step('without sound the sound devices are left alone (that costs two processes)', () => m.evaluate(() => outputsWatched === false));
  await m.evaluate((u) => { newTab(u); newTab('about:blank'); activate(tabs[1].id); }, site + 'one'); await sleep(2500);
  await step('music plays', () => plays(1));
  await step('it goes on in another tab', async () => { await m.evaluate(() => activate(tabs[2].id)); await sleep(700); return plays(1); });
  await step('it goes on when another program is in front', async () => { await m.evaluate(() => { focusLost = true; applyAudio(); return showCover(); }); await sleep(500); return plays(1); });
  await step('and after coming back', async () => { await m.evaluate(() => { focusLost = false; document.body.classList.remove('covered'); applyAudio(); activate(tabs[1].id); }); await sleep(500); return plays(1); });
  await step('music in a tab opened behind waits', async () => { await m.evaluate((u) => { newTab(u, { opener: current(), background: true }); }, site + 'two'); await sleep(2500); const x = await state(2); return (x.muted && !x.playing) || x; });
  await step('and starts when you open that tab', async () => { await m.evaluate(() => activate(tabs[2].id)); await sleep(900); return plays(2); });
  await step('Alt+M still turns everything off and on', async () => { const both = () => m.evaluate(() => [1, 2].map((i) => tabs[i].view.isAudioMuted()).join()); await m.evaluate(() => toggleMute()); await sleep(300); const off = await both(); await m.evaluate(() => toggleMute()); await sleep(300); return [off, await both()].join('|') === 'true,true|false,false'; });
  await step('headphones unplugged: the music pauses', async () => {
    const watched = await m.evaluate(() => { const w = outputsWatched; audioOutputs = 99; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); return w; });
    await sleep(1500); const x = await state(2); return (watched && !x.playing) || { watched, ...x }; });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
