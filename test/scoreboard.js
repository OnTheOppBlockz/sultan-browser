// Sultan's scoreboard: start, memory and page speed beside the other browsers on this PC, and how much the ad blocker catches.
// Run: node test/scoreboard.js   (needs the internet for the lists; Linux: xvfb-run -a). PROGRAM=path\to\Sultan.exe measures an installed one.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core'), { FiltersEngine, Request } = require('@ghostery/adblocker');
const { ROOT, sleep } = require('./app'), { CORE, clean } = require('../filter-lists');
const TABS = Number(process.env.TABS) || 20, win = process.platform === 'win32', PW = 'scoreboard-test-12';
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];

// address, type, page it is on. Everyday trackers and ads, and things a page needs that must get through.
const ADS = `https://www.googletagmanager.com/gtag/js?id=G-1 script|https://www.google-analytics.com/analytics.js script|https://region1.google-analytics.com/g/collect?v=2 xhr|https://securepubads.g.doubleclick.net/tag/js/gpt.js script
https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js script|https://static.doubleclick.net/instream/ad_status.js script|https://googleads.g.doubleclick.net/pagead/id xhr|https://connect.facebook.net/en_US/fbevents.js script
https://www.facebook.com/tr/?id=1&ev=PageView image|https://bat.bing.com/bat.js script|https://analytics.tiktok.com/i18n/pixel/events.js script|https://static.ads-twitter.com/uwt.js script|https://snap.licdn.com/li.lms-analytics/insight.min.js script
https://static.hotjar.com/c/hotjar-1.js?sv=6 script|https://www.clarity.ms/tag/abc script|https://cdn.taboola.com/libtrc/site/loader.js script|https://widgets.outbrain.com/outbrain.js script|https://c.amazon-adsystem.com/aax2/apstag.js script
https://ib.adnxs.com/ut/v3/prebid xhr|https://fastlane.rubiconproject.com/a/api/fastlane.json xhr|https://static.criteo.net/js/ld/publishertag.js script|https://cdn.segment.com/analytics.js/v1/x/analytics.min.js script|https://api.mixpanel.com/track xhr
https://sb.scorecardresearch.com/beacon.js script|https://secure.quantserve.com/quant.js script|https://mc.yandex.ru/metrika/tag.js script|https://script.crazyegg.com/pages/scripts/1/1.js script|https://cdn.mouseflow.com/projects/1.js script
https://js-agent.newrelic.com/nr-1.min.js script|https://ads.pubmatic.com/AdServer/js/pwt/1/1/pwt.js script|https://a.exoclick.com/tag.js script|https://ct.pinterest.com/v3/?tid=1 image|https://sc-static.net/scevent.min.js script|https://www.youtube.com/api/stats/ads?ver=2 xhr`;
const NEEDED = `https://code.jquery.com/jquery-3.7.1.min.js script|https://cdn.jsdelivr.net/npm/vue@3/dist/vue.global.js script|https://fonts.googleapis.com/css2?family=Inter stylesheet|https://js.stripe.com/v3/ script|https://www.paypal.com/sdk/js?client-id=1 script
https://accounts.google.com/gsi/client script|https://www.google.com/recaptcha/api.js script|https://challenges.cloudflare.com/turnstile/v0/api.js script|https://i.ytimg.com/vi/abc/hqdefault.jpg image|https://upload.wikimedia.org/a.png image
https://maps.googleapis.com/maps/api/js?key=1 script|https://player.vimeo.com/api/player.js script|https://cdnjs.cloudflare.com/ajax/libs/lodash.js/4.17.21/lodash.min.js script|https://avatars.githubusercontent.com/u/1 image`;
const EVERYDAY = ['www.google.com/', 'www.youtube.com/watch?v=abc', 'github.com/a/b', 'en.wikipedia.org/wiki/Cat', 'www.amazon.de/dp/B0', 'www.bbc.com/news', 'shop.example.in/item/one', 'api.example.com/v1/items', 'static.example.net/js/main.js', 'cdn.example.com/assets/app.js', 'www.examples.com/js/site.js', 'images.example.org/a/b.jpg'];
const everyday = () => EVERYDAY.flatMap((u) => ['script', 'image', 'xhr', 'stylesheet', 'sub_frame'].map((type) => Request.fromRawDetails({ url: 'https://' + u, type, sourceUrl: 'https://www.news-site.com/' })));
const requests = (text) => text.split(/[|\n]/).map((l) => { const [url, type] = l.trim().split(' '); return Request.fromRawDetails({ url, type, sourceUrl: 'https://www.news-site.com/' }); });
function blocking(texts) {
  const engine = FiltersEngine.parse(texts.map((t, i) => clean(t, CORE[i])).join('\n'), { loadExtendedSelectors: true });
  const pages = require('./score-pages');
  const extra = (kind) => pages.flatMap((p) => p[kind].map((r) => Request.fromRawDetails(r)));
  const ads = [...requests(ADS), ...extra('ads')], necessary = extra('needed');
  const needed = [...requests(NEEDED), ...everyday(), ...necessary];
  const caught = (r) => { const m = engine.match(r); return m.match || !!m.redirect; };
  const missed = ads.filter((r) => !caught(r)).map((r) => r.url), broken = needed.filter(caught).map((r) => r.type + ' ' + r.url);
  const all = [...ads, ...needed], a = performance.now(); for (let i = 0; i < 400; i++) for (const r of all) engine.match(r);
  const micros = (performance.now() - a) * 1000 / 400 / all.length;
  // Time the six resources per fixture separately from the mixed single-request sample.
  const visits = pages.map((p) => [...p.needed, ...p.ads].map((r) => Request.fromRawDetails(r)));
  const pageStart = performance.now();
  for (let i = 0; i < 400; i++) for (const visit of visits) for (const r of visit) engine.match(r);
  const pageMicros = (performance.now() - pageStart) * 1000 / 400 / visits.length;
  const { networkFilters, cosmeticFilters } = engine.getFilters();
  return { ads: ads.length, needed: needed.length, missed, broken, micros, pageMicros, network: networkFilters.length, cosmetic: cosmeticFilters.length, scripts: cosmeticFilters.filter((f) => f.isScriptInject()).length };
}

