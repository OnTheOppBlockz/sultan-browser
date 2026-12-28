// About a hundred well-known sites, opened once each in Sultan and in Chrome at the same moment and compared: does the page
// work, is something missing that Chrome shows, do ads get through? A report to look at, not a pass or fail.
// Run: node test/real-sites.js [folder]   SHARD=1/4 takes every fourth site, ONLY=heise.de just those with this in the address
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('puppeteer-core');
const { sleep, start } = require('./app');
const out = path.resolve(process.argv[2] || 'real-sites-report'); fs.mkdirSync(out, { recursive: true });
const win = process.platform === 'win32', [part, parts] = (process.env.SHARD || '1/1').split('/').map(Number);
const CHROME = process.env.CHROME || (win ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/opt/pw-browsers/chromium');
const sites = fs.readFileSync(path.join(__dirname, 'real-sites.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split(' | '))
  .filter(([url]) => !process.env.ONLY || process.env.ONLY.split(',').some((x) => url.includes(x))).filter((_x, i) => i % parts === part - 1);
const VIEW = { width: 1200, height: 800 };

// Runs in the page, the same in both browsers
const look = () => {
  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight; // (gmx.net takes innerWidth away)
  const shown = (e) => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const all = (q) => [...document.querySelectorAll(q)].filter(shown), size = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
  const name = (e) => (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')).slice(0, 70);
  // Ads: frames of advertising networks, the usual containers with something in them, and "Advertisement" labels with a box beside them
  const NET = /doubleclick|googlesyndication|adservice|amazon-adsystem|taboola|outbrain|criteo|adnxs|rubicon|pubmatic|openx|casalemedia|smartadserver|teads|yieldlab|adition|adform|sharethrough|3lift|media\.net|ligatus|plista|revcontent|mgid/i;
  const frames = all('iframe').filter((e) => (NET.test(e.src) || /google_ads_iframe|^ad[_-]|[_-]ad[_-]/i.test(e.id + ' ' + e.name)) && size(e) > 8000);
  const boxes = all('ins.adsbygoogle, [id^="div-gpt-ad"], [id^="google_ads_iframe"], [id^="taboola-"], .OUTBRAIN, [data-ad-slot], [class*="ad-banner"], [class*="advertisement"]').filter((e) => size(e) > 15000 && (e.querySelector('iframe, img, video, a') || e.innerText.trim().length > 40));
  const ads = [...new Set([...frames, ...boxes])].filter((e, _i, list) => !list.some((x) => x !== e && x.contains(e)));
  // Empty holes: boxes that keep their height with nothing in them, over most of the width
  const holes = all('body div, body section, body aside').filter((e) => { const r = e.getBoundingClientRect(); return r.height > 180 && r.height < 1200 && r.width > 250 && !e.children.length && !e.textContent.trim() && getComputedStyle(e).backgroundImage === 'none' && !e.shadowRoot; });
  let cover = null;
  for (let e = document.elementFromPoint(W / 2, H / 2); e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (getComputedStyle(e).position === 'fixed' && size(e) > W * H * 0.12) cover = e;
  const before = scrollY; scrollTo(0, before + 400); const moved = scrollY !== before; scrollTo(0, before);
  const nav = performance.getEntriesByType('navigation')[0] || {};
  return JSON.stringify({ title: document.title.slice(0, 90), state: document.visibilityState, focus: document.hasFocus(), url: location.href.slice(0, 160), text: text.length, links: all('a[href]').length, buttons: all('button, [role=button]').length,
    images: all('img').filter((e) => e.complete && e.naturalWidth > 1 && size(e) > 2500).length, videos: all('video').length, inputs: all('input:not([type=hidden]), textarea').length,
    height: Math.round(document.documentElement.scrollHeight), moved, menu: all('header, nav, [role=navigation], [role=banner]').length, main: all('main, article, [role=main]').length,
    ads: ads.slice(0, 8).map((e) => name(e) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height) + (e.src ? ' ' + e.src.slice(0, 60) : '')), adCount: ads.length,
    holes: holes.slice(0, 5).map((e) => name(e) + ' ' + Math.round(e.getBoundingClientRect().height)), holeCount: holes.length,
    cover: cover ? name(cover) + ': ' + (cover.innerText || '').replace(/\s+/g, ' ').slice(0, 110) : '', ready: Math.round(nav.domContentLoadedEventEnd || 0), loaded: Math.round(nav.loadEventEnd || 0),
    robot: /captcha|are you (a )?(human|robot)|verify (that )?you|access denied|just a moment|unusual traffic|request blocked|pardon our interruption|enable javascript and cookies|zugriff verweigert|bist du ein mensch/i.test(document.title + ' ' + (text.length < 2500 ? text : '')),
    blocks: all('main *, body > *, #content > *, #app > *, #root > *').filter((e) => size(e) > 25000 && size(e) < W * H * 4 && (e.id || typeof e.className === 'string' && e.className)).slice(0, 160).map((e) => [name(e), (e.innerText || '').replace(/\s+/g, ' ').slice(0, 45)]) });
};
const LOOK = '(' + look + ')()';
const within = (ms, p, other = null) => Promise.race([Promise.resolve(p).catch(() => other), sleep(ms).then(() => other)]);
const read = async (run) => { const x = await within(12000, run(LOOK)); try { return JSON.parse(x); } catch { return null; } };

async function visit(b, url) {
  await b.open(url);
  await within(20000, b.loaded()); await sleep(3500);
  const top = await read(b.run);
  await within(9000, b.shot(top));
  for (let i = 0; i < 4; i++) { await within(4000, b.run('scrollBy(0, innerHeight * .9)')); await sleep(700); } // pictures and ads that only load when you get there
  const end = await read(b.run);
  return top && { ...top, adCount: Math.max(top.adCount, end?.adCount || 0), ads: (end?.adCount || 0) > top.adCount ? end.ads : top.ads, holeCount: Math.max(top.holeCount, end?.holeCount || 0), holes: [...new Set([...top.holes, ...(end?.holes || [])])].slice(0, 6),
    images: Math.max(top.images, end?.images || 0), text: Math.max(top.text, end?.text || 0), links: Math.max(top.links, end?.links || 0) };
}
function compare(s, c) {
  const notes = [];
  if (!s) return ['Sultan gave no answer'];
  if (!c) return ['Chrome gave no answer'];
  if (s.robot || c.robot) return [s.robot && !c.robot ? 'ROBOT CHECK only in Sultan' : c.robot && !s.robot ? 'robot check only in Chrome' : 'robot check in both'];
  if (/error\.html|chrome-error/.test(s.url)) notes.push('ERROR PAGE in Sultan');
  if (c.text > 300 && s.text < c.text * 0.55) notes.push('LESS TEXT ' + s.text + ' of ' + c.text);
  if (c.links > 15 && s.links < c.links * 0.55) notes.push('FEWER LINKS ' + s.links + ' of ' + c.links);
  if (c.images > 5 && s.images < c.images * 0.5) notes.push('FEWER PICTURES ' + s.images + ' of ' + c.images);
  if (c.menu && !s.menu) notes.push('NO MENU');
  if (c.videos && !s.videos) notes.push('NO VIDEO');
  if (c.inputs && !s.inputs) notes.push('NO INPUT FIELD');
  if (c.moved && !s.moved && s.height > VIEW.height * 1.3) notes.push('CANNOT SCROLL');
  if (!s.moved && !c.moved && s.height > VIEW.height * 1.3 && !s.cover) notes.push('CANNOT SCROLL (nothing in front)');
  if (s.adCount) notes.push('ADS ' + s.adCount + ' (Chrome ' + c.adCount + ')');
  if (s.holeCount > c.holeCount) notes.push('HOLES ' + s.holeCount);
  if (s.cover) notes.push('COVER ' + s.cover.slice(0, 80));
  if (s.loaded && c.loaded && s.loaded > c.loaded * 1.6 && s.loaded - c.loaded > 1500) notes.push('SLOWER ' + s.loaded + ' ms, Chrome ' + c.loaded);
  return notes;
}
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-real-')), cd = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-real-'));
  const s = await start(ud, { env: { SULTAN_FILTER_LISTS: '', SULTAN_SITE_LISTS: '' } }), m = await s.unlock('real-sites-test', true);
  // Chrome beside it takes the focus, and we want pictures: without Sultan's cover and its protection against screenshots
  await m.evaluate(async () => { document.getElementById('nagbar').hidden = true; await saveSetting({ blurOnFocusLoss: false, captureProtection: false }); });
  for (let i = 0; i < (Number(process.env.WAIT) || 60) && !fs.existsSync(path.join(ud, 'adblock-lists.json')); i++) await sleep(2000);
  console.log('INFO lists ' + (fs.existsSync(path.join(ud, 'adblock-lists.json')) ? 'ready' : 'NOT READY: ' + s.log.split('\n').filter((l) => /list/i.test(l)).slice(-2).join(' | ')));
  const chrome = await puppeteer.launch({ executablePath: CHROME, headless: false, userDataDir: cd, defaultViewport: null, args: ['--no-first-run', '--no-default-browser-check', '--window-position=2600,0', '--window-size=1100,800', // beside the screen, so Sultan is never covered and never rests
    '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(win ? [] : ['--no-sandbox'])] });
  const painter = (await chrome.pages())[0]; // an empty page: sites may forbid pictures of others
  let page = await chrome.newPage(), n = 0;
  await m.bringToFront().catch(() => {});
  const size = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height) }; }); // both pages get the same room
  console.log('INFO page size ' + size.width + 'x' + size.height);
  const file = (who) => path.join(out, String(n).padStart(3, '0') + '-' + new URL(sites[n - 1][0]).hostname + '-' + who + '.jpg');
  // DETAIL=1: what was refused or never answered in Sultan's page, to find out why a site misbehaves
  let net = null;
  const watch = async (url) => {
    const seen = net = { open: new Map(), failed: [], began: Date.now(), says: [] }, host = new URL(url).hostname.replace(/^www\./, '');
    for (let i = 0; i < 100; i++) {
      const t = s.browser.targets().find((x) => x.type() === 'webview' && x.url().includes(host));
      if (!t) { await sleep(50); continue; }
      const c = await t.createCDPSession(), at = () => Date.now() - seen.began;
      c.on('Network.requestWillBeSent', (e) => seen.open.set(e.requestId, at() + ' ' + e.type + ' ' + e.request.url.slice(0, 150)));
      c.on('Network.loadingFinished', (e) => seen.open.delete(e.requestId));
      c.on('Network.loadingFailed', (e) => { seen.failed.push((seen.open.get(e.requestId) || '?') + ' => ' + (e.blockedReason || e.errorText)); seen.open.delete(e.requestId); });
      c.on('Runtime.exceptionThrown', (e) => seen.says.push(at() + ' ' + (e.exceptionDetails.exception?.description || e.exceptionDetails.text).slice(0, 220)));
      c.on('Page.lifecycleEvent', (e) => { if (/^(DOMContentLoaded|load|networkIdle)$/.test(e.name)) seen.says.push(at() + ' ' + e.name); });
      await Promise.all([c.send('Network.enable'), c.send('Runtime.enable'), c.send('Page.enable')]); await c.send('Page.setLifecycleEventsEnabled', { enabled: true });
      return;
    }
    seen.says.push('page not found');
  };
  const sultan = {
    open: (url) => m.evaluate((u) => { closeModal(); newTab(u); while (tabs.length > 1) closeTab(tabs[0].id, []); }, url),
    loaded: async () => { await sleep(1200); while (await m.evaluate(() => { try { return current().view.isLoading(); } catch { return true; } })) await sleep(300); },
    run: (code) => m.evaluate((c) => current().view.executeJavaScript(c, true), code),
    shot: () => m.screenshot({ path: file('sultan'), type: 'jpeg', quality: 55 }),
  };
  const other = {
    open: async (url) => { const old = page; page = await chrome.newPage(); await page.setViewport(size); await old.close().catch(() => {}); page.on('dialog', (d) => d.dismiss().catch(() => {})); page.goto(url, { timeout: 25000 }).catch(() => {}); },
    loaded: async () => { await sleep(1200); while ((await page.evaluate(() => document.readyState).catch(() => 'x')) !== 'complete') await sleep(300); },
    run: (code) => page.evaluate(code),
    shot: () => page.screenshot({ path: file('chrome'), type: 'jpeg', quality: 55 }),
  };
  const rows = [];
  for (const [url, kind] of sites) {
    n++;
    if (process.env.DETAIL) setTimeout(() => watch(url).catch((e) => net.says.push(String(e))), 30);
    const [a, b] = await Promise.all([within(75000, visit(sultan, url)), within(75000, visit(other, url))]);
    const blocked = await within(3000, m.evaluate(() => { const t = current(); return Number(document.getElementById('shield-count')?.textContent || t.blocked || 0) || 0; }), 0);
    const notes = compare(a, b), known = new Set((a?.blocks || []).map((x) => x[0]));
    const missing = notes.some((x) => /LESS|FEWER|NO /.test(x)) ? (b?.blocks || []).filter((x) => !known.has(x[0])).slice(0, 10) : [];
    for (const x of [a, b]) if (x) delete x.blocks;
    rows.push({ url, kind, notes, missing, blocked, sultan: a, chrome: b });
    console.log('SITE ' + JSON.stringify({ n, url, notes, missing, s: a && { t: a.text, l: a.links, i: a.images, v: a.videos, ads: a.ads.slice(0, 3), holes: a.holes.slice(0, 3), ms: a.loaded, title: a.title, state: a.state, focus: a.focus }, c: b && { t: b.text, l: b.links, i: b.images, v: b.videos, ads: b.adCount, ms: b.loaded, cover: b.cover.slice(0, 60) } }));
    if (net) for (const [k, list] of Object.entries({ open: [...net.open.values()], failed: net.failed, says: net.says })) console.log('DETAIL ' + new URL(url).hostname + ' ' + k + ' ' + JSON.stringify(list.slice(0, 60)));
    if (process.env.PICTURES && notes.some((x) => !/robot check in both|only in Chrome/.test(x))) {
      const pic = (who) => { try { return fs.readFileSync(file(who)).toString('base64'); } catch { return ''; } };
      const small = await within(9000, painter.evaluate(async (a, b) => { // Sultan on the left, Chrome on the right
        const load = (x) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = 'data:image/jpeg;base64,' + x; });
        const c = document.createElement('canvas'), W = 460; c.width = W * 2 + 8; c.height = 350; const g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, c.width, c.height);
        for (const [k, i] of [await load(a), await load(b)].entries()) if (i) g.drawImage(i, k * (W + 8), 0, W, W * i.height / i.width);
        return c.toDataURL('image/jpeg', 0.55).split(',')[1]; }, pic('sultan'), pic('chrome')));
      if (small) console.log('PICTURE ' + new URL(url).hostname + ' ' + small);
    }
    fs.writeFileSync(path.join(out, 'report-' + part + '.json'), JSON.stringify(rows, null, 1));
  }
  console.log('INFO errors in Sultan\u2019s window: ' + JSON.stringify(s.errors.slice(0, 5)));
  await within(8000, chrome.close()); await s.kill(); process.exit(0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
