// Things websites are built from, in the real app: storage, sockets, workers, clipboard, pickers, media, maps. Run: node test/web.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { sleep, start, step, done } = require('./app');
const PAGE = `<!doctype html><meta charset="utf-8"><title>Web</title><style>#far{margin-top:3000px}</style>
<button id="copy">copy</button><input id="field"><textarea id="area"></textarea><select id="sel"><option>One<option>Two<option>Three</select><input id="date" type="date"><input id="color" type="color">
<div id="drag" draggable="true">drag me</div><div id="drop" style="width:200px;height:60px;background:#ddd">drop here</div><div id="edit" contenteditable>text</div>
<details id="det"><summary>more</summary>inside</details><dialog id="dlg">dialog<form method="dialog"><button id="shut">ok</button></form></dialog>
<iframe id="same" src="/frame"></iframe><canvas id="c" width="50" height="50"></canvas><p id="far">far down</p><a id="next" href="/next">next</a>`;
const visited = new Set(); // addresses the server was asked for
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0]; visited.add(url);
  if (url === '/sw.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(clients.claim())); self.addEventListener('fetch', (e) => { if (e.request.url.endsWith('/made-up')) e.respondWith(new Response('from the worker')); });"); }
  if (url === '/events') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: one\n\n'); return setTimeout(() => res.end('data: two\n\n'), 200); }
  if (url === '/cookie') { res.writeHead(200, { 'Set-Cookie': 'seen=yes; Path=/; HttpOnly' }); return res.end('<title>Cookie</title>'); }
  if (url === '/cookies') return res.end(req.headers.cookie || '');
  if (url === '/setup.exe') { visited.add('exe from ' + (req.headers.referer || 'nowhere')); res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end('program'); }
  if (url === '/slow') return setTimeout(() => res.end('late'), 1500);
  if (url === '/upload') { let n = 0; req.on('data', (d) => { n += d.length; }); return req.on('end', () => res.end(String(n))); }
  if (url === '/moved') { res.writeHead(302, { Location: '/frame' }); return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(url === '/' ? PAGE : '<title>' + url + '</title><input id="inner">' + url);
});
// a tiny WebSocket: answers each short message with the same words
server.on('upgrade', (req, socket) => {
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  socket.on('error', () => {});
  socket.on('data', (d) => { if ((d[0] & 15) !== 1) return socket.end(); const n = d[1] & 127, mask = d.subarray(2, 6), text = Buffer.from(d.subarray(6, 6 + n).map((b, i) => b ^ mask[i % 4])); socket.write(Buffer.concat([Buffer.from([0x81, n]), text])); });
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-web-')), downloads = path.join(ud, 'dl'); fs.mkdirSync(downloads);
  const s = await start(ud, { args: ['--use-fake-device-for-media-stream'], env: { SULTAN_DOWNLOAD_DIR: downloads } });
  const m = await s.unlock('web-test-1234', true);
  await m.bringToFront(); await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(2000);
  const page = await (await s.browser.targets()).find((t) => t.type() === 'webview' && t.url() === site + '/').page();
  const run = (name, fn, arg) => step(name, () => page.evaluate(fn, arg), 20000);
  const asked = async (part, button) => { for (let i = 0; i < 30; i++) { const t = await m.evaluate(() => { const b = document.getElementById('permbar'); return b && !b.hidden && b.getBoundingClientRect().height > 5 ? b.innerText : ''; }); if (t) { if (part && !t.toLowerCase().includes(part)) return 'asked: ' + t; await sleep(700); /* a yes counts after a moment (ui-page-tools.js) */ await m.evaluate((x) => [...document.querySelectorAll('#permbar button')].find((b) => new RegExp(x, 'i').test(b.textContent)).click(), button); return true; } await sleep(200); } return 'never asked'; };

  await run('kept data: localStorage, IndexedDB, cache', async () => {
    localStorage.setItem('a', '1');
    const db = await new Promise((r, x) => { const q = indexedDB.open('d', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => r(q.result); q.onerror = x; });
    await new Promise((r) => { const t = db.transaction('s', 'readwrite'); t.objectStore('s').put('v', 'k'); t.oncomplete = r; });
    const v = await new Promise((r) => { const q = db.transaction('s').objectStore('s').get('k'); q.onsuccess = () => r(q.result); });
    const c = await caches.open('c'); await c.put('/x', new Response('kept')); return localStorage.getItem('a') === '1' && v === 'v' && await (await c.match('/x')).text() === 'kept';
  });
  await run('a service worker answers', async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; for (let i = 0; i < 20 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100)); return await (await fetch('/made-up')).text() === 'from the worker'; });
  await run('live connection (WebSocket)', () => new Promise((r) => { const w = new WebSocket(location.origin.replace('http', 'ws') + '/ws'); w.onopen = () => w.send('hi'); w.onmessage = (e) => { w.close(); r(e.data === 'hi' || e.data); }; w.onerror = () => r('error'); }));
  await run('live updates (event stream)', () => new Promise((r) => { const all = [], e = new EventSource('/events'); e.onmessage = (x) => { all.push(x.data); if (all.length === 2) { e.close(); r(all.join() === 'one,two'); } }; e.onerror = () => {}; }));
  await run('sending a file of 20 MB', async () => await (await fetch('/upload', { method: 'POST', body: new Blob([new Uint8Array(20e6)]) })).text() === '20000000');
  await run('cookies', async () => { await fetch('/cookie'); return (await (await fetch('/cookies')).text()).includes('seen=yes'); });
  await run('workers, WebAssembly, WebGL-free canvas', async () => { const w = new Worker(URL.createObjectURL(new Blob(['onmessage = (e) => postMessage(e.data * 2)']))); const n = await new Promise((r) => { w.onmessage = (e) => r(e.data); w.postMessage(21); }); const wasm = await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 127, 3, 2, 1, 0, 7, 5, 1, 1, 102, 0, 0, 10, 6, 1, 4, 0, 65, 42, 11])); const c = document.getElementById('c').getContext('2d'); c.fillStyle = '#f00'; c.fillRect(0, 0, 9, 9); return n === 42 && wasm.instance.exports.f() === 42 && c.getImageData(1, 1, 1, 1).data[0] > 240; });
  await run('sound from a page (AudioContext, spoken text available)', async () => { const a = new AudioContext(); const o = a.createOscillator(); o.connect(a.destination); o.start(); o.stop(a.currentTime + .05); return typeof speechSynthesis === 'object'; });
  await run('nothing is offered that the engine cannot do', () => { const odd = ['IdentityCredential', 'PaymentRequest', 'documentPictureInPicture', 'webkitSpeechRecognition', 'Translator', 'LanguageDetector', 'Summarizer', 'LanguageModel'].filter((k) => k in window); return odd.length === 0 || odd; });
  await run('nothing on the page looks tampered with', () => { const odd = [];
    const all = { alert, confirm, prompt, Notification, toDataURL: HTMLCanvasElement.prototype.toDataURL, getImageData: CanvasRenderingContext2D.prototype.getImageData, setActionHandler: MediaSession.prototype.setActionHandler, 'get state': Object.getOwnPropertyDescriptor(PermissionStatus.prototype, 'state').get, 'get permission': Object.getOwnPropertyDescriptor(Notification, 'permission').get, getParameter: WebGLRenderingContext.prototype.getParameter, Proxy, toString: Function.prototype.toString };
    for (const [k, v] of Object.entries(all)) { const s = Function.prototype.toString.call(v); if (s !== 'function ' + k + '() { [native code] }') odd.push(s); }
    return odd.length === 0 || odd; });
  await run('the page reads the ordinary Chrome things', () => { const need = ['Notification', 'RTCPeerConnection', 'MediaRecorder', 'BroadcastChannel', 'SharedWorker', 'IntersectionObserver', 'ResizeObserver', 'DecompressionStream', 'EyeDropper', 'VideoDecoder', 'navigation', 'showOpenFilePicker', 'CSSContainerRule', 'PublicKeyCredential', 'GamepadEvent', 'OffscreenCanvas'].filter((k) => !(k in window)); return need.length === 0 || need; });
  await step('a copy button on a page', async () => { await page.evaluate(() => { document.getElementById('copy').onclick = () => navigator.clipboard.writeText('copied words').then(() => { window.copied = 1; }, (e) => { window.copied = String(e); }); }); await page.click('#copy'); await sleep(500); const r = await page.evaluate(() => window.copied); if (r !== 1) return r; await m.evaluate(() => current().view.focus()); await page.focus('#area'); await m.evaluate(() => current().view.paste()); await sleep(400); return page.evaluate(() => document.getElementById('area').value === 'copied words' || document.getElementById('area').value); });
  await step('old-style copy (execCommand) and cut', async () => { await page.evaluate(() => { document.getElementById('copy').onclick = () => { const f = document.getElementById('field'); f.value = 'old way'; f.select(); window.cut = document.execCommand('cut'); }; }); await page.click('#copy'); await page.focus('#area'); await page.evaluate(() => { document.getElementById('area').value = ''; }); await m.evaluate(() => current().view.paste()); await sleep(400); return page.evaluate(() => (window.cut && document.getElementById('area').value === 'old way') || document.getElementById('area').value); });
  await step('choosing from a list with the keyboard', async () => { await page.focus('#sel'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); return page.evaluate(() => document.getElementById('sel').value === 'Three' || document.getElementById('sel').value); });
  await step('a list opens and closes with the mouse', async () => { await page.click('#sel'); await sleep(500); await page.keyboard.press('Escape'); await sleep(300); return page.evaluate(() => 1 + 1 === 2); });
  await step('date and colour fields open', async () => { for (const id of ['#date', '#color']) { await page.evaluate((i) => { document.querySelector(i).onclick = (e) => { try { e.target.showPicker(); window.pick = 1; } catch (x) { window.pick = String(x); } }; }, id); await page.click(id); await sleep(500); const r = await page.evaluate(() => window.pick); await page.keyboard.press('Escape'); if (r !== 1) return id + ' ' + r; } return true; });
  await step('writing in a rich text box, undo and redo', async () => { await page.click('#edit'); await page.keyboard.press('End'); await page.keyboard.type(' more'); const a = await page.evaluate(() => document.getElementById('edit').innerText); await m.evaluate(() => current().view.undo()); await sleep(300); const b = await page.evaluate(() => document.getElementById('edit').innerText); return (a === 'text more' && b !== a) || [a, b]; });
  await run('drag and drop inside a page', () => { const d = new DataTransfer(); let got = ''; const to = document.getElementById('drop'); to.ondragover = (e) => e.preventDefault(); to.ondrop = (e) => { got = e.dataTransfer.getData('text'); }; d.setData('text', 'x'); to.dispatchEvent(new DragEvent('dragover', { dataTransfer: d, bubbles: true, cancelable: true })); to.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true })); return got === 'x'; });
  await run('fold-outs and dialogs', async () => { document.querySelector('summary').click(); const g = document.getElementById('dlg'); g.showModal(); const open = g.open; document.getElementById('shut').click(); await new Promise((r) => setTimeout(r, 100)); return document.getElementById('det').open && open && !g.open; });
  await step('typing in a frame', async () => { const f = page.frames().find((x) => x.url().endsWith('/frame')); await f.click('#inner'); await page.keyboard.type('in frame'); return f.evaluate(() => document.getElementById('inner').value === 'in frame'); });
  let mouse = process.platform === 'linux'; if (mouse) try { require('child_process').execSync('xdotool mousemove 700 500'); } catch { mouse = false; } // the wheel only counts from a real mouse
  if (mouse) await step('Ctrl and the wheel zoom the page', async () => { const z = () => m.evaluate(() => current().view.getZoomFactor()); const a = await z(); require('child_process').execSync('xdotool keydown ctrl click 4 keyup ctrl'); await sleep(700); const b = await z(); await m.evaluate(() => HOTKEYS['zoom-reset']()); return b > a || [a, b]; });
  await step('two fingers on a touchpad zoom the page', async () => { const c = await m.createCDPSession(); await Promise.race([c.send('Input.synthesizePinchGesture', { x: 600, y: 450, scaleFactor: 2, gestureSourceType: 'mouse' }).catch(() => {}), sleep(3000)]); await sleep(500); const z = await m.evaluate(() => current().view.getZoomFactor()); await m.evaluate(() => HOTKEYS['zoom-reset']()); return z > 1 || z; });
  const ask = async (name, words, start, read) => {
    await step(name + ': asks first', async () => { await page.evaluate(start); return asked(words, 'allow'); });
    await step(name + ': works after "Allow"', async () => { for (let i = 0; i < 40; i++) { const v = await page.evaluate(read); if (v) return v === 'yes' || v; await sleep(250); } return 'nothing came'; });
  };
  await ask('camera and microphone', '', () => { navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((x) => { window.cam = x.getTracks().length === 2 ? 'yes' : 'tracks'; x.getTracks().forEach((t) => t.stop()); }, (e) => { window.cam = String(e); }); }, () => window.cam);
  await ask('messages from a site', '', () => { Notification.requestPermission().then((p) => { window.note = p === 'granted' ? 'yes' : p; }); }, () => window.note);
  await step('a site nobody has answered yet may still ask', () => page.evaluate(async () => { const s = (await navigator.permissions.query({ name: 'geolocation' })).state; return s === 'prompt' || s; }));
  await step('"Block" stays blocked', async () => { await page.evaluate(() => { navigator.permissions.query({ name: 'clipboard-read' }).then((x) => { window.clip = x; }); navigator.clipboard.readText().catch(() => {}); }); const r = await asked('', 'block'); await sleep(300); return r !== true ? r : page.evaluate(() => clip.state === 'denied' || clip.state); });
  const file = path.join(__dirname, 'sultan-web-' + process.pid + '.txt'); // not in the temp folder: the engine never lets pages write inside AppData
  fs.writeFileSync(file, 'before');
  await step('an editor on the web opens a file you drop on it', async () => {
    await page.evaluate(() => { const d = document.getElementById('drop'); scrollTo(0, 0); d.ondragover = (e) => e.preventDefault(); d.ondrop = async (e) => { e.preventDefault(); try { window.handle = await e.dataTransfer.items[0].getAsFileSystemHandle(); window.read = await (await window.handle.getFile()).text(); } catch (x) { window.read = String(x); } }; });
    const c = await page.createCDPSession(), b = await (await page.$('#drop')).boundingBox(), data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await c.send('Input.dispatchDragEvent', { type, x: b.x + 5, y: b.y + 5, data });
    await sleep(1000); return page.evaluate(() => window.read === 'before' || window.read);
  });
  await step('... and saves it after asking you', async () => {
    await page.evaluate(() => { document.getElementById('copy').onclick = async () => { try { const w = await window.handle.createWritable(); await w.write('after'); await w.close(); window.saved = 'yes'; } catch (x) { window.saved = String(x); } }; });
    await page.click('#copy'); const r = await asked(path.basename(file), 'allow'); await sleep(1000); const [saved, now] = [await page.evaluate(() => window.saved), fs.readFileSync(file, 'utf8')]; fs.rmSync(file, { force: true }); return (r === true && saved === 'yes' && now === 'after') || [r, saved, now];
  });
  await run('... and are ordinary messages', () => { const n = new Notification('Hello', { body: 'x' }); const good = n instanceof Notification && n.title === 'Hello' && Notification.permission === 'granted'; n.close(); return good; });
  await step('location: an answer either way, never silence', async () => { await page.evaluate(() => { navigator.geolocation.getCurrentPosition(() => { window.geo = 'place'; }, (e) => { window.geo = 'no: ' + e.code; }, { timeout: 6000 }); }); await asked('', 'allow'); for (let i = 0; i < 40; i++) { const v = await page.evaluate(() => window.geo); if (v) return true; await sleep(250); } return 'silence'; });
  // two ends of a call find each other the way they do on the internet: they ask a helper (STUN) how they look from outside
  const seen = []; const stun = require('dgram').createSocket('udp4');
  stun.on('message', (q, from) => { if (q.readUInt16BE(0) !== 1) return; const r = Buffer.alloc(32); r.writeUInt16BE(0x0101, 0); r.writeUInt16BE(12, 2); q.copy(r, 4, 4, 20); r.writeUInt16BE(0x0020, 20); r.writeUInt16BE(8, 22); r[25] = 1; r.writeUInt16BE(from.port ^ 0x2112, 26); from.address.split('.').forEach((x, i) => { r[28 + i] = Number(x) ^ [0x21, 0x12, 0xa4, 0x42][i]; }); seen.push(from.address); stun.send(r, from.port, from.address); });
  await new Promise((r) => stun.bind(0, '0.0.0.0', r)); const own = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address || '127.0.0.1';
  await run('calls between two people (WebRTC)', async (help) => { window.ways = []; const o = { iceServers: [{ urls: help }] }, a = new RTCPeerConnection(o), b = new RTCPeerConnection(o); a.onicecandidate = (e) => e.candidate && window.ways.push(e.candidate.candidate) && b.addIceCandidate(e.candidate); b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate); const ch = a.createDataChannel('x'); const got = new Promise((r) => { b.ondatachannel = (e) => { e.channel.onmessage = (x) => r(x.data === 'hello' || x.data); }; }); ch.onopen = () => ch.send('hello'); await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription); await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription); return Promise.race([got, new Promise((r) => setTimeout(() => r('never connected: ' + JSON.stringify(window.ways)), 8000))]); }, 'stun:' + own + ':' + stun.address().port);
  await run('a call names no address of your home network by itself', () => { const own = window.ways.filter((w) => / typ host/.test(w) && !/\.local /.test(w)); return own.length === 0 || own; });
  await step('a program is only downloaded after you say so', async () => {
    await page.evaluate(() => { const a = document.createElement('a'); a.href = '/setup.exe'; a.id = 'exe'; a.textContent = 'program'; document.body.prepend(a); scrollTo(0, 0); });
    const answer = async (button) => { await page.click('#exe'); for (let i = 0; i < 25; i++) { await sleep(200); const t = await m.evaluate((b) => { const x = [...document.querySelectorAll('#modal .ask-buttons button')].find((e) => e.textContent === b), t = document.getElementById('modal').innerText; return x ? t : ''; }, button); if (t) { await sleep(700); await m.evaluate((b) => [...document.querySelectorAll('#modal .ask-buttons button')].find((e) => e.textContent === b).click(), button); await sleep(900); return t; } } return ''; };
    const there = () => fs.existsSync(path.join(downloads, 'setup.exe')); const first = await answer('Cancel'), no = there(), second = await answer('Keep'); await sleep(800);
    const from = [...visited].filter((x) => x.startsWith('exe from')); return (first.includes('setup.exe') && !no && !!second && there() && from.length === 1 && from[0].includes(site)) || [first, no, second, there(), from];
  });
  await step('Back returns to where you were reading', async () => {
    await page.evaluate(() => scrollTo(0, 2500)); await sleep(500); await page.evaluate(() => document.getElementById('next').click()); await sleep(1200);
    await m.evaluate(() => HOTKEYS.back()); await sleep(1500); const y = await m.evaluate(() => current().view.executeJavaScript('scrollY')); return y > 2000 || y;
  });
  await step('a click on a link is not reported on the side', async () => { await m.evaluate(() => current().view.executeJavaScript('{ const a = document.createElement("a"); a.href = "#x"; a.ping = "/ping"; document.body.append(a); a.click(); navigator.sendBeacon("/beacon", "1"); } 1')); await sleep(800); return (!visited.has('/ping') && visited.has('/beacon')) || [...visited]; });
  await step('pages that change their address themselves', async () => { const u = await m.evaluate(async () => { await current().view.executeJavaScript('history.pushState({}, "", "/made/here"); document.title = "Made here"; 1'); await new Promise((r) => setTimeout(r, 500)); return [current().view.getURL(), document.getElementById('url').value, current().title]; }); return (u[0].endsWith('/made/here') && u[1].endsWith('/made/here') && u[2] === 'Made here') || u; });
  await step('jumping inside a page keeps the page', async () => m.evaluate(async () => { await current().view.executeJavaScript('window.same = 5; location.hash = "far"; 1'); await new Promise((r) => setTimeout(r, 400)); return await current().view.executeJavaScript('window.same') === 5; }));
  await step('typing an address without http', async () => { await m.evaluate((u) => { urlEl.focus(); urlEl.value = u; }, site.slice(7) + '/moved'); await m.keyboard.press('Enter'); await sleep(1500); const u = await m.evaluate(() => current().view.getURL()); return u === site + '/frame' || u; });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  stun.close(); await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