// Memory only this program uses (shared parts counted once), for it and everything it started
function memoryMB(pid) {
  let rows;
  if (win) rows = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,PrivatePageCount | ConvertTo-Json -Compress'], { encoding: 'utf8', maxBuffer: 1e8 })).map((p) => [p.ProcessId, p.ParentProcessId, Number(p.PrivatePageCount)]);
  else rows = execFileSync('ps', ['-eo', 'pid,ppid'], { encoding: 'utf8' }).trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/).map(Number));
  const ids = new Set([pid]); for (let grew = true; grew;) { grew = false; for (const [p, q] of rows) if (ids.has(q) && !ids.has(p)) { ids.add(p); grew = true; } }
  let sum = 0;
  for (const [p, , bytes] of rows) if (ids.has(p)) { if (win) sum += bytes; else try { sum += Number(/^Pss:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) * 1024; } catch { /* just ended */ } }
  return { MB: Math.round(sum / 1048576), processes: ids.size };
}

// Right after opening the tabs, and a minute later when each browser has cleared up what it no longer needs
async function settled(pid) { await sleep(8000); const early = memoryMB(pid).MB; await sleep(52000); return { early, ...memoryMB(pid) }; }

let port = 9100 + process.pid % 200;
async function open(exe, args, env = {}) {
  const debug = port++, began = performance.now();
  const app = spawn(exe, [...args, '--no-sandbox', '--remote-debugging-port=' + debug], { stdio: 'ignore', env: { ...process.env, ...env }, detached: !win });
  let browser; for (let i = 0; i < 1200 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + debug, defaultViewport: null }); } catch { await sleep(50); } }
  if (!browser) throw new Error('did not start: ' + exe);
  const page = async (part) => { for (let i = 0; i < 1200; i++) { const p = (await browser.pages().catch(() => [])).find((x) => x.url().includes(part)); if (p) return p; await sleep(50); } throw new Error('no window ' + part); };
  const end = async () => { browser.disconnect(); if (win) { try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ } } else { try { process.kill(-app.pid, 'SIGKILL'); } catch { /* gone */ } } await sleep(1500); };
  return { app, browser, page, end, since: () => performance.now() - began };
}
const LOADED = 'new Promise((r) => { const go = () => setTimeout(() => r(performance.getEntriesByType("navigation")[0].duration), 0); document.readyState === "complete" ? go() : addEventListener("load", go); })';

