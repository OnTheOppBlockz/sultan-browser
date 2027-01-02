// Ad and tracker blocking: the filter lists, fingerprint protection, pop-up rules, ad pages and scam sites.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, webContents, net } = require('electron');
const fs = require('fs');
const crypto = require('crypto');
const vm = require('vm');
const os = require('os');
const filterLists = require('./filter-lists');
const listWork = require('./list-work');
const popupAds = require('./popup-ads');
const SultanSearch = require('./search-engines');

module.exports = (ctx) => {
/* ---------- fingerprinting protection (like Brave): each site sees slightly different, made-up details ---------- */
// Canvas, WebGL and audio readouts get a tiny random change that stays the same for one site until Sultan
// locks, and is different on every other site, so sites can't follow you by the "shape" of your PC.
function disguiseFor(e) {
  let out = null;
  try {
    if (ctx.settings.fingerprintGuard !== false) {
      let top = '';
      try { top = e.senderFrame && e.senderFrame.top ? e.senderFrame.top.url : e.sender.getURL(); } catch { top = e.sender.getURL(); }
      const u = new URL(top);
      if (/^https?:$/.test(u.protocol) && !ctx.blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) {
        const seed = crypto.createHmac('sha256', ctx.fpSecret).update(ctx.siteOf(u.href) + (ctx.spaces.idOf(e.sender.session) > 0 ? '\n' + ctx.spaces.idOf(e.sender.session) : '')).digest().readUInt32LE(0);
        out = { seed, cores: Math.min(os.cpus().length || 4, 8) };
      }
    }
  } catch { out = null; }
  return out;
}

function isThirdParty(details) {
  if (details.resourceType === 'mainFrame') return false;
  const top = ctx.pageOf(details);
  if (!top || /^(file|chrome-extension):/.test(top)) return false;
  return !ctx.sameSite(top, details.url);
}

const urlSkip = require('./url-skip');
const aimed = require('./aimed-rules');
const ownPage = require('./own-page');

// Who asks for something. The engine knows the origin, from the first request of a page on and for its workers too. The referrer
// doesn't do: many sites, those with videos above all, leave it empty, and then no rule for "other sites" or for "this site only"
// would ever fit. Frames without an origin of their own ("null") count as the page they are in.
function askedBy(details) {
  if (/^https?:/.test(details.initiatorOrigin || '')) return details.initiatorOrigin + '/';
  try {
    for (let f = details.resourceType === 'subFrame' ? details.frame && details.frame.parent : details.frame; f; f = f.parent) if (/^https?:/.test(f.url)) return f.url;
  } catch { /* the frame is gone */ }
  if (/^https?:/.test(details.referrer || '')) return details.referrer;
  try { return details.webContents ? details.webContents.getURL() : ''; } catch { return ''; }
}
// A site on the internet has no business with your router, printer or the programs on this PC: that is how routers get
// attacked and how sites find out what you run. Opening such an address yourself always works, and pausing blocking lets a site through.
function intrudes(details, url) {
  const near = (host) => ctx.localAddress(host) || /^(0\.|\[::(ffff:.*)?\]$)/.test(host);
  if (details.resourceType === 'mainFrame' || !near(url.hostname)) return false;
  try { const from = new URL(askedBy(details)); return /^https?:$/.test(from.protocol) && !near(from.hostname); } catch { return details.initiatorOrigin === 'null'; } // nobody named: Sultan itself
}
const requestOf = (details) => require('@ghostery/adblocker').Request.fromRawDetails({ requestId: String(details.id), sourceUrl: askedBy(details), tabId: details.webContentsId, type: details.resourceType || 'other', url: details.url });
// What the lists say about a request: { cancel }, { redirectURL } or null
function judge(details) {
  if (details.resourceType === 'mainFrame') return null;
  const request = requestOf(details), { redirect, match, rewrite } = ctx.blocker.match(request);
  if (redirect) return { redirectURL: quiet(redirect) };
  if (match || aimedAt.look({ url: details.url, source: askedBy(details), top: ctx.pageOf(details), type: request.type, method: details.method })) return { cancel: true };
  const short = rewrite && details.method === 'GET' && urlSkip.untagged(details.url, rewrite.url); // tracking tags the lists take off
  return short ? { redirectURL: short } : null;
}
const extraPolicy = (details) => (/^(main|sub)Frame$/.test(details.resourceType) && ctx.blocker.getCSPDirectives(requestOf(details))) || '';

// Quiet stand-ins for ad scripts, from uBlock's library: a player that waits for Google's ad script gets one that says "no ads"
// and starts the film. The engine can't send a request to a data: address, so they have addresses of their own, which no page can guess.
const QUIET = 'sultan-quiet';
const quietAt = new Map(), quietFiles = new Map(); // name -> address, address -> file
function quiet({ filename, dataUrl }) {
  let address = quietAt.get(filename);
  if (!address) { address = QUIET + '://' + crypto.randomBytes(12).toString('hex') + '/'; quietAt.set(filename, address); }
  quietFiles.set(address, dataUrl);
  return address;
}
async function sendQuiet(request) {
  const file = quietFiles.get(request.url);
  if (!file) return Response.error();
  const [, type, base64, body] = /^data:([^;,]*)[^,]*?(;base64)?,([^]*)$/.exec(file), origin = request.headers.get('origin');
  return new Response(base64 ? Buffer.from(body, 'base64') : body, { headers: { 'content-type': type || 'text/plain', 'access-control-allow-origin': origin || '*', ...(origin ? { 'access-control-allow-credentials': 'true' } : {}) } });
}
const LIST_MAX_AGE = 24 * 3600 * 1000; // uBlock repairs sites like YouTube within hours of a change there
// The tracking tags Brave takes off links (its "query filter" list)
const TRACKING_PARAMS = new Set(['__hsfp', '__hssc', '__hstc', '__s', '_hsenc', '_openstat', 'dclid', 'fbclid', 'gbraid', 'gclid', 'hsCtaTracking',
  'igshid', 'mc_eid', 'ml_subscriber', 'ml_subscriber_hash', 'msclkid', 'oft_c', 'oft_ck', 'oft_d', 'oft_id', 'oft_ids', 'oft_k', 'oft_lk', 'oft_sk',
  'oly_anon_id', 'oly_enc_id', 'rb_clickid', 's_cid', 'ss_email_id', 'twclid', 'vero_conv', 'vero_id', 'wbraid', 'wickedid', 'yclid']);

// Unlock never waits for the daily list refresh: the saved lists are used straight away
// and fresh ones are downloaded in the background. Only the very first run waits for a download.
// Checked at the start and every six hours; after a failure again in 1, 5, 15 and then every 60 minutes
let listTry = 0, listTimer = null;
function refreshLists() {
  siteLists.refresh().then((ok) => { if (!ok) retryLists(); });
  return initBlocker();
}
function retryLists(wait) {
  if (listTimer) return;
  listTimer = setTimeout(() => { listTimer = null; refreshLists(); }, Number(process.env.SULTAN_LIST_RETRY) || wait || [1, 5, 15, 60][Math.min(listTry++, 3)] * 60000);
  listTimer.unref?.();
}
// Sultan's lists, those for the languages of this PC and of Sultan, and your own
function wantedLists() {
  const own = filterLists.addresses(ctx.settings.filterLists);
  if (process.env.SULTAN_FILTER_LISTS) return [...process.env.SULTAN_FILTER_LISTS.split(','), ...own];
  return [...new Set([...filterLists.CORE, ...filterLists.EXTRA, ...filterLists.regional([...app.getPreferredSystemLanguages(), ctx.settings.language]), ...own])];
}
// Your own rules can name sites you visit, so they live in the vault and only work while it is open
let ownOn = [];
function useBlocker(fresh) { ctx.blocker = fresh; ownOn = []; applyOwnRules(); }
function applyOwnRules() {
  if (!ctx.blocker) return;
  const want = ctx.mode === 'real' && ctx.vaultKey ? ctx.ownRules.map(filterLists.wholeSite).filter(Boolean) : [];
  const current = new Set(ownOn), next = new Set(want);
  const added = want.filter((l) => !current.has(l)), removed = ownOn.filter((l) => !next.has(l));
  // shortcut: taking out a rule that a downloaded list has too takes out both until the next start, keep a second engine if that ever matters
  if (added.length || removed.length) ctx.blocker.updateFromDiff({ added, removed });
  ownOn = want;
}
ipcMain.handle('filters:get', (e) => (ctx.fromUI(e) && ctx.mode === 'real' && ctx.vaultKey ? { lists: filterLists.addresses(ctx.settings.filterLists), rules: ctx.ownRules } : null));
ipcMain.handle('filters:save', async (e, data) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey || !data) return null;
  const before = filterLists.addresses(ctx.settings.filterLists), typed = String(data.lists || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lists = filterLists.addresses(data.lists), bad = typed.filter((l) => !lists.includes(l));
  await Promise.all(lists.filter((l) => !before.includes(l)).map(async (l) => {
    try { const res = await net.fetch(l, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000) }); await filterLists.readList(res); } catch { bad.push(l); }
  }));
  if (ctx.mode !== 'real' || !ctx.vaultKey) return null; // locked meanwhile
  const good = lists.filter((l) => !bad.includes(l)), rules = ctx.ownRules, file = ctx.userFile('settings.json');
  try {
    ctx.writeFileSafe(file, JSON.stringify({ ...ctx.settings, filterLists: filterLists.addresses(good) }));
    ctx.ownRules = filterLists.rules(data.rules);
    ctx.saveVault();
  } catch (err) { // both or neither
    ctx.ownRules = rules;
    try { ctx.writeFileSafe(file, JSON.stringify(ctx.settings)); } catch { /* still full */ }
    throw err;
  }
  takeFilters(data.rules, good);
  return { lists: ctx.settings.filterLists, rules: ctx.ownRules, bad };
});
// Your own rules and lists from Settings, a backup or another PC. The caller saves the vault.
function takeFilters(rules, lists) {
  ctx.ownRules = filterLists.rules(rules);
  ctx.settings.filterLists = filterLists.addresses(lists);
  ctx.saveSettings();
  applyOwnRules();
  initBlocker(); // fetches lists that are new
}
const RULE_FORMAT = 2; // raise it when Sultan reads the lists differently: an update then fetches them once, right away
const keyOf = (lists) => JSON.stringify([RULE_FORMAT, ...lists]);
let refreshing = null;
async function initBlocker() {
  if (!ctx.ElectronBlocker) return;
  const cache = ctx.userFile('adblock-engine-3.bin'); // -3: more lists, anti-ad scripts and extended hiding rules (refetched once)
  let age = Infinity;
  try { age = Date.now() - fs.statSync(cache).mtimeMs; } catch { /* no saved lists yet */ }
  if (age !== Infinity && !ctx.blocker) {
    try { useBlocker(ctx.ElectronBlocker.deserialize(await fs.promises.readFile(cache))); } catch { ctx.blocker = null; }
  }
  loadPopupRules();
  // a new Sultan that uses more (or other) lists fetches them once, in the background
  const lists = wantedLists();
  const listKey = keyOf(lists);
  const stateFile = ctx.userFile('adblock-refresh.json');
  let previous = {};
  try { previous = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch { /* first refresh */ }
  const next = Number(previous.next) || 0, wait = next - Date.now(); // some lists did not come last time: when to ask again
  let sameLists = false;
  try { sameLists = fs.readFileSync(ctx.userFile('adblock-lists.json'), 'utf8') === listKey; } catch { /* not noted yet */ }
  if (refreshing) { if (!ctx.blocker) await refreshing; return; }
  if (ctx.blocker && popupRulesLoaded && sameLists) {
    if (next && wait > 0 && wait <= 12 * 3600000) { retryLists(wait); return; }
    if (!next && age <= LIST_MAX_AGE) return;
  }
  refreshing = (async () => {
    try {
      // (tests point SULTAN_FILTER_LISTS at local lists: this workspace can't reach the real ones)
      // uBlock Origin's script library comes with the lists; tests use a local copy
      const baseFetch = process.env.SULTAN_RESOURCES
        ? (u, o) => (/resources\.json$/.test(String(u)) ? Promise.resolve(new Response(fs.readFileSync(process.env.SULTAN_RESOURCES))) : ctx.download(u))
        : ctx.download;
      const texts = []; let resources = '', resourceError;
      const fetchFn = async (u, o) => {
        const url = String(u), isList = lists.includes(url);
        try {
          const res = await baseFetch(u, o);
          if (!res.ok) throw new Error('HTTP ' + res.status); // an error page is not a list
          let complete = true;
          const text = isList ? await filterLists.readListWithIncludes(res, url, (part, options) => net.fetch(part, options), () => { complete = false; }) : await res.text();
          if (!isList) resources = text;
          else texts.push([url, text, complete]);
          return new Response(isList ? '' : text); // the lists themselves are read in list-work.js
        } catch (err) {
          if (!isList) { resourceError = err; return new Response('{}'); }
          return new Response(''); // worker decides whether the whole saved set must be kept
        }
      };
      await ctx.ElectronBlocker.fromLists(fetchFn, lists); // fetches everything, trying each address a few times
      const { decision, engine: made, popups } = await listWork.run('ads', { texts, resources,
        refresh: { lists, previous, hasSaved: !!ctx.blocker } });
      if (keyOf(wantedLists()) !== listKey) return; // changed meanwhile: the newer download counts
      if (decision.hold && !ctx.blocker) throw new Error('no list arrived'); // a new Sultan asks again within minutes
      if (decision.hold) {
        ctx.writeFileSafe(stateFile, JSON.stringify(decision.state));
        retryLists(decision.state.next - Date.now());
        return; // the binary, popup rules and format key remain exactly as they were
      }
      if (resourceError) { // working script resources are not replaced with an empty library. A new Sultan blocks with the lists alone until it comes
        if (!ctx.blocker) { useBlocker(ctx.ElectronBlocker.deserialize(made)); usePopupRules(popups); }
        throw resourceError;
      }
      const fresh = ctx.ElectronBlocker.deserialize(made);
      ctx.writeFileSafe(cache, made); // before your own rules go in: those stay in the vault
      useBlocker(fresh);
      listTry = 0;
      usePopupRules(popups);
      ctx.writeFileSafe(ctx.userFile('adblock-popups-2.json'), JSON.stringify(popups));
      ctx.writeFileSafe(stateFile, JSON.stringify(decision.state));
      ctx.writeFileSafe(ctx.userFile('adblock-lists.json'), listKey); // last: it says that all of it is there
      if (decision.state.next) retryLists(decision.state.next - Date.now());
    } catch (err) {
      console.error('Ad-block lists could not be refreshed' + (ctx.blocker ? ' (keeping the saved ones)' : ' (using blocklist.txt only)') + ':', err.message);
      retryLists();
    }
  })().finally(() => {
    refreshing = null;
    if (keyOf(wantedLists()) !== listKey) initBlocker();
  });
  if (!ctx.blocker) await refreshing;
}

/* ---------- pop-up ad rules, as uBlock Origin and Brave use them ---------- */
// (popup-ads.js; read from the lists in list-work.js)
let popupKindOf = () => '';
let popupRulesLoaded = false;
let aimedAt = aimed.matcher([]); // rules with a destination (aimed-rules.js)
let skipRules = urlSkip.load([]); // ways around links that only count your click (url-skip.js)
function usePopupRules(d) {
  popupKindOf = popupAds.matcher(d, ctx.sameSite);
  skipRules = urlSkip.load(d.skip);
  aimedAt = aimed.matcher(d.aimed, (request) => { try { return [...(ctx.blocker?.matchAll(request) || [])].some((f) => f.isException()); } catch { return true; } });
  popupRulesLoaded = true;
}
function loadPopupRules() {
  if (popupRulesLoaded) return;
  try { usePopupRules(JSON.parse(fs.readFileSync(ctx.userFile('adblock-popups-2.json'), 'utf8'))); } catch { /* fetched with the next list refresh */ }
}
// 'listed': the address belongs to an ad. 'site': on this site every pop-up is one, say the lists. Otherwise ''
const popupKind = (url, opener) => (ctx.settings.adblock ? popupKindOf(url, opener) : '');
const isPopupAd = (url, opener) => popupKind(url, opener) === 'listed';

function notify(message) {
  if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('toast', message);
}

// What is left of an ad place: a box with nothing in it but its label ("Advertisement"), or one that only held a blocked ad.
// Only boxes without any content of the site's own. If the page puts something in later, the box comes back.
/* global MutationObserver, document, getComputedStyle, innerHeight, innerWidth, performance -- this one runs in the page, in Sultan's own world */
function foldPlaces(addresses) {
  if (!document.body || document.fullscreenElement) return;
  const blocked = new Set(addresses), state = globalThis.__sultanPlaces ||= { folded: new Map(), urls: new Set() };
  for (const url of blocked) state.urls.add(url);
  if (performance.now() - state.at < 900) return; // pages that ask for ads all the time; a later look is already on its way
  state.at = performance.now();
  const LABEL = /^[\s\-\u2013\u2014*:|.\u00d7\u2715x]*(?:(?:advertisement|advertising|advert|ads?|sponsored|sponsored content|continue reading below|report (?:this )?ad|close(?: ad)?|remove ads|ad ?choices|anzeigen?|werbung|publicit\u00e9|annonce|publicidad|anuncio|publicidade|an\u00fancio|pubblicit\u00e0|annuncio|advertentie|reclame|reklama?|\u0440\u0435\u043a\u043b\u0430\u043c\u0430|mainos|reklame)[\s\-\u2013\u2014*:|.\u00d7\u2715x]*)?$/i;
  const CONTENT = 'img,picture,video,audio,canvas,svg,iframe,object,embed,input,select,textarea,form,h1,h2,h3,[contenteditable],[role=tab],[role=dialog],[aria-live]';
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const isAd = (e) => e.hasAttribute('data-sultan-blocked') || (e.localName === 'script' && state.urls.has(e.src)) || e.matches('ins.adsbygoogle, [data-ad-slot], [id^="div-gpt-ad"], [id^="google_ads_iframe"]');
  // Nothing of the site's own in it: every text a label, no picture, no field, no link but one with a label
  const empty = (e) => {
    if (e.matches(CONTENT) || [...e.querySelectorAll(CONTENT)].some((c) => shown(c) && !(c.localName === 'svg' && c.closest('button')))) return false;
    for (let w = document.createTreeWalker(e, 4), n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim() && !/^(script|style|noscript|template)$/.test(n.parentElement.localName) && shown(n.parentElement) && !LABEL.test(n.data)) return false;
    return !/url\(/.test(getComputedStyle(e).backgroundImage);
  };
  // Without a blocked ad in it only the label speaks for an ad place. "Ads" or "Anzeigen" may as well be a tile of the site:
  // so it has to be the full word, nothing to click, and no picture drawn by a style
  const SURE = /^[\s\-\u2013\u2014*:|.]*(?:advertisement|anzeige|werbung|publicit\u00e9|publicidad|publicidade|pubblicit\u00e0|advertentie|reklama|\u0440\u0435\u043a\u043b\u0430\u043c\u0430|mainos|reklame)[\s\-\u2013\u2014*:|.]*$/i;
  const plain = (e) => [e, ...[...e.querySelectorAll('*')].slice(0, 40)].every((c) => {
    const s = getComputedStyle(c);
    return s.cursor !== 'pointer' && !/url\(/.test(s.backgroundImage) && ['::before', '::after'].every((part) => { const x = getComputedStyle(c, part).content; return /^(none|normal|""|'')$/.test(x) || SURE.test(x.replace(/["']/g, '')); });
  });
  state.observer ||= new MutationObserver((list) => {
    for (const e of new Set(list.map((m) => (m.target.nodeType === 1 ? m.target : m.target.parentElement)))) for (const [box, [value, priority]] of state.folded) {
      if (!box.contains(e)) continue;
      // Hidden things have no size, so it is shown for the look; nothing is drawn in between
      box.style.removeProperty('display'); if (value) box.style.setProperty('display', value, priority);
      if (empty(box)) box.style.setProperty('display', 'none', 'important'); else state.folded.delete(box);
    }
  });
  const STOP = 'body,html,main,article,nav,header,footer,form,label,button,a,td,tr,table,[role=tablist]';
  const fold = (e) => {
    if (state.folded.has(e)) return;
    state.folded.set(e, [e.style.getPropertyValue('display'), e.style.getPropertyPriority('display')]);
    e.style.setProperty('display', 'none', 'important');
    state.observer.observe(e, { childList: true, subtree: true, characterData: true }); // only these boxes, so a busy page costs nothing
  };
  const look = (start, ad, script) => {
    let best = null, r;
    for (let e = start, i = 0; e && i < 5 && !e.matches(STOP) && empty(e); e = e.parentElement, i++) {
      const size = e.getBoundingClientRect(), page = size.height > innerHeight * 0.6 && size.width > innerWidth * 0.5; // that large: the place of a whole page
      if (shown(e) && size.height >= 2 && !page) { best = e; r = size; }
    }
    if (!best || (script && !plain(best))) return;
    const text = best.innerText.trim(), spare = r.height - (text ? 24 * text.split('\n').length : 0), bar = /^(fixed|sticky)$/.test(getComputedStyle(best).position);
    if (ad || best.querySelector('[data-sultan-blocked]') || (!bar && spare >= 60 && SURE.test(text) && plain(best))) fold(best);
  };
  for (const e of document.querySelectorAll('[data-sultan-blocked], script[src], ins.adsbygoogle, [data-ad-slot], [id^="div-gpt-ad"]')) if (isAd(e)) look(e.localName === 'script' || !shown(e) ? e.parentElement : e, true, e.localName === 'script');
  for (let w = document.createTreeWalker(document.body, 4), n = w.nextNode(), i = 0; n && i < 20000; n = w.nextNode(), i++) if (n.data.length < 40 && n.data.trim().length > 1 && LABEL.test(n.data) && shown(n.parentElement)) look(n.parentElement, false);
}

// How many ads and trackers were stopped on each tab's current page (shown on the shield)
const blockedCount = new Map(); // tab id -> count
let blockedTimer = null;
// When an ad frame, picture or player is blocked, the empty space it would have filled is folded away too
// (the element, and wrappers around it that held nothing else). Runs in an isolated world the page can't see.
const COLLAPSE_TYPES = new Set(['subFrame', 'image', 'media', 'object', 'script']);
const collapseQueue = new Map(); // webContents id -> Set of blocked addresses
let collapseTimer = null;
const COLLAPSE_JS = (urls) => `(() => {
  const urls = new Set(${JSON.stringify(urls)});
  const fold = (el) => { el.style.setProperty('display', 'none', 'important'); el.setAttribute('data-sultan-blocked', ''); };
  const shown = (el) => el.getClientRects().length > 0 || el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
  for (const el of document.querySelectorAll('iframe, frame, img, embed, object, video, source')) {
    let src = '';
    try { src = el.currentSrc || el.src || el.data || ''; } catch (e) { continue; }
    if (!src || !urls.has(src)) continue;
    // One blocked source of several: the film may still play from another one
    if (el.tagName === 'SOURCE' || (el.tagName === 'VIDEO' && [...el.querySelectorAll('source[src]')].some((s) => !urls.has(s.src)))) continue;
    const box = el;
    const r = box.getBoundingClientRect();
    fold(box);
    // Climb through wrappers that only held this ad (no visible text, nothing else shown, not much bigger)
    for (let up = box.parentElement, i = 0; up && i < 4 && up !== document.body && up !== document.documentElement; up = up.parentElement, i++) {
      if ((up.innerText || '').trim().length > 0) break;
      const others = [...up.children].filter((c) => !c.hasAttribute('data-sultan-blocked') && shown(c));
      if (others.length) break;
      const ur = up.getBoundingClientRect();
      if (r.width && r.height && (ur.width > r.width * 1.6 + 40 || ur.height > r.height * 1.6 + 40)) break;
      fold(up);
    }
  }
})();
(${foldPlaces.toString()})(${JSON.stringify(urls)})`;
function queueCollapse(details) {
  if (!COLLAPSE_TYPES.has(details.resourceType) || !details.webContentsId) return;
  let set = collapseQueue.get(details.webContentsId);
  if (!set) collapseQueue.set(details.webContentsId, set = new Set());
  set.add(details.url);
  if (set.size > 200) set.delete(set.values().next().value);
  if (!collapseTimer) collapseTimer = setTimeout(runCollapse, 250);
}
function runCollapse() {
  collapseTimer = null;
  for (const [id, set] of collapseQueue) {
    const wc = webContents.fromId(id);
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
    const js = COLLAPSE_JS([...set]);
    const run = () => { try { if (!wc.isDestroyed()) wc.executeJavaScriptInIsolatedWorld(1999, [{ code: js }]).catch(() => {}); } catch { /* gone */ } };
    run();
    setTimeout(run, 1200); // again once late layouts have settled
    setTimeout(run, 4000); // and what waited for its ad until now
  }
  collapseQueue.clear();
}

function countBlocked(details) {
  queueCollapse(details);
  const id = details.webContentsId;
  if (!id) return;
  blockedCount.set(id, (blockedCount.get(id) || 0) + 1);
  if (!blockedTimer) blockedTimer = setTimeout(sendBlocked, 400); // a few updates a second at most
}
function sendBlocked() {
  blockedTimer = null;
  if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('blocked-counts', Object.fromEntries(blockedCount));
}

/* ---------- uBlock Origin's anti-ad scripts ("scriptlets"), as Brave and uBlock use them ---------- */
// The filter lists name small scripts from uBlock's own library for particular sites: they switch off
// pop-under and redirect scripts, ad loaders and anti-adblock checks before the page's own code runs.
// The library pastes a rule's text into the script as it is, where some of it breaks the script or could run as code.
// It decodes each text afterwards, so handing it over encoded is exact and safe.
require('@ghostery/adblocker').CosmeticFilter.prototype.getScript = function getScript(find) {
  const rule = this.parseScript(), script = rule && find(rule.name);
  return script && rule.args.reduce((s, text, i) => s.replace(`{{${i + 1}}}`, () => encodeURIComponent(text.toWellFormed())), script);
};
// Each runs in a room of its own: many bring the same helpers along, and one that fails must not stop the others.
// Only scriptletGlobals is shared, as uBlock's library expects.
const readable = (js) => { try { return !!new vm.Script(js); } catch { return false; } }; // reads it, never runs it
function joinScripts(scripts) {
  const join = (all) => 'const scriptletGlobals = {};\n' + all.map((s) => 'try { (function () {' + s.replace("if (typeof scriptletGlobals === 'undefined') { var scriptletGlobals = {}; }", '') + '\n}).call(this); } catch {}').join('\n');
  const code = join(scripts);
  return readable('(function () {' + code + '\n})') ? code : join(scripts.filter(readable));
}
function scriptsFor(pageUrl) {
  let code = '';
  try {
    if (ctx.settings.adblock && ctx.blocker) {
      const u = new URL(String(pageUrl));
      if (/^https?:$/.test(u.protocol) && !ctx.blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) {
        let domain = u.hostname;
        try { domain = ctx.siteOf(u.href); } catch { /* keep host */ }
        const { scripts } = ctx.blocker.getCosmeticsFilters({
          url: u.href, hostname: u.hostname, domain,
          getBaseRules: false, getRulesFromDOM: false, getRulesFromHostname: true,
          getInjectionRules: true, getExtendedRules: false,
        });
        if (scripts && scripts.length) code = joinScripts(scripts);
      }
    }
  } catch { /* no scripts for this page */ }
  return code;
}
// Every frame waits for this one answer before its page starts (guest-preload.js)
ipcMain.on('sultan:begin', (e, pageUrl) => { e.returnValue = ctx.isPage(e.sender) ? { fp: disguiseFor(e), code: scriptsFor(pageUrl), session: ctx.tabSleep.sessionOf(e) } : {}; });

/* ---------- whole ad pages ("strict blocking", like uBlock and Brave) ---------- */
// If a click, redirect or script sends the tab to an address that the lists block as a whole site
// (e.g. ||popads.net^), the page doesn't load: Sultan shows "stopped an ad page" with Go back / Open anyway.
const strictBlocked = new Map(); // webContents id -> { url, code } stopped there last (code: see error.js)
const strictBypass = new Set();  // sites you chose "Open anyway" for (until Sultan locks)
function openedAnyway(details, u) {
  if (strictBypass.has(u.hostname)) return true;
  // "Open anyway" / "Try again" on Sultan's own notice for this very address
  try {
    const from = details.resourceType === 'mainFrame' && details.webContents ? details.webContents.getURL() : '';
    if (ownPage(from) === 'error.html' && new URL(from).searchParams.get('u') === details.url) {
      strictBypass.add(u.hostname);
      const stop = strictBlocked.get(details.webContentsId); // from here on this page may take you to such sites
      if (stop && stop.code === 2003 && stop.url === details.url && stop.from) { ctx.trail.learn(stop.from, stop.url); stop.from = ''; }
      return true;
    }
  } catch { /* closing */ }
  return false;
}
// Shows the notice in the tab. Chromium stops the navigation silently, so the tab is told to do it itself.
function stopPage(details, code) {
  strictBlocked.set(details.webContentsId, { url: details.url, code, from: code === 2003 ? cameFrom.get(details.webContentsId) || '' : '' });
  countBlocked(details);
  if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('ad-page-blocked', details.webContentsId, details.url, code);
}

/* ---------- scam sites, and ads for adult sites ---------- */
// Scam, phishing and malware sites are always stopped. Adult sites are stopped when a page brings you there (an ad,
// a pop-up, a redirect) or loads something from them, but not when you type the address or pick a search result.
const siteLists = require('./site-lists').create({ file: (kind) => ctx.userFile('sites-' + kind + '.bin'), save: ctx.writeFileSafe, make: (texts) => listWork.run('sites', texts),
  fetchText: async (url) => { const res = await ctx.download(url); if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); } });
const siteKind = (address) => { try { const u = new URL(address); return /^https?:$/.test(u.protocol) && !ctx.isSignInHost(u.hostname) ? siteLists.kind(u.hostname.toLowerCase()) : ''; } catch { return ''; } };
const isSearchPage = (address) => /^https:\/\/(www\.)?google\.[a-z.]+\//.test(address) || Object.values(SultanSearch.engines).concat(ctx.engine()).some((e) => e.home && ctx.sameSite(e.home, address));
const adultAd = (from, to) => /^https?:/.test(from) && siteKind(to) === 'adult' && !ctx.trail.adultPlace(from) && !isSearchPage(from);
const cameFrom = new Map(); // tab id -> the page that started the current page load ('' = you typed it)
const tabOpeners = new Map(); // address of a new tab -> the page that opened it
function harmful(details, u) {
  if (ctx.settings.blockHarmful === false) return '';
  const kind = siteKind(details.url) || (details.resourceType === 'mainFrame' && !ctx.isSignInHost(u.hostname) && aimedAt.page(details.url) === 'scam' ? 'scam' : '');
  if (!kind || openedAnyway(details, u)) return '';
  if (kind === 'scam') return kind;
  if (details.resourceType === 'mainFrame') return adultAd(cameFrom.get(details.webContentsId) || '', details.url) ? kind : '';
  const page = ctx.pageOf(details);
  return /^https?:/.test(page) && !ctx.trail.adultPlace(page) ? kind : '';
}

const untaggedAt = new Map(); // tab id -> the last address its tags were taken off
// Where a link was really going, or '' when it isn't one of those that only count your click
function skipsTo(details, u) {
  if (details.resourceType !== 'mainFrame' || details.method !== 'GET' || ctx.isSignInHost(u.hostname) || openedAnyway(details, u)) return '';
  const { Request } = require('@ghostery/adblocker');
  const real = urlSkip.target(skipRules, u, () => strictAdPage(details));
  if (real || !ctx.blocker) return real;
  const short = urlSkip.untagged(details.url, ctx.blocker.match(Request.fromRawDetails({ url: details.url.split('#')[0], sourceUrl: details.url, type: 'main_frame' })).rewrite?.url);
  const last = untaggedAt.get(details.webContentsId);
  if (!short || (last?.short === short && Date.now() - last.at < 5000)) return ''; // a site that puts its tag back would go round in circles
  untaggedAt.set(details.webContentsId, { short, at: Date.now() });
  return short;
}

function strictAdPage(details) {
  if (!ctx.blocker || details.resourceType !== 'mainFrame') return false;
  let u;
  try { u = new URL(details.url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || openedAnyway(details, u)) return false;
  try {
    if (!ctx.isSignInHost(u.hostname) && aimedAt.page(details.url) === 'ad') return true;
    const { Request } = require('@ghostery/adblocker');
    // Rules for whole pages ($doc): fake download sites and the like
    if (!ctx.isSignInHost(u.hostname) && ctx.blocker.match(Request.fromRawDetails({ url: details.url, sourceUrl: details.url, type: 'main_frame' })).match) return true;
    // Judged as the site itself (first-party, like uBlock's strict blocking): rules meant only for a site
    // when it's embedded elsewhere ($third-party) or only for certain kinds of files never block the page.
    const hit = (type) => {
      const r = ctx.blocker.match(Request.fromRawDetails({ url: details.url, sourceUrl: details.url, type }));
      const f = r && r.match && r.filter;
      return !!(f && f.isHostnameAnchor() && !f.hasFilter() && !f.isRedirect() && !f.isException());
    };
    return hit('sub_frame') && hit('image') && hit('script');
  } catch { return false; }
}

return { isThirdParty, askedBy, intrudes, judge, extraPolicy, sendQuiet, skipsTo, TRACKING_PARAMS, refreshLists, applyOwnRules, takeFilters, initBlocker, isPopupAd, popupKind, notify, blockedCount, countBlocked, sendBlocked, strictBlocked, strictBypass, stopPage, siteKind, adultAd, cameFrom, tabOpeners, harmful, strictAdPage };
};
