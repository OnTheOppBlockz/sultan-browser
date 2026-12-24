// Starts the real app and checks which pop-ups and redirects get through.
// Run:  xvfb-run -a node test/popups.js        (Linux)   or   node test/popups.js   (Windows)
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8794, DEBUG = 9344, SITE = 'http://localhost:' + PORT, OTHER = 'http://127.0.0.1:' + PORT; // two different sites
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };
const PAGE = `<!doctype html><title>Page</title><style>body>*{display:block;margin:8px}</style>
  <button id="two" onclick="window.open('/a');window.open('/b')">two</button>
  <button id="both" onpointerdown="window.open('/a')" onclick="window.open('/b')">both</button>
  <button id="trick" onclick="window.open('/out')">trick</button>
  <button id="login" onclick="location.href='/out'">login</button>
  <a id="short" href="/out">short link</a><a id="newtab" href="/a" target="_blank">new tab</a><a id="newshort" href="/out" target="_blank">new tab short link</a>
  <div class="newsletter-box-test">Subscribe!</div><iframe id="frame" src="/inner" width="200" height="60"></iframe>`;
const server = http.createServer((req, res) => {
  if (req.url === '/out') { res.writeHead(302, { Location: OTHER + '/landing' }); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url === '/list.txt' ? 'text/plain' : 'text/html' });
  res.end(req.url === '/list.txt' ? '! test\n##.newsletter-box-test\n' : req.url.startsWith('/page') ? PAGE : req.url === '/inner' ? '<button id="in" onclick="window.open(\'/a\')">inner</button>' : '<!doctype html><title>' + req.url + '</title>' + req.url);
});

(async () => {
  await new Promise((r) => server.listen(PORT, '0.0.0.0', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-popups-'));
  const app = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: SITE + '/list.txt' }, stdio: 'ignore' });
  const finish = async (code) => { const gone = new Promise((r) => app.once('exit', r)); app.kill(); await Promise.race([gone, sleep(5000)]); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ } process.exit(code); };
  setTimeout(() => { console.log('FAIL  timed out'); finish(1); }, 150000);
  let browser = null;
  for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + DEBUG, defaultViewport: null }); } catch { /* not up yet */ } }
  const find = async (part) => { for (let i = 0; i < 80; i++) { const p = (await browser.pages()).find((x) => x.url().includes(part)); if (p) return p; await sleep(250); } };
  const lock = await find('lock.html'); await sleep(800);
  await lock.evaluate(() => { for (const id of ['pw', 'pw2']) document.getElementById(id).value = 'popup-test-1'; });
  try { await lock.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
  const main = await find('index.html'); await sleep(3000);

  // A fresh page in the only tab; the pause lets the last click run out
  const fresh = async () => {
    await main.evaluate((u) => { while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); activate(tabs[0].id); tabs[0].view.loadURL(u).catch(() => {}); }, SITE + '/page?' + Math.random());
    await sleep(5500);
    return (await browser.targets()).filter((t) => t.type() === 'webview' && t.url().startsWith(SITE + '/page')).pop().page();
  };
  const urls = async () => { await sleep(1800); return main.evaluate(() => tabs.map((t) => { try { return t.view.getURL().replace(/^http:\/\//, ''); } catch { return ''; } })); };
  const count = (list, part) => list.filter((u) => u.includes(part)).length;

  let p = await fresh();
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.newsletter-box-test')).display === 'none'), 'a listed newsletter box is hidden');
  await p.evaluate(() => { window.open('/a'); });
  let t = await urls(); ok(t.length === 1, 'a page can\'t open a window by itself (' + t + ')');
  await p.evaluate(() => { window.open('https://accounts.google.com/x'); }); await sleep(1000);
  ok(!(await browser.targets()).some((x) => x.type() === 'page' && x.url().includes('accounts.google.com')), 'not even a sign-in window');
  await p.click('#two'); t = await urls(); ok(t.length === 2 && count(t, '/a') === 1, 'one click opens one window, not two (' + t + ')');
  p = await fresh(); await p.click('#both'); t = await urls(); ok(t.length === 2, 'pressing and releasing the button counts as one click (' + t + ')');
  p = await fresh(); await p.click('#trick'); t = await urls(); ok(t.length === 1 && !count(t, 'landing'), 'a pop-up that passes you on to another site is stopped and its tab closed (' + t + ')');
  p = await fresh(); await p.evaluate(() => { location.href = '/out'; }); t = await urls(); ok(t.length === 1 && count(t, 'localhost:' + PORT + '/page') === 1, 'a page can\'t pass you on to another site by itself (' + t + ')');
  // What must keep working
  p = await fresh(); await p.click('#login'); t = await urls(); ok(count(t, '127.0.0.1:' + PORT + '/landing') === 1, 'a button that leads to another site through the server works (logins, payments)');
  p = await fresh(); await p.click('#short'); t = await urls(); ok(count(t, 'landing') === 1, 'short links work');
  p = await fresh(); await p.click('#newtab'); t = await urls(); ok(t.length === 2 && count(t, '/a') === 1, 'links to a new tab work');
  p = await fresh(); await p.click('#newshort'); t = await urls(); ok(t.length === 2 && count(t, 'landing') === 1, 'short links to a new tab work');
  p = await fresh(); await p.focus('#two'); await p.keyboard.press('Enter'); t = await urls(); ok(t.length === 2, 'the keyboard counts as a click');
  p = await fresh(); const box = await (await p.$('#frame')).boundingBox(); await p.mouse.click(box.x + 30, box.y + 20); t = await urls(); ok(t.length === 2, 'a click inside a frame counts too (' + t + ')');
  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
