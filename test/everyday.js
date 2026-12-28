// What people do on websites every day, in the real app.
// Run:  xvfb-run -a node test/everyday.js        (Linux)   or   node test/everyday.js   (Windows)
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8798, DEBUG = 9348, SITE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };
const PAGE = `<!doctype html><title>Everyday</title><style>button,a,input,select{display:block;margin:4px}</style>
<button id="edit" onclick="window.addEventListener('beforeunload', (e) => { e.preventDefault(); e.returnValue = 'x'; })">edit</button>
<a id="next" href="/next">next</a><a id="mail" href="mailto:someone@example.com?subject=Hi">mail</a><a id="zoom" href="zoommtg://zoom.us/join?confno=1">zoom</a>
<button id="blank" onclick="const w = window.open('about:blank'); if (w) w.location = '/next'; else window.noWindow = 1;">open then go</button>
<button id="report" onclick="const w = window.open('', '_blank'); if (w) { w.document.write('<title>Report</title>invoice'); w.document.close(); } else window.noWindow = 1;">write into window</button>
<button id="blob" onclick="window.open(window.URL.createObjectURL(new Blob(['<title>Blob page</title>hello'], { type: 'text/html' })))">blob</button>
<button id="talk" onclick="const w = window.open('/child', 'child', 'width=400,height=300'); window.onmessage = (e) => { window.heard = e.data; };">popup that answers</button>
<a id="save" download="note.txt" href="data:text/plain,hello">save</a><a id="blobsave" download="blob.txt">save blob</a>
<button id="ask" onclick="window.answer = confirm('Delete?')">confirm</button><button id="type" onclick="window.typed = prompt('Name?', 'Jo')">prompt</button>
<input id="file" type="file"><video id="v" width="80" height="60"></video><div id="full">full</div><form id="form" method="post" action="/post"><input name="a" value="1"><button id="send">send</button></form><form method="post" action="/post" target="_blank"><input name="b" value="2 & 3"><button id="sendnew">send to a new tab</button></form><a id="zip" href="/f.zip" target="_blank">zip</a><a id="prog" href="/p.exe" target="_blank">program</a><a id="from" href="/from" target="_blank">from</a>
<script>document.getElementById('blobsave').href = URL.createObjectURL(new Blob(['blob text']));</script>`;
let posts = 0;
const server = http.createServer((req, res) => {
  if (req.url === '/secret') {
    if (req.headers.authorization !== 'Basic ' + Buffer.from('user:pass').toString('base64')) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Router"' }); return res.end('no entry'); }
    return res.end('<title>Inside</title>welcome');
  }
  const file = /^\/(f\.zip|p\.exe)$/.test(req.url);
  if (!file) res.writeHead(200, { 'Content-Type': 'text/html' });
  if (req.url === '/child') return res.end('<title>Child</title><script>if (window.opener) opener.postMessage("hello from child", "*");</script>');
  if (file) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' }); return res.end('file'); }
  if (req.url === '/from') return res.end('<title>From ' + (req.headers.referer || 'nowhere') + '</title>');
  if (req.url === '/post') { posts++; let body = ''; req.on('data', (d) => { body += d; }); return req.on('end', () => res.end('<title>Posted</title>' + body)); }
  res.end(req.url.startsWith('/page') ? PAGE : '<title>' + req.url + '</title>' + req.url);
});

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-everyday-')), downloads = path.join(ud, 'dl');
  fs.mkdirSync(downloads);
  fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0}'); // nobody moves the mouse here, and Sultan would lock itself
  const app = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--no-sandbox', '--disable-gpu', '--use-fake-device-for-media-stream', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_DOWNLOAD_DIR: downloads, SULTAN_TEST_EXTERNAL: '1', SULTAN_FILTER_LISTS: SITE + '/list.txt', SULTAN_SITE_LISTS: '{}' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; for (const s of [app.stdout, app.stderr]) s.on('data', (d) => { log += d; });
  const finish = async (code) => { const gone = new Promise((r) => app.once('exit', r)); app.kill(); await Promise.race([gone, sleep(5000)]); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ } process.exit(code); };
  setTimeout(() => { console.log('FAIL  timed out'); finish(1); }, 240000);
  let browser = null;
  for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + DEBUG, defaultViewport: null }); } catch { /* not up yet */ } }
  const find = async (part, tries = 60) => { for (let i = 0; i < tries; i++) { const p = (await browser.pages()).find((x) => x.url().includes(part)); if (p) return p; await sleep(250); } };
  const lock = await find('lock.html'); await sleep(800);
  await lock.evaluate(() => { for (const id of ['pw', 'pw2']) document.getElementById(id).value = 'everyday-test'; });
  try { await lock.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
  const main = await find('index.html'); await sleep(2500);
  const errors = []; main.on('pageerror', (e) => errors.push(e.message));
  let n = 0;
  const fresh = async () => {
    // a new tab each time, so nothing a page left behind gets in the way
    await main.evaluate((u) => { const old = tabs.map((t) => t.id); newTab(u); for (const id of old) closeTab(id); }, SITE + '/page' + (++n));
    await sleep(1800);
    const t = (await browser.targets()).find((x) => x.type() === 'webview' && x.url() === SITE + '/page' + n);
    return t && t.page();
  };
  const state = async (ms = 1500) => { await sleep(ms); return main.evaluate(() => tabs.map((t) => { try { return { url: t.view.getURL(), title: t.view.getTitle() }; } catch { return { url: '', title: '' }; } })); };
  const step = async (name, fn) => { try { const v = await Promise.race([fn(), sleep(25000).then(() => 'no answer in time')]); ok(v === true, name + (v === true ? '' : ' -> ' + JSON.stringify(v))); } catch (e) { ok(false, name + ' -> ' + require('./error-detail').errorDetail(e, 150)); } };
  const dialog = (selector) => main.evaluate((s) => { const b = [...document.querySelectorAll(s)].find((x) => x.offsetParent); if (b) b.click(); return !!b; }, selector);

  await step('a page with unsaved text asks before you leave, and lets you go', async () => {
    const p = await fresh(); await p.click('#edit'); await p.click('#next'); await sleep(1200);
    if (!(await dialog('.leave-page'))) return 'no question; ' + (await state()).map((t) => t.url);
    return (await state()).some((t) => t.url.endsWith('/next')) || 'still there';
  });
  await step('and staying works too', async () => {
    const p = await fresh(); await p.click('#edit'); await p.click('#next'); await sleep(1200);
    if (!(await dialog('.stay-page'))) return 'no question';
    return (await state()).some((t) => t.url.includes('/page')) || 'left';
  });
  await step('email links open the email program', async () => { const p = await fresh(); await p.click('#mail'); await sleep(1500); await dialog('.open-app'); await sleep(500); return log.includes('EXTERNAL mailto:someone@example.com') || 'nothing opened'; });
  await step('app links (Zoom) ask, then open the app', async () => { const p = await fresh(); await p.click('#zoom'); await sleep(1500); if (log.includes('EXTERNAL zoommtg')) return 'opened without asking'; if (!(await dialog('.open-app'))) return 'no question'; await sleep(500); return log.includes('EXTERNAL zoommtg://zoom.us/join') || 'nothing opened'; });
  await step('a window opened empty and then filled works', async () => { const p = await fresh(); await p.click('#blank'); const t = await state(2500); return t.some((x) => x.url.endsWith('/next')) || (await browser.targets()).some((x) => x.url().endsWith('/next')) || t; });
  await step('a page can write an invoice into a new window', async () => { const p = await fresh(); await p.click('#report'); await sleep(2000); for (const t of await browser.targets()) if (/page|webview/.test(t.type()) && await t.page().then((q) => q.title(), () => '') === 'Report') return true; return 'no window'; });
  await step('blob pages open', async () => { const p = await fresh(); await p.click('#blob'); const t = await state(2500); return t.some((x) => x.title === 'Blob page') || (await browser.targets()).some((x) => x.url().startsWith('blob:')) || t; });
  await step('a small window can answer the page that opened it', async () => { const p = await fresh(); await p.click('#talk'); await sleep(2500); return await p.evaluate(() => window.heard === 'hello from child') || 'no answer'; });
  await step('downloads from links and from memory', async () => { const p = await fresh(); await p.click('#save'); await sleep(1500); await p.click('#blobsave'); await sleep(2000); const f = fs.readdirSync(downloads); return (f.includes('note.txt') && f.includes('blob.txt')) || f; });
  await step('a form that answers in a new tab arrives with what you filled in', async () => { const p = await fresh(); await p.click('#sendnew'); await sleep(2000); const t = await main.evaluate(async () => { const x = tabs.at(-1); return [x.title, await x.view.executeJavaScript('document.body.innerText'), x.view.canGoBack(), tabs.length]; }); return (t[0] === 'Posted' && t[1] === 'b=2+%26+3' && !t[2]) || t; });
  await step('reloading the answer to a form asks, then sends it again', async () => {
    const p = await fresh(); await p.click('#send'); await sleep(1500); await main.evaluate(() => { HOTKEYS.reload(); }); await sleep(900); const before = posts;
    const asked = await main.evaluate(() => { const b = document.querySelector('.send-again'); if (b) b.click(); return !!b; }); await sleep(1500);
    const t = await main.evaluate(async () => [current().title, await current().view.executeJavaScript('document.body.innerText')]); return (asked && posts === before + 1 && t[0] === 'Posted' && t[1] === 'a=1') || [asked, before, posts, t];
  });
  await step('a download link in a new tab leaves no empty tab behind', async () => { const p = await fresh(); await p.click('#zip'); await sleep(2000); const t = await main.evaluate(() => tabs.length); return (t === 1 && fs.readdirSync(downloads).includes('f.zip')) || t; });
  await step('... a program neither, and it still asks', async () => {
    const p = await fresh(); await p.click('#prog'); await sleep(1500); const text = await main.evaluate(() => { const b = document.querySelector('.keep-program'), t = document.getElementById('modal').innerText; if (b) b.click(); return b ? t : ''; }); await sleep(1500);
    const t = await main.evaluate(() => tabs.length); return (text.includes('p.exe') && text.includes('localhost') && t === 1 && fs.readdirSync(downloads).includes('p.exe')) || [text, t];
  });
  await step('a new tab tells the site which page the link was on', async () => { const p = await fresh(); await p.click('#from'); await sleep(1500); const t = await main.evaluate(() => tabs.at(-1).title); return t === 'From ' + SITE + '/page' + n || t; });
  // the page stands still while it waits, so its answers are read afterwards
  const talk = async (sel, act) => { const p = await fresh(); p.click(sel).catch(() => {}); await sleep(900); const text = await main.evaluate(() => document.querySelector('.talk-text')?.textContent || ''); await main.evaluate(act); await sleep(700); return [p, text]; };
  await step('confirm boxes', async () => { const [p, text] = await talk('#ask', () => document.getElementById('talk-ok').click()); return (text === 'Delete?' && await p.evaluate(() => window.answer === true)) || 'no answer: ' + text; });
  await step('... and no means no', async () => { const [p] = await talk('#ask', () => closeModal()); return p.evaluate(() => window.answer === false); });
  await step('prompt boxes', async () => { const [p, text] = await talk('#type', () => { const f = document.getElementById('talk-field'); f.value += 'e'; document.getElementById('talk-ok').click(); }); const got = await p.evaluate(() => window.typed); return (text === 'Name?' && got === 'Joe') || [text, got]; });
  await step('a page that never stops talking can be silenced, and other tabs stay free', async () => {
    const p = await fresh(); p.evaluate(() => { setTimeout(() => { for (let i = 0; i < 50; i++) alert('again ' + i); window.over = 1; }, 0); }).catch(() => {}); await sleep(900);
    await main.evaluate(() => document.getElementById('talk-ok').click()); await sleep(500);
    await main.evaluate(() => { document.getElementById('talk-quiet').checked = true; document.getElementById('talk-ok').click(); }); await sleep(900);
    return p.evaluate(() => window.over === 1);
  });
  await step('a tab in the background waits with its message', async () => {
    const p = await fresh(); await p.evaluate(() => { setTimeout(() => { alert('later'); window.over = 1; }, 600); }); const id = await main.evaluate(() => { const i = activeId; newTab(); return i; }); await sleep(1600);
    const early = await main.evaluate(() => !!document.querySelector('.talk-text')); await main.evaluate((i) => activate(i), id); await sleep(900);
    const then = await main.evaluate(() => { const t = document.querySelector('.talk-text')?.textContent; document.getElementById('talk-ok')?.click(); return t; }); return (!early && then === 'later') || [early, then];
  });
  await step('a login box for routers and company sites', async () => {
    await fresh(); await main.evaluate((u) => { tabs[0].view.loadURL(u).catch(() => {}); }, SITE + '/secret'); await sleep(1500);
    const filled = await main.evaluate(() => { const u = document.getElementById('auth-user'), p = document.getElementById('auth-pass'); if (!u) return false; u.value = 'user'; p.value = 'pass'; document.getElementById('auth-ok').click(); return true; });
    if (!filled) return 'no login box'; return (await state()).some((t) => t.title === 'Inside') || (await state());
  });
  await step('sharing your screen', async () => {
    const p = await fresh();
    await p.mouse.click(300, 300);
    const shared = p.evaluate(() => navigator.mediaDevices.getDisplayMedia({ video: true }).then((s) => s.getVideoTracks().length, (e) => 'ERR ' + e.name + ' ' + e.message));
    let seen = false; for (let i = 0; i < 24 && !seen; i++) { await sleep(500); seen = await main.evaluate(() => !!document.querySelector('.share-source')?.offsetParent); }
    await sleep(700); await dialog('.share-source'); // a yes counts after a moment (ui-page-tools.js)
    const r = await Promise.race([shared, sleep(4000).then(() => 'no answer')]); return (seen && r === 1) || { seen, r };
  });
  await step('and saying no to it', async () => {
    const p = await fresh(); await p.mouse.click(300, 300);
    const shared = p.evaluate(() => navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'shared', (e) => e.name)); await sleep(6000);
    await main.evaluate(() => closeModal()); return (await Promise.race([shared, sleep(3000).then(() => 'no answer')])) !== 'no answer' || 'left hanging';
  });
  await step('forms that send data', async () => { const p = await fresh(); await p.click('#send'); return (await state()).some((t) => t.title === 'Posted') || (await state()); });
  await step('back and forward', async () => { const p = await fresh(); await p.click('#next'); await sleep(1200); await main.evaluate(() => tabs[0].view.goBack()); return (await state()).some((t) => t.url.includes('/page')) || (await state()); });
  await step('choosing a file', async () => { const p = await fresh(); const f = path.join(ud, 'up.txt'); fs.writeFileSync(f, 'x'); await (await p.$('#file')).uploadFile(f); return await p.evaluate(() => document.getElementById('file').files[0].name === 'up.txt'); });
  await step('full screen', async () => { const p = await fresh(); await p.mouse.click(300, 300); const r = await p.evaluate(() => document.getElementById('full').requestFullscreen().then(() => !!document.fullscreenElement, (e) => e.message)); await p.evaluate(() => document.exitFullscreen()).catch(() => {}); return r; });
  await step('closing a tab with unsaved text', async () => { const p = await fresh(); await p.click('#edit'); await main.evaluate(() => { newTab(); closeTab(tabs[0].id); }); const t = await state(); return !t.some((x) => x.url.includes('/page')) || t; });
  const outside = (url) => new Promise((r) => { const second = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--no-sandbox', '--user-data-dir=' + ud, '--', url], { stdio: 'ignore' }); second.once('exit', r); setTimeout(r, 8000); });
  await step('a link from another program opens in a tab', async () => { await fresh(); await outside(SITE + '/from-email'); return (await state()).some((t) => t.url.endsWith('/from-email')) || (await state()); });
  await step('dragging across a panel marks no text, but a recovery key or code can be marked', async () => {
    await main.evaluate(() => document.querySelector('[data-panel=history]').click()); await sleep(600);
    const b = await main.evaluate(() => { const r = document.getElementById('drawer').getBoundingClientRect(); return [r.x, r.y]; });
    await main.mouse.move(b[0] + 30, b[1] + 30); await main.mouse.down(); await main.mouse.move(b[0] + 200, b[1] + 260, { steps: 5 }); await main.mouse.up();
    const got = await main.evaluate(() => { const marked = getSelection().toString(), code = document.body.appendChild(document.createElement('code')); const can = getComputedStyle(code).userSelect; code.remove(); closePanel(); return [marked, can]; });
    return got[0] === '' && got[1] === 'text' || got;
  });
  await step('Sultan locks even with unsaved text', async () => { const p = await fresh(); await p.click('#edit'); await main.evaluate(() => window.sultan.lock()).catch(() => {}); return !!(await find('lock.html', 24)); });
  await step('and while locked it waits until you unlock', async () => {
    await outside(SITE + '/while-locked'); const l = await find('lock.html'); await sleep(800);
    await l.evaluate(() => { document.getElementById('pw').value = 'everyday-test'; }); try { await l.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
    const m = await find('index.html'); await sleep(4000);
    return await m.evaluate(() => tabs.some((t) => { try { return t.view.getURL().endsWith('/while-locked'); } catch { return false; } })) || 'not opened';
  });
  ok(!errors.length, 'no script errors in Sultan ' + errors.slice(0, 3).join(' / '));
  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
