// Starts the real app with a small test extension and checks Chrome extension support from installing to locking.
// Workers need the engine's sandbox, so on Linux run it as a normal user:  xvfb-run -a node test/extensions.js
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { unzip, unpack, matches, reach, readManifest } = require('../extension-files');

const ROOT = path.join(__dirname, '..');
const PORT = 8792, DEBUG = 9342, SITE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };

// A .zip with uncompressed files; `front` stands in for the signature part of a .crx
function zip(files, front = Buffer.alloc(0)) {
  const parts = [front], central = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    const crc = require('zlib').crc32(data); head.writeUInt32LE(0x04034b50, 0); head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, n, data); central.push(entry, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
const FILES = {
  'manifest.json': JSON.stringify({ manifest_version: 3, name: '__MSG_name__', default_locale: 'en', version: '1.0', optional_permissions: ['notifications', 'bookmarks'], permissions: ['storage', 'scripting', 'cookies', 'webNavigation', 'contextMenus', 'declarativeNetRequest', 'downloads'],
    host_permissions: [SITE + '/*'], background: { service_worker: 'worker.js' }, commands: { go: { suggested_key: { default: 'Alt+Shift+Y' }, description: 'Go' }, own: { suggested_key: { default: 'Ctrl+T' }, description: 'Own' } }, action: { default_popup: 'popup.html', default_title: 'Test button' }, options_page: 'options.html',
    content_scripts: [{ matches: [SITE + '/*'], js: ['content.js'] }], declarative_net_request: { rule_resources: [{ id: 'list', enabled: true, path: 'rules.json' }] } }),
  '_locales/en/messages.json': JSON.stringify({ name: { message: 'Test extension' } }),
  'rules.json': JSON.stringify([{ id: 1, action: { type: 'block' }, condition: { urlFilter: '/blocked', resourceTypes: ['xmlhttprequest'] } },
    { id: 2, action: { type: 'redirect', redirect: { extensionPath: '/stand-in.js' } }, condition: { urlFilter: '/tracker.js', resourceTypes: ['script'] } }]),
  'stand-in.js': 'window.standIn = 1;',
  'content.js': 'document.documentElement.dataset.ext = "yes";',
  'worker.js': `
    const log = (what) => chrome.storage.local.get({ log: [] }).then(({ log }) => chrome.storage.local.set({ log: [...log, what] }));
    let chain = Promise.resolve(); const note = (what) => { chain = chain.then(() => log(what)); };
    chrome.runtime.onInstalled.addListener((d) => { note('installed:' + d.reason); chrome.contextMenus.create({ id: 'm', title: 'Test menu' }); });
    chrome.runtime.onStartup.addListener(() => note('startup'));
    chrome.tabs.onUpdated.addListener((id, info, tab) => { if (info.status === 'complete') note('updated:' + (tab.url || 'hidden')); });
    chrome.webNavigation.onCommitted.addListener((d) => note('committed:' + d.url), { url: [{ hostEquals: 'localhost' }] });
    chrome.action.setBadgeText({ text: '7' });
    chrome.commands.onCommand.addListener((name, tab) => chrome.action.setBadgeText({ text: name + (tab && /localhost/.test(tab.url) ? '+' : '') }));
    const run = async () => {
      const out = {}, t = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = 'ERR ' + e.message; } };
      await t('query', async () => (await chrome.tabs.query({ active: true, currentWindow: true })).map((x) => x.url || 'hidden').join());
      await t('callback', () => new Promise((r) => chrome.tabs.query({}, (list) => r(Array.isArray(list)))));
      await t('lastError', () => new Promise((r) => chrome.tabs.get(99999, () => r(chrome.runtime.lastError.message))));
      await t('cookie', async () => { await chrome.cookies.set({ url: '${SITE}/', name: 'a', value: '1' }); return (await chrome.cookies.get({ url: '${SITE}/', name: 'a' })).value; });
      await t('otherCookie', () => chrome.cookies.get({ url: 'https://other.test/', name: 'a' }));
      await t('window', async () => (await chrome.windows.getCurrent()).type);
      await t('frames', async () => { const [tab] = await chrome.tabs.query({ active: true }); return (await chrome.webNavigation.getAllFrames({ tabId: tab.id }))[0].frameId; });
      await t('file', () => chrome.tabs.create({ url: 'file:///etc/passwd' }));
      await t('message', async () => { const [tab] = await chrome.tabs.query({ active: true }); await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { document.title = 'by extension'; } }); return 'done'; });
      await t('contexts', async () => (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length);
      await t('sameNames', async () => !globalThis.browser || browser.tabs.query === chrome.tabs.query);
      return out;
    };
    chrome.runtime.onMessage.addListener((m, s, reply) => { run().then(reply); return true; });`,
  'popup.html': '<body style="width:240px;height:100px">popup<script src="popup.js"></script>',
  'popup.js': 'window.ask = () => chrome.runtime.sendMessage("run"); window.log = async () => (await chrome.storage.local.get("log")).log.join(" ");',
  'options.html': '<title>Options</title>options',
};

function checkPackages() {
  const same = (z) => unzip(z).get('stand-in.js').toString() === FILES['stand-in.js'];
  ok(same(zip(FILES)) && same(zip(FILES, Buffer.from('Cr24 signature'))), '.zip and .crx files are read');
  const refused = (files) => { try { unpack(zip(files), path.join(os.tmpdir(), 'sultan-never')); return false; } catch { return true; } };
  ok(refused({ 'manifest.json': '{}', '../evil.js': 'x' }) && refused({ 'manifest.json': '{}', 'a\\..\\b': 'x' }) && refused({ 'manifest.json': '{}', '/etc/x': 'x' }) && refused({ 'x.js': '' }) && !fs.existsSync(path.join(os.tmpdir(), 'sultan-never')),
    'packages that try to write outside their folder are refused');
  ok(matches('*://*.a.test/*', 'https://x.a.test/') && matches('<all_urls>', 'http://b.test/') && !matches('https://a.test/*', 'http://a.test/') && !matches('*://*.a.test/*', 'https://ba.test/') && !matches('<all_urls>', 'file:///x'), 'site permissions are matched');
  ok(reach({ content_scripts: [{ matches: ['*://*/*'] }] }) === 'all' && reach({ host_permissions: ['https://a.test/*'] }).join() === 'a.test', 'the permission question names what an extension can reach');
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(req.url.endsWith('.js') ? 'window.real = 1;' : '<!doctype html><title>Page</title><p>page');
});

