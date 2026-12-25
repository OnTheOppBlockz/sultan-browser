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
  <button id="adult" onclick="window.open('http://adult.localhost:${PORT}/x')">ad</button><a id="adultlink" href="http://www.adult.localhost:${PORT}/x">ad link</a><a id="scamlink" href="http://scam.localhost:${PORT}/x">prize</a>
  <a id="adultnew" target="_blank" href="http://adult.localhost:${PORT}/x">ad in a new tab</a><button id="company" onclick="window.open('https://login.company.test/start')">sign in</button><button id="oauth" onclick="window.open('https://id-provider.test/go?client_id=1&redirect_uri=x')">sign in with</button>
  <button id="fakelogin" onclick="window.open('https://login.scam.test/x')">sign in!</button><iframe src="http://adult.localhost:${PORT}/banner" width="50" height="20"></iframe>
  <div class="newsletter-box-test">Subscribe!</div><iframe id="frame" src="/inner" width="200" height="60"></iframe>`;
const asked = [];
const server = http.createServer((req, res) => {
  asked.push(req.headers.host + req.url);
  if (/^\/(scam|adult)-list/.test(req.url)) return res.end(req.url.startsWith('/scam') ? '# test\nscam.localhost\nscam.test\n' : 'adult.localhost\n');
  if (req.url === '/out') { res.writeHead(302, { Location: OTHER + '/landing' }); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url === '/list.txt' ? 'text/plain' : 'text/html' });
  res.end(req.url === '/list.txt' ? '! test\n##.newsletter-box-test\n' : req.url.startsWith('/page') ? PAGE : req.url === '/inner' ? '<button id="in" onclick="window.open(\'/a\')">inner</button>' : '<!doctype html><title>' + req.url + '</title>' + req.url);
});

(async () => {
  await new Promise((r) => server.listen(PORT, '0.0.0.0', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-popups-'));
  fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0}'); // nobody moves the mouse here, and Sultan would lock itself
  const app = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: SITE + '/list.txt', SULTAN_SITE_LISTS: JSON.stringify({ scam: [SITE + '/scam-list'], adult: [SITE + '/adult-list'] }) }, stdio: 'ignore' });
  const finish = async (code) => { const gone = new Promise((r) => app.once('exit', r)); app.kill(); await Promise.race([gone, sleep(5000)]); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ } process.exit(code); };
  setTimeout(() => { console.log('FAIL  timed out'); finish(1); }, 240000);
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

  // Scam sites always, adult sites whenever a page brings you there
  const notice = (t) => { const u = t.find((x) => /error\.html/.test(x)); return u ? Number(new URLSearchParams(u.split('?')[1]).get('c')) : 0; };
  const type = async (u) => { await main.evaluate((x) => { while (tabs.length > 1) closeTab(tabs[1].id); tabs[0].view.loadURL(x).catch(() => {}); }, u); return urls(); };
  const windows = async (part) => { await sleep(1500); return (await browser.targets()).some((x) => x.type() === 'page' && x.url().includes(part)); };
  p = await fresh(); ok(!asked.includes('adult.localhost:' + PORT + '/banner'), 'an adult banner in a page is never loaded');
  await p.click('#adult'); t = await urls(); ok(t.length === 1, 'an adult pop-up is stopped, even after a click');
  p = await fresh(); await p.click('#adultlink'); t = await urls(); ok(notice(t) === 2003, 'an ad link to an adult site is stopped with a notice (' + t + ')');
  p = await fresh(); await p.click('#adultnew'); t = await urls(); ok(t.length === 1, 'also when it opens a new tab');
  await main.evaluate(() => saveSetting({ adblock: false }));
  p = await fresh(); await p.click('#scamlink'); t = await urls(); ok(notice(t) === 2002, 'a scam site is stopped, even with ad blocking off (' + t + ')');
  t = await type('http://scam.localhost:' + PORT + '/typed'); ok(notice(t) === 2002, 'also when you type its address');
  ok(!asked.some((a) => /^(www\.)?(scam|adult)\.localhost.*\/(x|typed)$/.test(a)), 'none of them was ever contacted');
  const stopped = (await browser.targets()).filter((x) => x.type() === 'webview' && /error\.html/.test(x.url())).pop();
  await (await stopped.page()).evaluate(() => document.getElementById('retry').click()); t = await urls(); ok(count(t, 'scam.localhost:' + PORT + '/typed') === 1, '"Open anyway" still lets you decide');
  t = await type('http://adult.localhost:' + PORT + '/typed'); ok(count(t, 'adult.localhost:' + PORT + '/typed') === 1, 'an address you type yourself opens');
  // Sign-ins
  p = await fresh(); await p.click('#company'); ok(await windows('login.company.test'), 'a company or email sign-in window opens');
  p = await fresh(); await p.click('#oauth'); ok(await windows('id-provider.test'), 'any "sign in with" window opens');
  p = await fresh(); await p.click('#fakelogin'); ok(!(await windows('login.scam.test')), 'a scam site posing as a sign-in does not');
  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
