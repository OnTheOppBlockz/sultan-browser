// Headphones unplugged: everything stops, also players embedded from another site and tabs in the background, even when a page hangs.
// The volume limit reaches embedded players too. Run: node test/headphones.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const wav = (() => { const n = 8000 * 20, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 5)); return b; })();
(async () => {
  const server = http.createServer((q, r) => {
    if (q.url === '/a.wav') { r.setHeader('Content-Type', 'audio/wav'); return r.end(wav); }
    r.setHeader('Content-Type', 'text/html'); const port = server.address().port;
    if (q.url === '/player') return r.end('<audio id="a" loop src="/a.wav"></audio><script>onmessage=(e)=>{if(e.data==="go")a.play();parent.postMessage({p:a.paused,v:a.volume},"*")}</script>');
    if (q.url === '/hang') return r.end('<title>hang</title><audio id="a" loop src="/a.wav"></audio>');
    if (q.url === '/behind') return r.end('<title>behind</title><iframe allow="autoplay" src="http://127.0.0.1:' + port + '/auto"></iframe><script>let last;onmessage=(e)=>last=e.data;const ask=(x)=>new Promise(r=>{frames[0].postMessage(x,"*");setTimeout(()=>r(last),400)})</script>');
    if (q.url === '/auto') return r.end('<audio id="a" autoplay src="/a.wav"></audio><script>onmessage=()=>parent.postMessage({p:a.paused,t:a.currentTime},"*")</script>');
    r.end('<title>frame</title><iframe allow="autoplay" src="http://127.0.0.1:' + port + '/player"></iframe><script>let last;onmessage=(e)=>last=e.data;const ask=(x)=>new Promise(r=>{frames[0].postMessage(x,"*");setTimeout(()=>r(last),400)})</script>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-phones-'));
  const s = await start(ud, { args: ['--autoplay-policy=no-user-gesture-required'] }), m = await s.unlock('headphones-123', true); await sleep(1000);
  await m.evaluate(() => { window.outs = 2; navigator.mediaDevices.enumerateDevices = async () => Array.from({ length: window.outs }, () => ({ kind: 'audiooutput' })); });
  await m.evaluate((u) => newTab(u), site + '/frame'); await sleep(1500);
  const embedded = (x) => m.evaluate((y) => tabs.find((t) => t.title === 'frame').view.executeJavaScript('ask("' + y + '")', true), x);
  await step('an embedded player plays', async () => { await embedded('go'); await sleep(900); const x = await embedded('?'); return x.p === false || x; });
  await step('the volume limit reaches it', async () => { const x = await embedded('?'); return x.v <= .61 || x; });
  await step('an embedded video in a tab opened behind waits until you look at it', async () => {
    await m.evaluate((u) => { newTab(u, { background: true }); }, site + '/behind'); await sleep(2600);
    const ask = () => m.evaluate(() => tabs.find((t) => t.title === 'behind').view.executeJavaScript('ask("?")', true));
    const before = await ask(); await m.evaluate(() => activate(tabs.find((t) => t.title === 'behind').id)); await sleep(1200); const after = await ask();
    await m.evaluate(() => closeTab(tabs.find((t) => t.title === 'behind').id)); await sleep(300);
    return (before.p && before.t < 1.2 && !after.p) || [before, after]; });
  await step('a clip beside it ends: the tab still counts as playing', async () => { await m.evaluate(() => { const v = tabs.find((t) => t.title === 'frame').view; return v.executeJavaScript('(async()=>{const c=new Audio("/a.wav");document.body.append(c);await c.play();setTimeout(()=>c.pause(),400)})()', true); }); await sleep(1600); return m.evaluate(() => { const t = tabs.find((x) => x.title === 'frame'); return t.playing === true || String(t.playing); }); });
  await m.evaluate((u) => newTab(u), site + '/hang'); await sleep(1200);
  await m.evaluate(() => { current().view.executeJavaScript('a.play()', true); }); await sleep(900);
  await m.evaluate(() => { current().view.executeJavaScript('const t=Date.now();while(Date.now()-t<4000);').catch(() => {}); }); await sleep(200);
  const at = Date.now(); await m.evaluate(() => { window.outs = 1; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
  await step('unplugged: the embedded one stops at once, although another page hangs', async () => { await sleep(700); const x = await embedded('?'); return (x.p === true && Date.now() - at < 3500) || [x, Date.now() - at]; });
  await step('the hanging page stops as well, and nothing stays muted by it', async () => { await sleep(5000); const x = await m.evaluate(async () => [await current().view.executeJavaScript('a.paused'), tabs.map((t) => !!(t.view && t.view.isAudioMuted()) === !!tabSilent(t))]); return (x[0] && x[1].every(Boolean)) || x; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
