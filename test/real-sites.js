// About a hundred well-known sites, opened once each in Sultan and in Chrome at the same moment and compared: does the page
// work, is something missing that Chrome shows, do ads get through? A report to look at, not a pass or fail.
// --self-test checks reporting without opening a browser. BASELINE=/path/to/compact.json selects a previous run.
// --make-baseline OUTPUT RUN_ID report-1.json ... writes numeric-only comparison data offline.
// Run: node test/real-sites.js [folder]   SHARD=1/4 takes every fourth site, ONLY=heise.de just those with this in the address
const fs = require('fs'), os = require('os'), path = require('path');
const VIEW = { width: 1200, height: 800 };
// Cover information is a heuristic, not evidence that a site is broken. Never answer a consent or robot prompt.
const consent = (x) => !!x && (x.cookiePrompt === true || /cookie|consent|gdpr|\bcmp(?:[-_]|\b)|sp_message_container|datenschutz|einwilligung|privacidade|polityka prywatno|çerez|クッキー|ملفات تعريف الارتباط|tracking/i.test(x.cover || ''));
const metrics = ['text', 'links', 'images', 'videos', 'inputs', 'height', 'menu', 'main', 'adCount', 'holeCount', 'loaded'];
function compact(x) {
  if (!x) return null;
  return Object.fromEntries([...metrics.map((k) => [k, Number.isFinite(x[k]) && x[k] >= 0 ? x[k] : null]),
    ['moved', x.moved === true], ['robot', x.robot === true], ['cookiePrompt', consent(x)], ['hasCover', x.hasCover === true || !!x.cover],
    ['error', x.error === true || /(?:^chrome-error:|\/error\.html(?:[?#]|$))/.test(x.url || '')]]);
}
function classify(s, c) {
  if (s?.robot || c?.robot) return s?.robot && c?.robot ? 'robot-both' : s?.robot ? 'robot-sultan' : 'robot-chrome';
  if (!s || !c) return !s && !c ? 'no-answer-both' : !s ? 'no-answer-sultan' : 'no-answer-chrome';
  if (s.error || c.error) return s.error && c.error ? 'error-both' : s.error ? 'error-sultan' : 'error-chrome';
  if (s.cookiePrompt || c.cookiePrompt) return s.cookiePrompt && c.cookiePrompt ? 'consent-both' : c.cookiePrompt ? 'consent-chrome' : 'consent-sultan';
  return 'comparable';
}
function findings(s, c) {
  const out = {};
  const add = (key, value, note, change = Infinity) => { out[key] = { value, note, change }; };
  const ratio = (key, floor, fraction, label) => {
    if (Number.isFinite(s[key]) && Number.isFinite(c[key]) && c[key] > floor && s[key] < c[key] * fraction)
      add(key, 1 - s[key] / c[key], label + ' ' + s[key] + ' of ' + c[key], 0.15);
  };
  ratio('text', 300, 0.55, 'LESS TEXT'); ratio('links', 15, 0.55, 'FEWER LINKS'); ratio('images', 5, 0.5, 'FEWER PICTURES');
  for (const [k, label] of [['menu', 'MENU'], ['videos', 'VIDEO'], ['inputs', 'INPUT FIELD']]) {
    if (c[k] > 0 && s[k] === 0) add(k, 1, 'NO ' + label);
  }
  if (c.moved && !s.moved && s.height > VIEW.height * 1.3) add('scroll', 1, 'CANNOT SCROLL');
  if (s.adCount > 0) add('ads', s.adCount, 'ADS ' + s.adCount + ' (Chrome ' + c.adCount + ')', 1);
  if (s.holeCount > c.holeCount && c.holeCount !== null) add('holes', s.holeCount - c.holeCount, 'EXTRA EMPTY BOXES ' + (s.holeCount - c.holeCount), 1);
  if (s.hasCover && !c.hasCover) add('cover', 1, 'COVER only in Sultan');
  if (s.loaded && c.loaded && s.loaded > c.loaded * 1.6 && s.loaded - c.loaded > 1500) add('slow', s.loaded - c.loaded, 'SLOWER ' + s.loaded + ' ms, Chrome ' + c.loaded, 1500);
  return out;
}
// A Chrome-only consent prompt invalidates the cross-browser comparison,
// not Sultan's own observation. Compare against the last clean Sultan measurement.
const ordinary = (x) => !!x && !x.robot && !x.cookiePrompt && !x.error;
function ownFindings(s, prior) {
  const notes = [];
  for (const [k, floor, fraction, label] of [['text', 300, 0.55, 'LESS TEXT'], ['links', 15, 0.55, 'FEWER LINKS'], ['images', 5, 0.5, 'FEWER PICTURES']]) {
    if (Number.isFinite(s[k]) && Number.isFinite(prior[k]) && prior[k] > floor && s[k] < prior[k] * fraction)
      notes.push(label + ' ' + s[k] + ' of ' + prior[k] + ' (previous Sultan)');
  }
  for (const [k, label] of [['menu', 'MENU'], ['videos', 'VIDEO'], ['inputs', 'INPUT FIELD']]) {
    if (prior[k] > 0 && s[k] === 0) notes.push('NO ' + label + ' (previous Sultan had one)');
  }
  if (prior.moved && !s.moved && s.height > VIEW.height * 1.3) notes.push('CANNOT SCROLL (previous Sultan could)');
  for (const [k, label] of [['adCount', 'ADS'], ['holeCount', 'EMPTY BOXES']]) {
    if (Number.isFinite(s[k]) && Number.isFinite(prior[k]) && s[k] > prior[k]) notes.push(label + ' ' + s[k] + ' (previous Sultan ' + prior[k] + ')');
  }
  return notes;
}
function compare(s, c, previous) {
  s = compact(s); c = compact(c);
  const status = classify(s, c), priorStatus = previous ? classify(previous.sultan, previous.chrome) : 'no-baseline';
  const current = status === 'comparable' ? findings(s, c) : {};
  const before = priorStatus === 'comparable' ? findings(previous.sultan, previous.chrome) : {};
  let observations = Object.values(current).map((x) => x.note), comparison = 'none';
  const regressions = [];
  // Use one comparison mode, never mix Chrome's consent counts into a Sultan-only result.
  const chromeConsent = (c?.cookiePrompt && !c.robot && !c.error) || priorStatus === 'consent-chrome';
  if (chromeConsent && ordinary(previous?.sultan) && (!s || s.error || ordinary(s)) && !s?.robot && !s?.cookiePrompt) {
    comparison = 'sultan-only';
    observations = [];
    if (!s || s.error) regressions.push(s ? 'POSSIBLE BREAKAGE: Sultan error page (previous Sultan loaded)' : 'POSSIBLE BREAKAGE: Sultan gave no answer (previous Sultan loaded)');
    else regressions.push(...ownFindings(s, previous.sultan));
  } else if (status === 'comparable' && priorStatus === 'comparable') {
    comparison = 'paired';
    for (const [k, x] of Object.entries(current)) if (!before[k] || x.value - before[k].value >= x.change) regressions.push(x.note);
  } else if (['error-sultan', 'no-answer-sultan'].includes(status) && priorStatus === 'comparable') {
    regressions.push(status === 'error-sultan' ? 'POSSIBLE BREAKAGE: Sultan error page' : 'POSSIBLE BREAKAGE: Sultan gave no answer');
  }
  return { status, priorStatus, observations, regressions, comparison, comparable: comparison !== 'none' };
}
// Each browser's observation is independent. A consent or robot prompt in one
// does not stop the other from collecting its late-page metrics.
async function visit(b, url, { sleep, within, read }) {
  await b.open(url);
  await within(20000, b.loaded()); await sleep(3500);
  const top = await read(b.run);
  await within(9000, b.shot(top));
  if (!top || top.robot || consent(top)) return top;
  for (let i = 0; i < 4; i++) { await within(4000, b.run('scrollBy(0, innerHeight * .9)')); await sleep(700); }
  const end = await read(b.run);
  return { ...top, adCount: Math.max(top.adCount, end?.adCount || 0), ads: (end?.adCount || 0) > top.adCount ? end.ads : top.ads, holeCount: Math.max(top.holeCount, end?.holeCount || 0), holes: [...new Set([...top.holes, ...(end?.holes || [])])].slice(0, 6),
    images: Math.max(top.images, end?.images || 0), text: Math.max(top.text, end?.text || 0), links: Math.max(top.links, end?.links || 0) };
}
function makeBaseline(target, runId, reports) {
  if (!runId || !reports.length) throw Error('Provide a run ID and report JSON files');
  const sites = Object.create(null);
  for (const file of reports) for (const row of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    if (!row.url || !/^https:\/\//.test(row.url) || Object.hasOwn(sites, row.url)) throw Error('Missing, non-HTTPS or duplicate site: ' + row.url);
    sites[row.url] = { sultan: compact(row.sultan), chrome: compact(row.chrome) };
  }
  fs.writeFileSync(target, '{"schema":1,"runId":' + JSON.stringify(runId) + ',"sites":{\n' + Object.entries(sites).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}}\n');
}
async function selfTest() {
  const assert = require('node:assert/strict');
  const good = { text:1000, links:100, images:20, videos:1, inputs:1, menu:1, main:1, height:1600, moved:true, adCount:0, holeCount:0, loaded:1000 };
  const prior = (s = good, c = good) => ({ sultan: compact(s), chrome: compact(c) });
  const tests = [
    ['unchanged', () => assert.deepEqual(compare(good, good, prior()).regressions, [])],
    ['new text loss', () => assert.match(compare({...good,text:300},good,prior()).regressions[0],/LESS TEXT/)],
    ['stable known text loss', () => assert.deepEqual(compare({...good,text:300},good,prior({...good,text:300})).regressions,[])],
    ['worse known loss', () => assert.match(compare({...good,text:100},good,prior({...good,text:400})).regressions[0],/LESS TEXT/)],
    ['small change ignored', () => assert.deepEqual(compare({...good,text:290},good,prior({...good,text:300})).regressions,[])],
    ['improved loss ignored', () => assert.deepEqual(compare({...good,text:450},good,prior({...good,text:300})).regressions,[])],
    ['new site not regression', () => { const d = compare({...good,text:10},good); assert.equal(d.priorStatus,'no-baseline'); assert.equal(d.regressions.length,0); assert.match(d.observations[0],/LESS TEXT/); }],
    ['robot in either browser', () => { for (const [a,b,kind] of [[{...good,robot:true},good,'robot-sultan'],[good,{...good,robot:true},'robot-chrome'],[{robot:true},{robot:true},'robot-both']]) { const d=compare(a,b,prior()); assert.equal(d.status,kind); assert.equal(d.regressions.length,0); } }],
    ['Chrome consent, Sultan own deterioration', () => { const d=compare({...good,text:20,links:10,images:1,menu:0,moved:false,adCount:2,holeCount:3},{...good,cover:'dialog#gdpr: cookies'},prior()); assert.equal(d.status,'consent-chrome'); assert.equal(d.comparison,'sultan-only'); for(const label of ['LESS TEXT','FEWER LINKS','FEWER PICTURES','NO MENU','CANNOT SCROLL','ADS','EMPTY BOXES']) assert(d.regressions.some(x=>x.startsWith(label)),label); }],
    ['Chrome consent ignores unrelated Chrome counts', () => { const d=compare(good,{...good,text:1,links:1,images:0,menu:0,cookiePrompt:true},prior()); assert.equal(d.comparison,'sultan-only'); assert.deepEqual(d.regressions,[]); }],
    ['Chrome consent, prior consent too', () => { const d=compare({...good,adCount:1},{...good,cookiePrompt:true},prior(good,{...good,cookiePrompt:true})); assert.equal(d.comparison,'sultan-only'); assert.match(d.regressions[0],/ADS/); }],
    ['prior Chrome consent now clear uses Sultan baseline', () => { const d=compare({...good,images:2},good,prior(good,{...good,cookiePrompt:true})); assert.equal(d.comparison,'sultan-only'); assert.match(d.regressions[0],/FEWER PICTURES/); }],
    ['Chrome consent and Sultan error/no answer', () => { for(const s of [null,{...good,url:'chrome-error://chromewebdata/'}]) { const d=compare(s,{...good,cookiePrompt:true},prior(good,{...good,cookiePrompt:true})); assert.equal(d.comparison,'sultan-only'); assert.match(d.regressions[0],/POSSIBLE BREAKAGE/); } }],
    ['previous broken Sultan not a clean baseline', () => { for(const p of [null,{...good,cookiePrompt:true},{...good,robot:true},{...good,error:true}]) { const d=compare({...good,text:1},{...good,cookiePrompt:true},prior(p,good)); assert.equal(d.comparison,'none'); assert.deepEqual(d.regressions,[]); } }],
    ['new site with Chrome consent not a regression', () => { const d=compare(good,{...good,cookiePrompt:true}); assert.equal(d.comparison,'none'); assert.deepEqual(d.regressions,[]); }],
    ['Sultan prompt never compared', () => { for(const s of [{...good,cookiePrompt:true},{...good,robot:true}]) { const d=compare(s,{...good,cookiePrompt:true},prior()); assert.equal(d.comparison,'none'); assert.deepEqual(d.regressions,[]); } }],
    ['Sultan late metrics still read while Chrome has consent', async () => {
      const snap = {...good,ads:[],holes:[]}, late = {...snap,adCount:2,ads:['box'],holeCount:1,holes:['hole'],text:2000,links:120,images:30};
      const fake = (top,end) => { let reads=0,opens=0,scrolls=0,shots=0; const b={open:async()=>{opens++;},loaded:async()=>{},shot:async()=>{shots++;},run:async(code)=>{if(code==='LOOK')return ++reads===1?top:end; assert.match(code,/^scrollBy/);scrolls++;}}; return {b,stats:()=>[opens,reads,scrolls,shots]}; };
      const s=fake(snap,late),c=fake({...snap,cookiePrompt:true},null), io={sleep:async()=>{},within:async(_ms,p)=>p,read:async(run)=>run('LOOK')};
      const [a,b]=await Promise.all([visit(s.b,'https://example.test/',io),visit(c.b,'https://example.test/',io)]);
      assert.deepEqual(s.stats(),[1,2,4,1]); assert.deepEqual(c.stats(),[1,1,0,1]); assert.equal(b.cookiePrompt,true); assert.equal(a.text,2000); assert.equal(a.links,120); assert.equal(a.images,30); assert.equal(a.adCount,2); assert.equal(a.holeCount,1);
    }],
    ['both consent', () => assert.equal(compare({...good,cookiePrompt:true},{...good,cookiePrompt:true},prior()).status,'consent-both')],
    ['no answer distinct', () => assert.equal(compare(null,good,prior()).status,'no-answer-sultan')],
    ['known no answer not new', () => assert.deepEqual(compare(null,good,prior(null,good)).regressions,[])],
    ['sultan error distinct', () => assert.match(compare({...good,url:'chrome-error://chromewebdata/'},good,prior()).regressions[0],/POSSIBLE BREAKAGE/)],
    ['Chrome error incomparable', () => assert.equal(compare(good,{...good,url:'chrome-error://chromewebdata/'},prior()).regressions.length,0)],
    ['new ad counts', () => assert.match(compare({...good,adCount:2},good,prior({...good,adCount:1})).regressions[0],/ADS/)],
    ['no baseline from challenge', () => assert.deepEqual(compare({...good,text:10},good,prior({robot:true},good)).regressions,[])],
    ['missing values not zeros', () => assert.equal(compare({},good,prior()).regressions.length,0)],
    ['compact does not retain page text or URL', () => assert.equal(Object.hasOwn(compact({...good,title:'private',url:'https://example.test/'}),'url'),false)],
  ];
  for (const [name, run] of tests) { await run(); console.log('PASS ' + name); }
  console.log(tests.length + ' offline checks passed');
}
if (process.argv[2] === '--self-test') { selfTest().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); }); }
else {
if (process.argv[2] === '--make-baseline') { makeBaseline(process.argv[3], process.argv[4], process.argv.slice(5)); process.exit(0); }
const baselinePath = path.resolve(process.env.BASELINE || path.join(__dirname, 'real-sites-baseline.json'));
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
if (baseline.schema !== 1 || !baseline.sites || typeof baseline.sites !== 'object') throw Error('Unknown baseline format');
console.log('INFO baseline ' + baseline.runId + ' (' + Object.keys(baseline.sites).length + ' sites)');
const puppeteer = require('puppeteer-core');
const { sleep, start } = require('./app');
const out = path.resolve(process.argv[2] || 'real-sites-report'); fs.mkdirSync(out, { recursive: true });
const win = process.platform === 'win32', [part, parts] = (process.env.SHARD || '1/1').split('/').map(Number);
const CHROME = process.env.CHROME || (win ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/opt/pw-browsers/chromium');
const sites = fs.readFileSync(path.join(__dirname, 'real-sites.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split(' | '))
  .filter(([url]) => !process.env.ONLY || process.env.ONLY.split(',').some((x) => url.includes(x))).filter((_x, i) => i % parts === part - 1);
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
  // Detect only a visible consent container with recognisable text/labels. This is intentionally conservative;
  // a generic overlay remains an ordinary cover, not proof of consent or site failure.
  const cookieWords = /cookie|consent|datenschutz|einwilligung|privacidade|çerez|クッキー|ملفات تعريف الارتباط/i;
  const consentBoxes = all('dialog, [role="dialog"], [aria-modal="true"], [id*="cookie" i], [id*="consent" i], [id*="gdpr" i]');
  const cookiePrompt = consentBoxes.some((e) => {
    const r = e.getBoundingClientRect();
    const dialog = e.matches('dialog, [role="dialog"], [aria-modal="true"]') || ['fixed', 'sticky'].includes(getComputedStyle(e).position);
    return dialog && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H && size(e) > 4000 && cookieWords.test([e.id, e.getAttribute('aria-label'), (e.innerText || '').slice(0, 1000)].join(' '));
  });
  const robot = /captcha|are you (a )?(human|robot)|verify (that )?you|access denied|just a moment|unusual traffic|request blocked|pardon our interruption|enable javascript and cookies|zugriff verweigert|bist du ein mensch/i.test(document.title + ' ' + (text.length < 2500 ? text : ''));
  const before = scrollY;
  let moved = false;
  if (!robot && !cookiePrompt) { scrollTo(0, before + 400); moved = scrollY !== before; scrollTo(0, before); }
  const nav = performance.getEntriesByType('navigation')[0] || {};
  return JSON.stringify({ title: document.title.slice(0, 90), state: document.visibilityState, focus: document.hasFocus(), url: location.href.slice(0, 160), text: text.length, links: all('a[href]').length, buttons: all('button, [role=button]').length,
    images: all('img').filter((e) => e.complete && e.naturalWidth > 1 && size(e) > 2500).length, videos: all('video').length, inputs: all('input:not([type=hidden]), textarea').length,
    height: Math.round(document.documentElement.scrollHeight), moved, menu: all('header, nav, [role=navigation], [role=banner]').length, main: all('main, article, [role=main]').length,
    ads: ads.slice(0, 8).map((e) => name(e) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height) + (e.src ? ' ' + e.src.slice(0, 60) : '')), adCount: ads.length,
    holes: holes.slice(0, 5).map((e) => name(e) + ' ' + Math.round(e.getBoundingClientRect().height)), holeCount: holes.length,
    cover: cover ? name(cover) + ': ' + (cover.innerText || '').replace(/\s+/g, ' ').slice(0, 110) : '', ready: Math.round(nav.domContentLoadedEventEnd || 0), loaded: Math.round(nav.loadEventEnd || 0),
    cookiePrompt, robot,
    blocks: all('main *, body > *, #content > *, #app > *, #root > *').filter((e) => size(e) > 25000 && size(e) < W * H * 4 && (e.id || typeof e.className === 'string' && e.className)).slice(0, 160).map((e) => [name(e), (e.innerText || '').replace(/\s+/g, ' ').slice(0, 45)]) });
};
const LOOK = '(' + look + ')()';
const within = (ms, p, other = null) => Promise.race([Promise.resolve(p).catch(() => other), sleep(ms).then(() => other)]);
const read = async (run) => { const x = await within(12000, run(LOOK)); try { return JSON.parse(x); } catch { return null; } };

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
    const [a, b] = await Promise.all([within(75000, visit(sultan, url, { sleep, within, read })), within(75000, visit(other, url, { sleep, within, read }))]);
    const blocked = await within(3000, m.evaluate(() => { const t = current(); return Number(document.getElementById('shield-count')?.textContent || t.blocked || 0) || 0; }), 0);
    const delta = compare(a, b, baseline.sites[url]), notes = delta.regressions, known = new Set((a?.blocks || []).map((x) => x[0]));
    const missing = delta.comparison === 'paired' && notes.some((x) => /LESS|FEWER|NO /.test(x)) ? (b?.blocks || []).filter((x) => !known.has(x[0])).slice(0, 10) : [];
    for (const x of [a, b]) if (x) delete x.blocks;
    rows.push({ url, kind, baselineRun: baseline.runId, ...delta, notes, missing, blocked, sultan: a, chrome: b });
    if (notes.length) console.log('SITE ' + JSON.stringify({ n, url, status: delta.status, comparison: delta.comparison, notes, missing, s: a && { t: a.text, l: a.links, i: a.images, v: a.videos, ads: a.ads.slice(0, 3), holes: a.holes.slice(0, 3), ms: a.loaded, title: a.title, state: a.state, focus: a.focus }, c: b && { t: b.text, l: b.links, i: b.images, v: b.videos, ads: b.adCount, ms: b.loaded, cover: b.cover.slice(0, 60) } }));
    else if (!delta.comparable || delta.status !== 'comparable' || delta.comparison === 'sultan-only') console.log('STATUS ' + JSON.stringify({ n, url, status: delta.status, priorStatus: delta.priorStatus, comparison: delta.comparison, observations: delta.priorStatus === 'no-baseline' ? delta.observations : [] }));
    if (net && notes.length) for (const [k, list] of Object.entries({ open: [...net.open.values()], failed: net.failed, says: net.says })) console.log('DETAIL ' + new URL(url).hostname + ' ' + k + ' ' + JSON.stringify(list.slice(0, 60)));
    if (process.env.PICTURES && notes.length) {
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
  console.log('SUMMARY ' + JSON.stringify({ total: rows.length, regressions: rows.filter((r) => r.regressions.length).length, comparable: rows.filter((r) => r.comparable).length, paired: rows.filter((r) => r.comparison === 'paired').length, sultanOnly: rows.filter((r) => r.comparison === 'sultan-only').length, statuses: rows.reduce((acc,r) => (acc[r.status] = (acc[r.status] || 0) + 1, acc), {}) }));
  console.log('INFO errors in Sultan\u2019s window: ' + JSON.stringify(s.errors.slice(0, 5)));
  await within(8000, chrome.close()); await s.kill(); process.exit(0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
}
