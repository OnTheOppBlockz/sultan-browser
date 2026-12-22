// Domain functions. The composition root supplies live references to shared state.
module.exports = function createBlocking(deps) {

function loadBlocklist() {
  // Bundled list + your own optional list in the Sultan data folder (blocklist.txt)
  const lines = [];
  for (const file of [deps.path.join(__dirname, 'blocklist.txt'), deps.userFile('blocklist.txt')]) {
    try { lines.push(...deps.fs.readFileSync(file, 'utf8').split(/\r?\n/)); } catch { /* optional */ }
  }
  deps.blocklist = new Set(lines.map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#')));
}

function isBlockedHost(hostname) {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (deps.blocklist.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

// "Same site" = same registrable domain (so a.example.co.uk and b.example.co.uk match, but two different .co.uk sites don't)
function siteOf(u) {
  const host = new URL(u).hostname.toLowerCase();
  if (deps.tld) { const d = deps.tld.getDomain(host, { allowPrivateDomains: true }); if (d) return d; } // github.io, blogspot.com etc. count per site
  return /^[\d.]+$/.test(host) || !host.includes('.') ? host : host.split('.').slice(-2).join('.');
}

function sameSite(a, b) {
  try { return siteOf(a) === siteOf(b); } catch { return false; }
}

// This PC, your router and other devices at home stay on http (they rarely have certificates)
function localAddress(host) {
  host = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  if (!host.includes('.') && !host.includes(':')) return true; // a single name such as "router" or "nas"
  if (/\.(local|lan|home|internal|home\.arpa)$/.test(host)) return true;
  return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || /^f[cd][0-9a-f]{2}:|^fe80:/.test(host);
}

function permKinds(permission, details) {
  if (permission !== 'media') return [permission];
  const types = (details && details.mediaTypes) || [];
  const out = [];
  if (types.includes('video')) out.push('camera');
  if (types.includes('audio')) out.push('microphone');
  return out.length ? out : ['camera', 'microphone'];
}

function sitePerm(origin, kind) {
  let host = '';
  try { host = new URL(origin).hostname; } catch { return ''; }
  const p = deps.videoPrefs[deps.siteKey(host)];
  return (p && p.perms && p.perms[kind]) || '';
}

function setSitePerm(host, kind, value) {
  const k = deps.siteKey(host);
  if (!k) return;
  const cur = { ...(deps.videoPrefs[k] || {}) };
  const perms = { ...(cur.perms || {}) };
  if (value) perms[kind] = value; else delete perms[kind];
  if (Object.keys(perms).length) cur.perms = perms; else delete cur.perms;
  if (Object.keys(cur).length) deps.videoPrefs[k] = cur; else delete deps.videoPrefs[k];
  deps.saveVault();
}

function permissionRequest(wc, permission, cb, details = {}) {
  if (deps.ALWAYS[permission]) return cb(true);
  if (!deps.ASKABLE[permission] || deps.mode !== 'real' || !wc || wc.isDestroyed() || wc.getType() !== 'webview') return cb(false);
  const origin = details.requestingUrl || wc.getURL();
  let host = '';
  try { const u = new URL(origin); if (u.protocol !== 'https:' && !localAddress(u.hostname)) return cb(false); host = u.hostname; } catch { return cb(false); }
  const kinds = permKinds(permission, details);
  const answers = kinds.map((k) => sitePerm(origin, k));
  if (answers.every((a) => a === 'allow')) return cb(true);
  if (answers.some((a) => a === 'block')) return cb(false);
  if (!deps.mainWin || deps.mainWin.isDestroyed()) return cb(false);
  const id = ++deps.permSeq;
  const timer = setTimeout(() => { if (deps.pendingPerms.has(id)) { deps.pendingPerms.delete(id); cb(false); } }, 120000);
  deps.pendingPerms.set(id, { cb, timer, host, kinds });
  deps.mainWin.webContents.send('perm-ask', { id, wcId: wc.id, host, kinds });
}

function permissionCheck(wc, permission, requestingOrigin) {
  if (deps.ALWAYS[permission]) return true;
  if (!deps.ASKABLE[permission] || deps.mode !== 'real') return false;
  if (wc && !wc.isDestroyed() && wc.getType() !== 'webview') return false;
  return permKinds(permission).some((k) => sitePerm(requestingOrigin, k) === 'allow');
}

function isThirdParty(details) {
  if (details.resourceType === 'mainFrame') return false;
  const top = details.webContents && !details.webContents.isDestroyed() ? details.webContents.getURL() : '';
  if (!top || top.startsWith('file:')) return false;
  return !sameSite(top, details.url);
}

// Unlock never waits for the weekly list refresh: last week's lists are used straight away
// and fresh ones are downloaded in the background. Only the very first run waits for a download.
async function initBlocker() {
  if (!deps.ElectronBlocker) return;
  const cache = deps.userFile('adblock-engine-3.bin'); // -3: more lists, anti-ad scripts and extended hiding rules (refetched once)
  let age = Infinity;
  try { age = Date.now() - deps.fs.statSync(cache).mtimeMs; } catch { /* no saved lists yet */ }
  if (age !== Infinity) {
    try { deps.blocker = deps.ElectronBlocker.deserialize(await deps.fs.promises.readFile(cache)); } catch { deps.blocker = null; }
  }
  loadPopupRules();
  // a new Sultan that uses more (or other) lists fetches them once, in the background
  const lists = process.env.SULTAN_FILTER_LISTS ? process.env.SULTAN_FILTER_LISTS.split(',') : deps.FILTER_LISTS;
  let sameLists = false;
  try { sameLists = deps.fs.readFileSync(deps.userFile('adblock-lists.json'), 'utf8') === JSON.stringify(lists); } catch { /* not noted yet */ }
  if (deps.blocker && age <= deps.LIST_MAX_AGE && deps.popupRulesLoaded && sameLists) return;
  const refresh = (async () => {
    try {
      // (tests point SULTAN_FILTER_LISTS at local lists: this workspace can't reach the real ones)
      // uBlock Origin's script library comes with the lists; tests use a local copy
      const baseFetch = process.env.SULTAN_RESOURCES
        ? (u, o) => (/resources\.json$/.test(String(u)) ? Promise.resolve(new Response(deps.fs.readFileSync(process.env.SULTAN_RESOURCES))) : fetch(u, o))
        : fetch;
      // The lists' pop-up rules ($popup) are read here too: the blocking engine leaves them out
      const listTexts = [];
      const OPTIONAL_LIST = /fanboy-cookiemonster/; // if only the cookie-banner list can't be fetched, the rest still loads
      const fetchFn = async (u, o) => {
        let res;
        try { res = await baseFetch(u, o); } catch (err) { if (OPTIONAL_LIST.test(String(u))) return new Response(''); throw err; }
        if (!res.ok && OPTIONAL_LIST.test(String(u))) return new Response('');
        if (lists.includes(String(u)) && res && res.ok) { try { listTexts.push(await res.clone().text()); } catch { /* skip this list's pop-up rules */ } }
        return res;
      };
      const fresh = await deps.ElectronBlocker.fromLists(fetchFn, lists, { loadExtendedSelectors: true, loadCosmeticFilters: true, loadNetworkFilters: true });
      deps.blocker = fresh;
      deps.writeFileSafe(cache, Buffer.from(fresh.serialize()));
      deps.writeFileSafe(deps.userFile('adblock-lists.json'), JSON.stringify(lists));
      if (listTexts.length) {
        const rules = parsePopupRules(listTexts);
        deps.popupBlock = rules.block; deps.popupAllow = rules.allow; deps.popupThird = rules.third; deps.popupRulesLoaded = true;
        deps.writeFileSafe(deps.userFile('adblock-popups-1.json'), Buffer.from(JSON.stringify({ block: [...rules.block], allow: [...rules.allow], third: [...rules.third] })));
      }
    } catch (err) {
      console.error('Ad-block lists could not be refreshed' + (deps.blocker ? ' (keeping the saved ones)' : ' (using blocklist.txt only)') + ':', err.message);
    }
  })();
  if (!deps.blocker) await refresh;
}

function parsePopupRules(texts) {
  const block = new Set(), allow = new Set(), third = new Set();
  const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
  for (const text of texts) {
    for (let line of String(text).split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === '!' || line[0] === '[' || line.includes('#')) continue;
      const m = /^(@@)?\|\|([^/^$*|]+)\^?(?:\|)?\$(.+)$/.exec(line);
      if (!m) continue;
      const opts = m[3].split(',').map((o) => o.trim().toLowerCase());
      if (!opts.includes('popup') || opts.some((o) => o.startsWith('domain=') || o.startsWith('from=') || o === '~popup' || o.startsWith('redirect') || o.startsWith('csp') || o.startsWith('removeparam'))) continue;
      const host = m[2].toLowerCase();
      if (!HOST.test(host)) continue;
      if (m[1]) allow.add(host);
      else if (opts.includes('third-party') || opts.includes('3p')) third.add(host);
      else block.add(host);
    }
  }
  for (const h of block) third.delete(h);
  return { block, allow, third };
}

function loadPopupRules() {
  if (deps.popupRulesLoaded) return;
  try {
    const d = JSON.parse(deps.fs.readFileSync(deps.userFile('adblock-popups-1.json'), 'utf8'));
    deps.popupBlock = new Set(d.block || []); deps.popupAllow = new Set(d.allow || []); deps.popupThird = new Set(d.third || []); deps.popupRulesLoaded = true;
  } catch { /* fetched with the next list refresh */ }
}

function hostRuleMatch(set, host) {
  for (let h = host; h; h = h.slice(h.indexOf('.') + 1)) { if (set.has(h)) return true; if (!h.includes('.')) break; }
  return false;
}

function isPopupAd(url, opener) {
  if (!deps.settings.adblock || (!deps.popupBlock.size && !deps.popupThird.size)) return false;
  let host;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return false; host = u.hostname.toLowerCase().replace(/\.$/, ''); } catch { return false; }
  if (hostRuleMatch(deps.popupAllow, host)) return false;
  if (hostRuleMatch(deps.popupBlock, host)) return true;
  return hostRuleMatch(deps.popupThird, host) && !sameSite(opener || '', url);
}

function notify(message) {
  if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('toast', message);
}

function queueCollapse(details) {
  if (!deps.COLLAPSE_TYPES.has(details.resourceType) || !details.webContentsId) return;
  let set = deps.collapseQueue.get(details.webContentsId);
  if (!set) deps.collapseQueue.set(details.webContentsId, set = new Set());
  set.add(details.url);
  if (!deps.collapseTimer) deps.collapseTimer = setTimeout(runCollapse, 250);
}

function runCollapse() {
  deps.collapseTimer = null;
  for (const [id, set] of deps.collapseQueue) {
    const wc = deps.webContents.fromId(id);
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
    const js = deps.COLLAPSE_JS([...set].slice(-200));
    const run = () => { try { if (!wc.isDestroyed()) wc.executeJavaScriptInIsolatedWorld(1999, [{ code: js }]).catch(() => {}); } catch { /* gone */ } };
    run();
    setTimeout(run, 1200); // again once late layouts have settled
  }
  deps.collapseQueue.clear();
}

function countBlocked(details) {
  queueCollapse(details);
  const id = details.webContentsId;
  if (!id) return;
  deps.blockedCount.set(id, (deps.blockedCount.get(id) || 0) + 1);
  if (!deps.blockedTimer) deps.blockedTimer = setTimeout(sendBlocked, 400); // a few updates a second at most
}

function sendBlocked() {
  deps.blockedTimer = null;
  if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('blocked-counts', Object.fromEntries(deps.blockedCount));
}

function strictAdPage(details) {
  if (!deps.blocker || details.resourceType !== 'mainFrame') return false;
  let u;
  try { u = new URL(details.url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || deps.strictBypass.has(u.hostname)) return false;
  let from = '';
  try { from = details.webContents ? details.webContents.getURL() : ''; } catch { /* closing */ }
  // "Open anyway" / "Try again" on Sultan's own notice for this very address
  if (/\/error\.html\?/.test(from)) {
    try { if (new URL(from).searchParams.get('u') === details.url) { deps.strictBypass.add(u.hostname); return false; } } catch { /* ignore */ }
  }
  try {
    const { Request } = require('@ghostery/adblocker');
    // Judged as the site itself (first-party, like uBlock's strict blocking): rules meant only for a site
    // when it's embedded elsewhere ($third-party) or only for certain kinds of files never block the page.
    const hit = (type) => {
      const r = deps.blocker.match(Request.fromRawDetails({ url: details.url, sourceUrl: details.url, type }));
      const f = r && r.match && r.filter;
      return !!(f && f.isHostnameAnchor() && !f.hasFilter() && !f.isRedirect() && !f.isException());
    };
    return hit('sub_frame') && hit('image') && hit('script');
  } catch { return false; }
}

async function cnameOnce(host) {
  if (deps.cnameTestMap) return deps.cnameTestMap[host] ? [String(deps.cnameTestMap[host])] : []; // automated tests only
  const res = await deps.net.fetch('https://cloudflare-dns.com/dns-query?type=CNAME&name=' + encodeURIComponent(host), { headers: { accept: 'application/dns-json' } });
  if (!res.ok) return [];
  const j = await res.json();
  return (Array.isArray(j.Answer) ? j.Answer : []).filter((a) => a && a.type === 5 && typeof a.data === 'string').map((a) => a.data.replace(/\.$/, '').toLowerCase());
}

function cnameTargets(host) {
  const hit = deps.cnameCache.get(host);
  if (hit && Date.now() - hit.at < deps.CNAME_TTL) return Promise.resolve(hit.targets);
  if (deps.cnamePending.has(host)) return deps.cnamePending.get(host);
  const p = (async () => {
    // follow the chain a few steps (pointers can point to pointers)
    const out = [];
    let cur = host;
    for (let i = 0; i < 4; i++) {
      let next = [];
      try { next = await cnameOnce(cur); } catch { break; }
      if (!next.length || out.includes(next[0])) break;
      out.push(next[0]);
      cur = next[0];
    }
    deps.cnameCache.set(host, { targets: out, at: Date.now() });
    if (deps.cnameCache.size > 3000) deps.cnameCache.delete(deps.cnameCache.keys().next().value);
    return out;
  })().finally(() => deps.cnamePending.delete(host));
  deps.cnamePending.set(host, p);
  return p;
}

// Only a site's own sub-addresses can hide a tracker this way; everything else is judged as it is
function maybeCloaked(details, url) {
  if (details.resourceType === 'mainFrame' || deps.settings.cnameUncloak === false || !deps.blocker) return false;
  let top = '';
  try { top = details.webContents ? details.webContents.getURL() : ''; } catch { return false; }
  if (!/^https?:/.test(top)) return false;
  let topHost = '';
  try { topHost = new URL(top).hostname; } catch { return false; }
  return url.hostname !== topHost && sameSite(top, url.href);
}

async function cloakedTracker(details, url) {
  const targets = await cnameTargets(url.hostname);
  if (!targets.length) return false;
  const { Request } = require('@ghostery/adblocker');
  let top = '';
  try { top = details.webContents.getURL(); } catch { /* closing */ }
  const type = { script: 'script', image: 'image', xhr: 'xmlhttprequest', subFrame: 'sub_frame', stylesheet: 'stylesheet', ping: 'ping', media: 'media', font: 'font', webSocket: 'websocket' }[details.resourceType] || 'other';
  for (const t of targets) {
    if (sameSite('https://' + t + '/', top)) continue; // still the site itself
    if (isBlockedHost(t)) return true;
    const real = new URL(url.href); real.hostname = t;
    const r = deps.blocker.match(Request.fromRawDetails({ url: real.href, sourceUrl: top, type }));
    if (r && r.match && !(r.filter && r.filter.isException && r.filter.isException())) return true;
  }
  return false;
}

// Blocking can be paused for single sites (kept encrypted with your other per-site settings)
function blockingPausedFor(details) {
  let pageUrl = details.resourceType === 'mainFrame' ? details.url : '';
  if (!pageUrl) { try { pageUrl = details.webContents ? details.webContents.getURL() : ''; } catch { /* closing */ } }
  let host = '';
  try { host = new URL(pageUrl).hostname; } catch { return false; }
  const p = deps.videoPrefs[deps.siteKey(host)];
  return !!(p && p.noBlock);
}

// Google refuses to sign in "embedded" browsers built on Electron, even when they look like Chrome.
// On Google's sign-in pages only, Sultan shows itself as an up-to-date Firefox, which Google accepts.
// (Firefox ships a new version every 4 weeks; the number is worked out from today's date.)
function firefoxUserAgent(now = Date.now()) {
  const v = 128 + Math.max(0, Math.floor((now - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
  const os = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10.15' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${os}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
}

function chromeBrandHeader(full) {
  const v = (n) => (full ? n + '.0.0.0' : n);
  return `"Chromium";v="${v(deps.CHROME_MAJOR)}", "Google Chrome";v="${v(deps.CHROME_MAJOR)}", "Not_A Brand";v="${v('24')}"`;
}

function isGoogleSignIn(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && deps.GOOGLE_SIGNIN_HOSTS.has(x.hostname.toLowerCase()); } catch { return false; }
}

// Pages read the browser name in the tab itself, so it is switched when a tab goes to or leaves Google sign-in
function matchUserAgent(wc, url) {
  try {
    const want = isGoogleSignIn(url) && deps.settings.googleIdentity === 'firefox' ? firefoxUserAgent() : deps.app.userAgentFallback;
    if (wc.getUserAgent() !== want) wc.setUserAgent(want);
  } catch { /* closed */ }
}

async function applyCosmetics(wc) {
  if (!deps.settings.adblock || !deps.blocker || wc.isDestroyed()) return;
  let u;
  try { u = new URL(wc.getURL()); } catch { return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
  const pref = deps.videoPrefs[deps.siteKey(u.hostname)];
  if (pref && pref.noBlock) return;
  let dom;
  try {
    dom = await wc.executeJavaScript(`(() => {
      const c = new Set(), i = new Set(), h = new Set();
      for (const e of document.querySelectorAll('[class], [id], a[href]')) {
        if (c.size > 4000) break;
        if (e.id) i.add(e.id);
        for (const x of e.classList) c.add(x);
        if (e.tagName === 'A' && h.size < 500) h.add(e.href);
      }
      return { classes: [...c], ids: [...i], hrefs: [...h] };
    })()`);
  } catch { return; }
  let styles = '';
  let extended = [];
  try {
    let domain = u.hostname;
    try { domain = siteOf(u.href); } catch { /* keep host */ }
    ({ styles, extended } = deps.blocker.getCosmeticsFilters({
      url: u.href, hostname: u.hostname, domain, classes: dom.classes, ids: dom.ids, hrefs: dom.hrefs,
      getInjectionRules: false, getExtendedRules: true, // scripts are handled separately, before the page runs
    }));
  } catch { return; }
  if (extended && extended.length && !wc.isDestroyed()) applyExtended(wc, extended);
  if (!styles || wc.isDestroyed()) return;
  try {
    const old = deps.cosmeticsKey.get(wc.id);
    if (old && old.url === u.href) await wc.removeInsertedCSS(old.key).catch(() => {});
    const key = await wc.insertCSS(styles, { cssOrigin: 'user' });
    deps.cosmeticsKey.set(wc.id, { key, url: u.href });
  } catch { /* page went away */ }
}

function extendedLibrary() {
  if (deps.extendedLib === null) {
    try {
      // the package's main file sits in dist/commonjs/; its ready-made browser bundle is next to that folder
      const main = require.resolve('@ghostery/adblocker-extended-selectors');
      let dir = deps.path.dirname(main);
      while (dir && deps.path.basename(dir) !== 'dist' && deps.path.dirname(dir) !== dir) dir = deps.path.dirname(dir);
      deps.extendedLib = deps.fs.readFileSync(deps.path.join(dir, 'adblocker.umd.min.js'), 'utf8');
    } catch { deps.extendedLib = ''; }
  }
  return deps.extendedLib;
}

function applyExtended(wc, rules) {
  const lib = extendedLibrary();
  if (!lib) return;
  const list = rules.slice(0, 500).map((r) => ({ ast: r.ast, attribute: r.attribute, remove: !!r.remove }));
  const code = `(() => {
    if (!globalThis.__sultanSX) { ${lib}\n; globalThis.__sultanSX = globalThis.adblocker; }
    const sx = globalThis.__sultanSX;
    if (!sx || !sx.querySelectorAll) return;
    globalThis.__sultanSXRules = ${JSON.stringify(list)};
    const run = () => {
      for (const r of globalThis.__sultanSXRules) {
        let found = [];
        try { found = sx.querySelectorAll(document.documentElement, r.ast); } catch (e) { continue; }
        for (const el of found) { if (r.remove) el.remove(); else if (r.attribute && !el.hasAttribute(r.attribute)) el.setAttribute(r.attribute, ''); }
      }
    };
    run();
    if (!globalThis.__sultanSXObs) {
      let pending = null;
      globalThis.__sultanSXObs = new MutationObserver(() => { if (pending) return; pending = setTimeout(() => { pending = null; run(); }, 500); });
      globalThis.__sultanSXObs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    }
  })();`;
  try { wc.executeJavaScriptInIsolatedWorld(1999, [{ code }]).catch(() => {}); } catch { /* page gone */ }
}

return { loadBlocklist, isBlockedHost, siteOf, sameSite, localAddress, permKinds, sitePerm, setSitePerm, permissionRequest, permissionCheck, isThirdParty, initBlocker, parsePopupRules, loadPopupRules, hostRuleMatch, isPopupAd, notify, queueCollapse, runCollapse, countBlocked, sendBlocked, strictAdPage, cnameOnce, cnameTargets, maybeCloaked, cloakedTracker, blockingPausedFor, firefoxUserAgent, chromeBrandHeader, isGoogleSignIn, matchUserAgent, applyCosmetics, extendedLibrary, applyExtended };
};