async function sultan(site) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-score-')), program = process.env.PROGRAM;
  fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0,"startupSwords":false,"startPage":"sultan"}');
  const go = async (first) => {
    const s = await open(program || require(path.join(ROOT, 'node_modules', 'electron')), [...(program ? [] : [ROOT]), '--user-data-dir=' + ud], { SULTAN_SKIP_TOUR: '1' });
    const lock = await s.page('lock.html'); await lock.waitForFunction(() => document.readyState === 'complete' && !!document.getElementById('go')); s.shown = s.since();
    await lock.evaluate(() => window.sultan.authState()); if (first) await sleep(1000);
    const a = performance.now(); await lock.evaluate((pw, ids) => { for (const id of ids) document.getElementById(id).value = pw; document.getElementById('go').click(); }, PW, first ? ['pw', 'pw2'] : ['pw']).catch(() => {});
    s.main = await s.page('index.html'); await s.main.waitForFunction(() => typeof tabs !== 'undefined' && tabs.length > 0); s.unlocked = performance.now() - a; return s;
  };
  let s = await go(true); for (let i = 0; i < 120 && !fs.existsSync(path.join(ud, 'adblock-lists.json')); i++) await sleep(1000); // the lists arrive on the first run
  const lists = fs.existsSync(path.join(ud, 'adblock-lists.json')); await s.end();
  const shown = [], unlocked = []; for (let i = 0; i < 3; i++) { s = await go(); shown.push(s.shown); unlocked.push(s.unlocked); if (i < 2) await s.end(); }
  const m = s.main, loads = [];
  for (let i = 0; i < 9; i++) { await m.evaluate((u) => { newTab(u); }, site + '/speed' + i); await m.waitForFunction((n) => current().title === 'speed' + n, {}, i); loads.push(await m.evaluate((js) => current().view.executeJavaScript(js), LOADED)); await m.evaluate(() => closeTab(current().id)); }
  for (let i = 0; i < TABS; i++) { await m.evaluate((u) => { newTab(u); }, site + '/tab' + i); await sleep(250); }
  const memory = await settled(s.app.pid); await s.end(); fs.rmSync(ud, { recursive: true, force: true });
  return { name: 'Sultan', start: median(shown), unlock: median(unlocked), load: median(loads), ...memory, lists };
}
async function other(name, exe, site) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'other-score-')), args = ['--user-data-dir=' + ud, '--no-first-run', '--no-default-browser-check', 'about:blank'];
  let s; const shown = []; for (let i = 0; i < 4; i++) { s = await open(exe, args); await (await s.page('about:blank')).evaluate(() => 1); if (i) shown.push(s.since()); if (i < 3) await s.end(); } // the first run sets up its profile
  const loads = []; for (let i = 0; i < 9; i++) { const p = await s.browser.newPage(); await p.goto(site + '/speed' + i); loads.push(await p.evaluate(LOADED)); await p.close(); }
  for (let i = 0; i < TABS; i++) { const p = await s.browser.newPage(); await p.goto(site + '/tab' + i); await sleep(250); }
  const memory = await settled(s.app.pid); await s.end(); fs.rmSync(ud, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  return { name, start: median(shown), load: median(loads), ...memory };
}

(async () => {
  const out = []; const say = (l) => { console.log(l); out.push(l); };
  const texts = await Promise.all((process.env.SCORE_LISTS ? process.env.SCORE_LISTS.split(',').map((f) => fs.promises.readFile(f, 'utf8')) : CORE.map(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); })));
  const b = blocking(texts);
  say('### Ad blocker\n'); say('| | |\n|---|---|');
  say(`| Everyday ads and trackers caught | ${b.ads - b.missed.length} of ${b.ads} |`); say(`| Needed things wrongly blocked | ${b.broken.length} of ${b.needed} |`);
  say(`| Rules | ${b.network} blocking, ${b.cosmetic} for pages (${b.scripts} of them scripts) |`); say(`| Time per request | ${b.micros.toFixed(1)} \u00b5s |`);
  say(`| Match time per six-request page (no loading) | ${b.pageMicros.toFixed(1)} µs |`);
  if (b.missed.length) say('\nMissed: ' + b.missed.join(', ')); if (b.broken.length) say('\nWrongly blocked: ' + b.broken.join(', '));

  if (process.argv.includes('--blocking-only')) {
    if (b.missed.length > b.ads * 0.1 || b.broken.length) process.exitCode = 1;
    return;
  }
  const server = http.createServer((q, r) => {
    const n = q.url.slice(1);
    if (/^(speed|tab)\d+$/.test(n)) { r.setHeader('Content-Type', 'text/html'); return r.end(`<title>${n}</title>` + Array.from({ length: 40 }, (_, i) => `<script src="/s${i}-${n}.js"></script><img src="/i${i}-${n}.svg" width="60"><p style="background:linear-gradient(#123,#456)">${'some ordinary text to lay out '.repeat(20)}</p>`).join('')); }
    r.setHeader('Content-Type', n.endsWith('.js') ? 'text/javascript' : 'image/svg+xml'); r.end(n.endsWith('.js') ? 'var x=[];for(let i=0;i<20000;i++)x.push({i});' : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle r="9" fill="red"/></svg>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const PF = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const find = (...tail) => PF.map((d) => path.join(d, ...tail)).find((f) => fs.existsSync(f));
  const others = win ? [['Chrome', find('Google', 'Chrome', 'Application', 'chrome.exe')], ['Edge', find('Microsoft', 'Edge', 'Application', 'msedge.exe')], ['Brave', find('BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')]] : [['Chromium', process.env.CHROME]];
  const rows = [await sultan(site)];
  for (const [name, exe] of others) if (exe) try { rows.push(await other(name, exe, site)); } catch (e) { say('\n' + name + ' could not be measured: ' + e.message); }
  say(`\n### Speed and memory\n\n| Browser | Start | Page load | ${TABS} tabs, just opened | ${TABS} tabs, a minute later | Processes |\n|---|---|---|---|---|---|`);
  for (const r of rows) say(`| ${r.name} | ${Math.round(r.start)} ms${r.unlock ? ' + ' + Math.round(r.unlock) + ' ms after the password' : ''} | ${Math.round(r.load)} ms | ${r.early} MB | ${r.MB} MB | ${r.processes} |`);
  if (!rows[0].lists) say('\nSultan ran without its ad-block lists.');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
  server.close();
  process.exit(b.missed.length > b.ads * 0.1 || b.broken.length ? 1 : 0); // times differ from PC to PC, so only the blocker can fail
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