(async () => {
  checkPackages();
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-ext-'));
  const file = path.join(ud, 'test-extension.zip');
  fs.writeFileSync(file, zip(FILES));
  fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ extensions: true, idleMinutes: 0, downloadFolder: path.join(ud, 'saved'), downloadAsk: false, virusCheck: false }));
  fs.mkdirSync(path.join(ud, 'saved'));
  let app, browser, log = '';
  const start = async () => {
    app = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
      env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_KEEP_POPUPS: '1', SULTAN_FILTER_LISTS: SITE + '/list.txt', SULTAN_EXTENSION_PATH: file }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [app.stdout, app.stderr]) s.on('data', (d) => { log += d; });
    browser = null;
    for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + DEBUG, defaultViewport: null }); } catch { /* not up yet */ } }
  };
  const stop = async () => { try { browser.disconnect(); } catch { /* gone */ } const gone = new Promise((r) => app.once('exit', r)); app.kill(); await Promise.race([gone, sleep(5000)]); };
  const finish = async (code) => { await stop().catch(() => {}); server.close(); await sleep(500); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ } process.exit(code); };
  setTimeout(() => { console.log('FAIL  timed out\n' + log.slice(-3000)); finish(1); }, 200000);
  const page = async (part) => { for (const p of await browser.pages().catch(() => [])) if (p.url().includes(part)) return p; };
  const until = async (fn, tries = 80) => { for (let i = 0; i < tries; i++) { try { const v = await fn(); if (v) return v; } catch { /* closing */ } await sleep(250); } };
  const unlock = async (password = 'extension-test') => {
    const l = await until(() => page('lock.html'));
    await sleep(800);
    await l.evaluate((p) => { for (const id of ['pw', 'pw2']) document.getElementById(id).value = p; }, password);
    try { await l.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
    const m = await until(() => page('index.html'), 160);
    await sleep(2500);
    return m;
  };
  const inTab = (main, code) => main.evaluate((c) => tabs[0].view.executeJavaScript(c), code);
  const visit = async (main, where) => { await main.evaluate((u) => tabs[0].view.loadURL(u).catch(() => {}), SITE + where); await sleep(1500); };
  // A file from a site, one the extension made, a program, an address nobody may read, and what it can see of its files
  const options0 = (popup) => popup.evaluate(async (site) => {
    const get = async (o) => { try { const id = await chrome.downloads.download(o); for (let i = 0; i < 40; i++) { const [f] = await chrome.downloads.search({ id }); if (f.state !== 'in_progress') return f.filename + ' ' + f.state; await new Promise((r) => setTimeout(r, 100)); } return 'never done'; } catch (e) { return 'ERR ' + e.message; } };
    const out = [await get({ url: site + '/page', filename: 'some/folder/page.txt' }), await get({ url: URL.createObjectURL(new Blob(['from the extension'])), filename: 'made here.txt' }), await get({ url: site + '/page', filename: 'tool.exe' }), await get({ url: 'file:///etc/passwd' })];
    const all = await chrome.downloads.search({}); return [...out, all.length, all.at(-1).filename];
  }, SITE);
  const names = (main) => main.evaluate(() => [...document.querySelectorAll('#ext-buttons button')].map((b) => b.title).join());

  await start();
  let main = await unlock();
  if (!main) { console.log(log.slice(-3000)); ok(false, 'Sultan opens'); return finish(1); }
  const res = await main.evaluate(() => window.sultan.extInstall());
  ok(res.ok && res.list[0].name === 'Test extension' && res.list[0].reach.join() === 'localhost', 'an extension is added, with its name and sites');
  await visit(main, '/page');
  ok(await inTab(main, 'document.documentElement.dataset.ext') === 'yes', 'its script runs on the sites it asked for');
  ok(await until(() => main.evaluate(() => document.querySelector('#ext-buttons button .badge').textContent === '7')), 'its button and badge are in the toolbar');
  const badge = () => main.evaluate(() => document.querySelector('#ext-buttons button .badge').textContent);
  const keys = require('./real-keys'); await main.bringToFront(); await main.evaluate(() => focusPage()); await sleep(300); await keys.press('Alt+Shift+y');
  ok(await until(async () => (await badge()).startsWith('go'), 20), 'its keyboard shortcut reaches it -> ' + await badge());
  const before = await main.evaluate(() => tabs.length); await keys.press('Control+t'); await sleep(900);
  ok(await main.evaluate(() => tabs.length) === before + 1 && (await badge()).startsWith('go'), 'a shortcut of Sultan stays with Sultan'); await main.evaluate((n) => { if (tabs.length > n) closeTab(tabs.at(-1).id); activate(tabs[0].id); }, before);
  const web = await inTab(main, `new Promise((done) => { const got = {}; const s = document.createElement('script'); s.src = '/tracker.js'; s.onload = s.onerror = async () => {
    got.stand = window.standIn === 1 && !window.real;
    got.blocked = await fetch('/blocked').then(() => false, () => true); got.fine = await fetch('/fine').then(() => true, () => false);
    got.api = typeof chrome !== 'undefined' && !!(chrome.tabs || chrome.cookies); done(got); }; document.head.append(s); })`);
  ok(web.blocked && web.fine, 'its blocking rules work');
  ok(web.stand, 'a tracker script is swapped for the extension\'s stand-in');
  ok(!web.api, 'websites get none of the extension functions');

  await main.evaluate(() => document.querySelector('#ext-buttons button').click());
  let popup = await until(() => page('popup.html'));
  const got = await popup.evaluate(() => window.ask());
  ok(got.query === SITE + '/page' && got.callback === true && /No tab/.test(got.lastError) && got.window === 'normal' && got.contexts === 1 && got.frames === 0, 'tabs, windows and frames answer (' + JSON.stringify(got) + ')');
  ok(got.cookie === '1' && /^ERR No host/.test(got.otherCookie), 'cookies only of the sites it asked for');
  ok(/^ERR/.test(got.file), 'an extension can\'t open local files');
  ok(got.message === 'done' && got.sameNames && await inTab(main, 'document.title') === 'by extension', 'it can run a script in the tab');
  const seen = await popup.evaluate(() => window.log());
  ok(/installed:install/.test(seen) && seen.includes('committed:' + SITE + '/page') && seen.includes('updated:' + SITE + '/page'), 'events arrive (' + seen + ')');
  const saving = await options0(popup);
  ok(saving.join('|') === 'page.txt complete|made here.txt complete|ERR USER_CANCELED|ERR Invalid URL.|2|page.txt' && fs.readFileSync(path.join(ud, 'saved', 'made here.txt'), 'utf8') === 'from the extension' && fs.readdirSync(path.join(ud, 'saved')).length === 2
    && await main.evaluate(() => [...downloadsList.values()].filter((d) => d.state === 'completed').length) === 2, 'it can save files, by the same rules as every download (' + saving.join('|') + ')');
  await main.evaluate((dir) => window.sultan.extSet(dir, 'options'), res.list[0].dir);
  const options = await until(() => page('options.html'));
  ok(options, 'its options page opens');
  const more = await options.evaluate(async () => {
    const p = chrome.permissions, want = { permissions: ['notifications'] }, note = () => chrome.notifications.getAll().then(() => 'works', () => 'refused'), out = [];
    out.push(await note(), await p.contains(want), await p.request({ permissions: ['bookmarks'] }), await p.request({ permissions: ['history'] }), await p.request({ origins: ['https://other.test/*'] }));
    out.push(await p.request(want), await note(), await p.contains(want), await p.remove(want), await note());
    return out.join();
  });
  ok(more === 'refused,false,false,false,false,true,works,true,true,refused', 'optional access waits until you allow it (' + more + ')');

  // Less than it asks for: the engine itself has to follow, so its script stays away
  const dir = res.list[0].dir, limit = (l) => main.evaluate((d, x) => window.sultan.extSet(d, x), dir, l);
  const less = (await limit({ sites: ['other.test'], off: ['cookies', 'downloads'] }))[0];
  ok(less.on && less.limits.sites.join() === 'other.test' && less.limits.off.join() === 'cookies,downloads' && less.reach.join() === 'localhost', 'you can give it less than it asks for');
  await visit(main, '/page');
  ok(await inTab(main, 'document.documentElement.dataset.ext === undefined'), 'its script no longer runs on a site you did not choose');
  await main.evaluate(() => document.querySelector('#ext-buttons button').click());
  popup = await until(() => page('popup.html'));
  const now = await popup.evaluate(() => window.ask());
  ok(now.query === 'hidden' && /^ERR.*permission/.test(now.cookie) && now.message !== 'done', 'and it sees neither the address, nor cookies, nor the page (' + JSON.stringify(now) + ')');
  await limit({ sites: ['localhost'], off: [] }); await visit(main, '/page');
  ok(await inTab(main, 'document.documentElement.dataset.ext') === 'yes', 'a chosen site works');
  await limit({ sites: null, off: [] }); await visit(main, '/page');
  ok(await inTab(main, 'document.documentElement.dataset.ext') === 'yes', 'and everything comes back');

  await inTab(main, 'localStorage.setItem("WEBSITE_TRACE", "1"); 0');
  await main.evaluate(() => window.sultan.lock()); await sleep(3000);
  ok(!(await page('popup.html')) && !(await page('options.html')), 'locking closes the extension\'s windows');
  main = await unlock();
  ok(await names(main) === 'Test button', 'the extension is back after unlocking');
  await visit(main, '/page');
  ok(await inTab(main, 'localStorage.getItem("WEBSITE_TRACE") === null'), 'website data is gone after a lock');
  await main.evaluate(() => document.querySelector('#ext-buttons button').click());
  popup = await until(() => page('popup.html'));
  const later = await until(async () => { const l = await popup.evaluate(() => window.log()); return l.includes('startup') && l; });
  ok(later && later.split('installed').length === 2, 'what the extension saved is kept, and it is not set up twice');

  await main.evaluate(() => window.sultan.setDuress('decoy-password-1')); await main.evaluate(() => window.sultan.lock()); await sleep(3000);
  main = await unlock('decoy-password-1');
  ok(!!main && await names(main) === '' && !(await main.evaluate(() => window.sultan.extList())).length, 'the decoy browser shows no extensions');
  await stop(); await sleep(1500);

  await start(); await until(() => page('lock.html'));
  const left = [], look = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) look(f); else { try { if (fs.readFileSync(f).includes('WEBSITE_TRACE')) left.push(e.name); } catch { /* in use */ } } } };
  look(path.join(ud, 'Partitions'));
  ok(!left.length, 'after a restart no website data is left on the disk ' + left);
  main = await unlock();
  ok(!(await main.evaluate((dir) => window.sultan.extSet(dir, 'remove'), res.list[0].dir)).length && !fs.existsSync(path.join(ud, 'extensions', res.list[0].dir)) && await until(async () => await names(main) === ''), 'removing deletes it');
  console.log(failures ? '\n' + failures + ' check(s) failed\n' + log.slice(-2500) : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
