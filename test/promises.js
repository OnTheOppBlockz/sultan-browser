// The README's promises, checked one by one in the running browser. Run: node test/promises.js
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const PW = 'promises-test-1', DECOY = 'decoy-pass-12';
// Works without files from elsewhere: a tiny certificate is made for the run, and Sultan is told to accept it
function certificate(dir) {
  const key = path.join(dir, 'k.pem'), cert = path.join(dir, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '3', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}
const VIDEO = '<video id="v" src="/clip.webm" width="320" height="180" muted loop autoplay></video>';
const LOGIN = '<form method="post" action="/in"><input name="user" autocomplete="username"><input name="pass" type="password" autocomplete="current-password"><button id="b">Sign in</button></form>';
const ORDER = '<form><input name="name" autocomplete="name"><input name="street" autocomplete="address-line1"><input name="zip" autocomplete="postal-code"><input name="city" autocomplete="address-level2"></form>';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-promises-')), ud = path.join(dir, 'data'), out = path.join(dir, 'out.webm');
  const asked = [];
  const server = https.createServer(certificate(dir), (req, res) => {
    asked.push(req.url);
    if (req.url === '/a.pdf') { res.setHeader('Content-Type', 'application/pdf'); return res.end(PDF); }
    if (req.url === '/clip.webm') {
      const file = fs.readFileSync(path.join(__dirname, 'clip.webm')), from = Number(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] || 0);
      res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': file.length - from, ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${file.length - 1}/${file.length}` } : {}) });
      return res.end(file.subarray(from));
    }
    res.setHeader('Content-Type', 'text/html');
    const body = { '/video': VIDEO, '/login': LOGIN, '/order': ORDER, '/tabs': '<body style="background:#c33"><h1>Red page</h1><a id="l" target="_blank" href="/one">one</a>' }[req.url.split('?')[0]];
    res.end('<!doctype html><title>' + req.url + '</title>' + (body || '<h1>' + req.url + '</h1><p>text</p>'));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'https://localhost:' + server.address().port;
  const open = () => start(ud, { args: ['--ignore-certificate-errors'], env: { SULTAN_DIALOG_PATH: out, SULTAN_DOWNLOAD_DIR: dir } });
  let s = await open(), m = await s.unlock(PW, true);
  const E = (f, ...a) => m.evaluate(f, ...a), V = (c) => E((c) => current().view.executeJavaScript(c, true), c);
  const visit = async (p, wait = 1200) => { await E((u) => { newTab(u); }, site + p); await sleep(wait); };
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) || a;

  await step('page shader: Mono makes pages grey, Off removes it', async () => { await visit('/tabs'); const f = () => V('getComputedStyle(document.documentElement).filter'); await E(() => saveSetting({ pageFilter: 'mono' })); await sleep(500); const a = await f(); await E(() => saveSetting({ pageFilter: 'none' })); await sleep(500); return is([/grayscale/.test(a), await f()], [true, 'none']); });
  await step('dark pages: sites are asked for their dark design', async () => { const f = () => V('matchMedia("(prefers-color-scheme: dark)").matches'); const a = await f(); await E(() => saveSetting({ darkSites: true })); await sleep(600); const b = await f(); await E(() => saveSetting({ darkSites: false })); await sleep(400); return is([a, b, await f()], [false, true, false]); });
  await step('tracking tags come off links', async () => { await visit('/tagged?fbclid=abc&keep=1&gclid=x'); return E(() => urlEl.value.endsWith('/tagged?keep=1') || urlEl.value); });
  await step('a PDF opens in the tab', async () => { await visit('/a.pdf', 2500); return is(await V('document.contentType'), 'application/pdf'); });
  await step('tab preview has a picture', async () => { await E((u) => activate(tabs.find((t) => tabUrl(t) === u + '/tabs').id), site); await sleep(1200); return E(async () => { const p = await window.sultan.tabPreview(current().view.getWebContentsId()); const u = typeof p === 'string' ? p : p?.image || p?.data || ''; return /^data:image/.test(u) || JSON.stringify(p).slice(0, 80); }); });
  await step('snapshot of the visible area', () => E(async () => { const id = current().view.getWebContentsId(); const x = await window.sultan.snapshot(id, 'tile'); return /^data:image\/png/.test(x) || String(x).slice(0, 60); }));
  await step('snapshot: drag over the page and it is on the clipboard, ready to paste', async () => {
    await E(() => { HOTKEYS.snapshot(); }); await m.waitForSelector('.snip .shot-stage canvas');
    const r = await E(() => { const c = document.querySelector('.snip canvas').getBoundingClientRect(), v = current().view.getBoundingClientRect(); return { x: c.x, y: c.y, off: Math.abs(c.x - v.x) + Math.abs(c.y - v.y) + Math.abs(c.width - v.width) + Math.abs(c.height - v.height) }; });
    await m.mouse.move(r.x + 40, r.y + 80); await m.mouse.down(); await m.mouse.move(r.x + 240, r.y + 200, { steps: 4 }); await m.mouse.up();
    await m.waitForSelector('.shot-card');
    const size = await E(async () => { const [item] = await navigator.clipboard.read(), b = await createImageBitmap(await item.getType('image/png')); return [b.width / devicePixelRatio, b.height / devicePixelRatio].map(Math.round); });
    const left = await E(() => { const open = !!document.querySelector('.snapshot'); pageSnapshot.cancel(); return open || !!document.querySelector('.shot-card'); });
    return is([size, r.off < 2, left], [[200, 120], true, false]); });
  await step('remembers speed per site, and keeps the volume limit', async () => {
    await visit('/video', 2500); await V('v.playbackRate=1.25'); await sleep(900); const a = await V('v.playbackRate'); await V('v.muted=false;v.volume=1'); await sleep(400); const vol = await V('v.volume');
    await visit('/video', 2500); const b = await V('v.playbackRate'); return is([a, b, vol <= 0.6], [1.25, 1.25, true]);
  }, 60000);
  await step('a video added to Private videos is encrypted and plays from there', async () => {
    fs.copyFileSync(path.join(__dirname, 'clip.webm'), out); await E(() => window.sultan.videosImport()); fs.rmSync(out);
    const n = await E(async () => { privateVideos = await window.sultan.videosList(); return privateVideos.length; }); if (n !== 1) return n;
    const files = fs.readdirSync(ud, { recursive: true }).map((f) => path.join(ud, String(f))).filter((f) => { try { return fs.statSync(f).isFile() && fs.readFileSync(f).includes('webmB'); } catch { return false; } });
    await E(() => { newTab(videoUrl(privateVideos[0])); }); await sleep(2500); return is([await V('(() => { const v = document.querySelector("video"); return v.duration > 20 && !v.error; })()'), files.length], [true, 0]);
  });
  await step('a sign-in is offered, saved and filled in next time', async () => {
    await visit('/login'); await V('document.querySelector("[name=user]").value="jo";document.querySelector("[name=pass]").value="s3cret!";for(const i of document.querySelectorAll("input"))i.dispatchEvent(new Event("input",{bubbles:true}));document.getElementById("b").click()'); await sleep(2500);
    const offered = await E(() => !document.getElementById('savebar').hidden); await E(() => [...document.querySelectorAll('#savebar button')].find((b) => /save/i.test(b.textContent))?.click()); await sleep(700);
    await visit('/login', 2000); const v = await E(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; }); await m.mouse.move(v[0] + 400, v[1] + 300); await m.mouse.move(v[0] + 60, v[1] + 18, { steps: 5 }); await sleep(400); // (it goes in when you move onto the form)
    return is([offered, await V('document.querySelector("[name=user]").value + "/" + document.querySelector("[name=pass]").value')], [true, 'jo/s3cret!']);
  });
  await step('a saved address is offered and picked with the keyboard', async () => {
    await E(() => window.sultan.autofillSave('address', { name: 'Jo Doe', street: 'Main St 1', zip: '12345', city: 'Berlin' })); await visit('/order');
    const at = await E(() => { const r = current().view.getBoundingClientRect(); return [r.x + 40, r.y + 18]; }); await m.mouse.click(...at); await sleep(900);
    const page = await (await s.browser.targets()).filter((t) => t.url() === site + '/order').pop().page(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(700);
    return is(await V('[...document.querySelectorAll("input")].map((i) => i.value).join("|")'), 'Jo Doe|Main St 1|12345|Berlin');
  });
  await step('own wallpaper shows on the start page', async () => {
    await E(async () => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.fillStyle = '#0a7'; x.fillRect(0, 0, 64, 36); await window.sultan.wallpaperSet(c.toDataURL('image/jpeg')); await saveSetting({ startPage: 'sultan', wallpaper: 'mine' }); refreshStartPage(); newTab(); }); await sleep(2000);
    return V('/^url\\("(data|blob):/.test(getComputedStyle(document.getElementById("mywp")).backgroundImage) || getComputedStyle(document.getElementById("mywp")).backgroundImage.slice(0,60)');
  });
  await step('cleaner clears cookies of the session but not favorites', async () => { await E(async (u) => { favorites = await window.sultan.vaultAdd({ title: 'Kept', url: u }); }, site + '/kept'); await visit('/tabs'); await V('document.cookie="a=1; path=/"'); await E(() => window.sultan.cleanerRun({ cookies: true })); await sleep(600); return is([await V('document.cookie'), await E(() => favorites.some((f) => f.title === 'Kept'))], ['', true]); });
  await step('backup file can be written', async () => { const r = await E((pw) => window.sultan.backupExport(pw), PW); return (fs.existsSync(out) && fs.statSync(out).size > 300) || r; });
  await step('decoy password opens a plain browser without your things', async () => {
    const set = await E((p) => window.sultan.setDuress(p), DECOY); m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500); m = s.main = await s.unlock(DECOY);
    const x = await E(() => [mode, document.body.classList.contains('plain'), favorites.some((f) => f.title === 'Kept'), getComputedStyle(document.getElementById('btn-settings')).display === 'none' || document.getElementById('btn-settings').hidden]); return is(x, ['decoy', true, false, true]) === true || [x, set];
  });
  await step('and your own password brings everything back', async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500); m = s.main = await s.unlock(PW); return is(await E(() => [mode, favorites.some((f) => f.title === 'Kept'), settings.wallpaper]), ['real', true, 'mine']); });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
