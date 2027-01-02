// The session web pages run in: address lookups, what each request may do, and downloads.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session, shell, net } = require('electron');
const virusCheck = require('./virus-check');
const path = require('path');
const downloadActions = require('./download-actions');

module.exports = (ctx) => {
/* ---------- disguised trackers ("CNAME uncloaking", as in Brave and uBlock on Firefox) ---------- */
// Some sites hide a tracker behind an address of their own (metrics.site.com) that is really just a pointer
// (a DNS "CNAME") to the tracker's server. Sultan looks the pointer up, through the same DNS provider it uses
// for everything, and judges the request by where it really goes.
const dnsLookup = require('./dns-lookup');
function applyDns() {
  if (ctx.dnsInUse === ctx.settings.dnsProvider) return;
  ctx.dnsInUse = ctx.settings.dnsProvider;
  cnameCache.clear();
  app.configureHostResolver(dnsLookup.resolver(ctx.dnsInUse));
}
// Chromium's downloader, not Node's fetch: that one can crash when a server closes the connection early, and it
// ignores the address lookup you chose
const download = (url) => net.fetch(String(url), { cache: 'no-store', credentials: 'omit' });
const cnameCache = new Map();   // host -> { targets: [...], at }
const cnamePending = new Map(); // host -> Promise
const CNAME_TTL = 60 * 60 * 1000;
const cnameTestMap = (() => { try { return process.env.SULTAN_CNAME_MAP ? JSON.parse(process.env.SULTAN_CNAME_MAP) : null; } catch { return null; } })();
async function cnameOnce(host) {
  if (cnameTestMap) return cnameTestMap[host] ? [String(cnameTestMap[host])] : []; // automated tests only
  return dnsLookup.lookup(ctx.settings.dnsProvider, host, (...args) => net.fetch(...args));
}
function cnameTargets(host) {
  const hit = cnameCache.get(host);
  if (hit && Date.now() - hit.at < CNAME_TTL) return Promise.resolve(hit.targets);
  if (cnamePending.has(host)) return cnamePending.get(host);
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
    cnameCache.set(host, { targets: out, at: Date.now() });
    if (cnameCache.size > 3000) cnameCache.delete(cnameCache.keys().next().value);
    return out;
  })().finally(() => cnamePending.delete(host));
  cnamePending.set(host, p);
  return p;
}
// Only a site's own sub-addresses can hide a tracker this way; everything else is judged as it is
// A name on the internet can lead into your home network: whoever owns it decides. So before a site loads something from another
// name, the engine is asked where that name leads (it needs the answer anyway, and keeps it). Only a site that is itself on the
// internet is stopped: in a company network both are inside. true, false, or a promise of it.
// shortcut: a site whose own name moves into your network after it has loaded isn't noticed, that would need the address of the real connection.
const whereabouts = new Map(); // name -> { at, near: true, false or the promise of it }
function isNear(ses, host) {
  if (process.env.SULTAN_TEST_PUBLIC === host) return false; // automated tests only
  const known = whereabouts.get(host);
  if (known && Date.now() - known.at < 60000) return known.near;
  if (whereabouts.size > 500) whereabouts.clear();
  const entry = { at: Date.now() };
  // Behind a proxy it is the proxy that looks names up: nothing is asked here then
  const ask = async () => (await ses.resolveProxy('https://' + host + '/')).trim() === 'DIRECT' && (await ses.resolveHost(host)).endpoints.some(({ address }) => ctx.localAddress(address) || /^(0\.|::(ffff:.*)?$)/.test(address));
  entry.near = Promise.race([ask().catch(() => false), new Promise((r) => { setTimeout(() => r(false), 1000); })]).then((near) => { entry.near = near; return near; });
  whereabouts.set(host, entry);
  return entry.near;
}
const NAME = /[a-z][a-z0-9-]*\.?$/i; // not a bare address
function leadsHome(ses, details) {
  if (details.resourceType === 'mainFrame' || !/^(https?|wss?):/.test(details.url)) return false;
  let to, from;
  try { to = new URL(details.url).hostname; from = new URL(ctx.askedBy(details)); } catch { return false; }
  if (to === from.hostname || !NAME.test(to) || !NAME.test(from.hostname) || !/^https?:$/.test(from.protocol) || ctx.localAddress(to) || ctx.localAddress(from.hostname) || blockingPausedFor(details)) return false;
  const near = isNear(ses, to);
  if (!near) return false;
  const inside = isNear(ses, from.hostname);
  return near === true && typeof inside === 'boolean' ? !inside : Promise.all([near, inside]).then(([n, i]) => n && !i);
}

function maybeCloaked(details, url) {
  if (details.resourceType === 'mainFrame' || ctx.settings.cnameUncloak === false || !ctx.blocker) return false;
  const top = pageOf(details);
  if (!/^https?:/.test(top)) return false;
  let topHost = '';
  try { topHost = new URL(top).hostname; } catch { return false; }
  return url.hostname !== topHost && ctx.sameSite(top, url.href);
}
async function cloakedTracker(details, url) {
  const targets = await cnameTargets(url.hostname);
  if (!targets.length) return false;
  const { Request } = require('@ghostery/adblocker');
  const top = pageOf(details);
  const type = { script: 'script', image: 'image', xhr: 'xmlhttprequest', subFrame: 'sub_frame', stylesheet: 'stylesheet', ping: 'ping', media: 'media', font: 'font', webSocket: 'websocket' }[details.resourceType] || 'other';
  for (const t of targets) {
    if (ctx.sameSite('https://' + t + '/', top)) continue; // still the site itself
    if (ctx.isBlockedHost(t)) return true;
    const real = new URL(url.href); real.hostname = t;
    const r = ctx.blocker.match(Request.fromRawDetails({ url: real.href, sourceUrl: top, type }));
    if (r && r.match && !(r.filter && r.filter.isException && r.filter.isException())) return true;
  }
  return false;
}

ipcMain.handle('adblock:why', (e, wcId, url) => (ctx.fromUI(e) && Number.isSafeInteger(wcId) && wcId > 0 && wcId <= 0x7fffffff &&
  typeof url === 'string' && url.length > 0 && url.length <= 2 * 1024 * 1024 && ctx.strictBlocked.get(wcId)?.url === url ? ctx.strictBlocked.get(wcId).code : 0));

// The page a request belongs to. The first requests of a new page come before the tab knows its address: it would still name the
// page before, and pause blocking there or not. The page's own requests carry its origin; one in a frame has the page above it.
function pageOf(details) {
  try {
    const frame = details.frame;
    if (frame && frame.parent && /^https?:/.test(frame.top.url)) return frame.top.url;
    if ((!frame || !frame.parent) && /^https?:/.test(details.initiatorOrigin || '')) return details.initiatorOrigin + '/';
  } catch { /* the frame is gone */ }
  try { return details.webContents ? details.webContents.getURL() : ''; } catch { return ''; }
}
// Blocking can be paused for single sites (kept encrypted with your other per-site settings)
function blockingPausedFor(details) {
  let pageUrl = details.resourceType === 'mainFrame' ? details.url : pageOf(details);
  let host = '';
  try { host = new URL(pageUrl).hostname; } catch { return false; }
  const p = ctx.videoPrefs[ctx.siteKey(host)];
  return !!(p && p.noBlock);
}

// Sites see an ordinary Chrome, not "Sultan" or "Electron": that would name the app in every
// site's logs, make you easy to recognise, and make some sites (Google sign-in) refuse to work
const cleanUserAgent = () => app.userAgentFallback
  .replace(/ Sultan\/\S+/gi, '').replace(/ Electron\/\S+/g, '')
  .replace(/Chrome\/(\d+)\.[\d.]+/, 'Chrome/$1.0.0.0'); // Chrome itself only shows the main version

// Google refuses to sign in "embedded" browsers built on Electron, even when they look like Chrome.
// On Google's sign-in pages only, Sultan shows itself as an up-to-date Firefox, which Google accepts.
// (Firefox ships a new version every 4 weeks; the number is worked out from today's date.)
function firefoxUserAgent(now = Date.now()) {
  const v = 128 + Math.max(0, Math.floor((now - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
  const os = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10.15' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${os}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
}
const GOOGLE_SIGNIN_HOSTS = new Set(['accounts.google.com', 'accounts.youtube.com']);
const CHROME_MAJOR = (process.versions.chrome || '0').split('.')[0];
const CHROME_PLATFORM = process.platform === 'win32' ? '"Windows"' : process.platform === 'darwin' ? '"macOS"' : '"Linux"';
// Chrome adds a made-up name to its list, and that name and the order follow from the version. One that doesn't fit gives a false Chrome away
function chromeBrandHeader(full, major = CHROME_MAJOR) {
  const n = Number(major), signs = ' (:-./);=?_', names = [];
  const order = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]][n % 6];
  [['Not' + signs[n % 11] + 'A' + signs[(n + 1) % 11] + 'Brand', ['8', '99', '24'][n % 3]], ['Chromium', major], ['Google Chrome', major]].forEach(([name, v], i) => { names[order[i]] = `"${name}";v="${v}${full ? '.0.0.0' : ''}"`; });
  return names.join(', ');
}
// The page preloads ask which identity to show (answered synchronously, before the page's own scripts run)
ipcMain.on('sultan:identity', (e, ...args) => { e.returnValue = args.length ? {} : { google: ctx.settings.googleIdentity === 'firefox' ? 'firefox' : 'chrome' }; });
function isGoogleSignIn(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && GOOGLE_SIGNIN_HOSTS.has(x.hostname.toLowerCase()); } catch { return false; }
}
// Pages read the browser name in the tab itself, so it is switched when a tab goes to or leaves Google sign-in
function matchUserAgent(wc, url) {
  try {
    const want = isGoogleSignIn(url) && ctx.settings.googleIdentity === 'firefox' ? firefoxUserAgent() : app.userAgentFallback;
    if (wc.getUserAgent() !== want) wc.setUserAgent(want);
  } catch { /* closed */ }
}

function setupSession(ses = session.fromPartition(ctx.PARTITION)) { // every space goes through here (spaces.js)
  app.userAgentFallback = cleanUserAgent();
  ses.setUserAgent(app.userAgentFallback);

  // Camera, mic, location and notifications: you're asked once per site, and your answer is kept
  // (encrypted, per site). Everything else that could identify or track you stays off.
  ses.setPermissionRequestHandler((wc, what, cb, details) => ctx.permissionRequest(wc, what, (yes) => { if (yes && wc && /^(media|display-capture)$/.test(what)) ctx.tabSleep.inCall(wc); cb(yes); }, details));
  ses.setPermissionCheckHandler(ctx.permissionCheck);
  ses.setDevicePermissionHandler(() => false);
  ctx.asks.watchSession(ses);

  ses.protocol.handle('sultan-quiet', ctx.sendQuiet);
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'hiding-preload.js') });
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'translate-preload.js') });
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'page-extras-preload.js') });
  ses.webRequest.onBeforeRequest((details, cb) => {
    const home = leadsHome(ses, details);
    if (home === true) { ctx.countBlocked(details); return cb({ cancel: true }); }
    if (!home) return decide(details, cb);
    home.then((yes) => { if (yes) { ctx.countBlocked(details); cb({ cancel: true }); } else decide(details, cb); });
  });
  // A page saved on this PC shows what lies in its own folder. Everything else on the disk is closed to it: the engine would let it
  // read any file. (The switch grantFileProtocolExtraPrivileges would take localStorage from Sultan's own pages.)
  function besideItsPage(details, url) {
    let from = ''; try { from = details.frame?.url || ''; } catch { /* the frame is gone */ }
    return from.startsWith('file:') && ['image', 'stylesheet', 'script', 'font', 'media'].includes(details.resourceType)
      && url.href.startsWith(new URL('.', from).href) && !/%2f|%5c/i.test(url.pathname);
  }
  function decide(details, cb) {
    if (details.resourceType === 'mainFrame') ctx.noteForm(details);
    let url;
    try { url = new URL(details.url); } catch { return cb({}); }
    if (ctx.intrudes(details, url) && !blockingPausedFor(details)) { ctx.countBlocked(details); return cb({ cancel: true }); }
    if (url.protocol === 'ws:' || url.protocol === 'wss:') { // ads and trackers also come over a standing connection
      const stop = ctx.settings.adblock && !blockingPausedFor(details) && (ctx.isBlockedHost(url.hostname) || (ctx.blocker && ctx.judge(details)));
      if (stop) ctx.countBlocked(details);
      return cb(stop ? { cancel: true } : {});
    }
    if (url.protocol === 'file:') return cb(details.resourceType === 'mainFrame' || besideItsPage(details, url) ? {} : { cancel: true });
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return cb({});

    const harm = ctx.harmful(details, url); // also where ad blocking is paused
    if (harm) {
      if (details.resourceType === 'mainFrame') ctx.stopPage(details, harm === 'scam' ? 2002 : 2003); else ctx.countBlocked(details);
      return cb({ cancel: true });
    }
    const adblockOn = ctx.settings.adblock && !blockingPausedFor(details);
    if (adblockOn && ctx.isBlockedHost(url.hostname)) { ctx.countBlocked(details); return cb({ cancel: true }); }

    // Tracking tags in links (fbclid, gclid, ...) are taken off before the page opens, as Brave does
    if (adblockOn && (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') && url.search) {
      let changed = false;
      for (const k of [...url.searchParams.keys()]) if (ctx.TRACKING_PARAMS.has(k)) { url.searchParams.delete(k); changed = true; }
      if (changed) return cb({ redirectURL: url.toString() });
    }

    // A link that goes past a click counter (Facebook, Instagram, shops' partner links) goes straight to its page
    if (adblockOn && details.resourceType === 'mainFrame') { const to = ctx.skipsTo(details, url); if (to) { ctx.countBlocked(details); return cb({ redirectURL: to }); } }

    const upgrade = () => {
      if (url.protocol === 'http:' && ctx.settings.httpsOnly !== false && !ctx.localAddress(url.hostname) && !ctx.httpAllowed.has(url.hostname.toLowerCase())) {
        const from = url.toString();
        url.protocol = 'https:';
        // a page that only exists on http gets a "Continue to the insecure site" choice, not a dead end
        if (details.resourceType === 'mainFrame') ctx.httpsUpgraded.set(details.webContentsId, { https: url.toString(), http: from });
        return cb({ redirectURL: url.toString() });
      }
      return cb(ctx.extensions && ses === session.fromPartition(ctx.PARTITION) ? ctx.extensions.decide(details) : {}); // extensions only run in the ordinary space
    };

    if (adblockOn && ctx.blocker && ctx.strictAdPage(details)) {
      ctx.stopPage(details, 2001);
      return cb({ cancel: true });
    }
    const byLists = () => {
      const answer = adblockOn && ctx.blocker ? ctx.judge(details) : null;
      if (!answer) return upgrade();
      ctx.countBlocked(details); cb(answer);
    };
    if (adblockOn && ctx.blocker && maybeCloaked(details, url)) {
      // waits at most a moment for the answer: a slow lookup never holds the page up
      return Promise.race([cloakedTracker(details, url).catch(() => false), new Promise((r) => setTimeout(() => r(false), 350))]).then((cloaked) => {
        if (cloaked) { ctx.countBlocked(details); return cb({ cancel: true }); }
        byLists();
      });
    }
    byLists();
  }

  // Third-party cookies: never sent, never stored
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    if (details.resourceType === 'mainFrame' && details.method === 'POST') { const f = ctx.sentForms.get(details.webContentsId); if (f) f.type = details.requestHeaders['Content-Type'] || ''; }
    // Links can report your click to someone else on the side (<a ping>). Nothing on a page needs that.
    if (ctx.settings.adblock && details.resourceType === 'ping' && 'Ping-To' in details.requestHeaders) { ctx.countBlocked(details); return cb({ cancel: true }); }
    let headers = null;
    if (ctx.settings.blockThirdPartyCookies && ctx.isThirdParty(details)) {
      headers = { ...details.requestHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'cookie') delete headers[k];
    }
    // Every request names the browser the way Google Chrome does (the engine's own hints only say "Chromium")
    const chromeHints = ctx.settings.googleIdentity !== 'firefox' || !isGoogleSignIn(details.url);
    if (chromeHints && /^https:/i.test(details.url)) {
      // A real Chrome sends these three on every secure request; Sultan's engine leaves them out when the
      // browser name is customised, which is itself a sign of an unusual browser. So they are always set.
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'sec-ch-ua' || l === 'sec-ch-ua-mobile' || l === 'sec-ch-ua-platform') delete headers[k];
        else if (l === 'sec-ch-ua-full-version-list') headers[k] = chromeBrandHeader(true);
      }
      headers['sec-ch-ua'] = chromeBrandHeader(false);
      headers['sec-ch-ua-mobile'] = '?0';
      headers['sec-ch-ua-platform'] = CHROME_PLATFORM;
    }
    // Optional: on Google sign-in, every request there says Firefox, and leaves out the Chrome-only hints
    if (!chromeHints) {
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'user-agent' || l.startsWith('sec-ch-ua')) delete headers[k];
      }
      headers['User-Agent'] = firefoxUserAgent();
    }
    cb(headers ? { requestHeaders: headers } : {});
  });

  ses.webRequest.onHeadersReceived((details, cb) => {
    let headers = null;
    if (ctx.settings.blockThirdPartyCookies && ctx.isThirdParty(details)) {
      headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'set-cookie') delete headers[k];
    }
    // Some lists stop a site's ads by telling the page what it may load. It comes on top of what the site itself says.
    const policy = ctx.settings.adblock && ctx.blocker && !blockingPausedFor(details) ? ctx.extraPolicy(details) : '';
    if (policy) {
      headers = headers || { ...details.responseHeaders };
      const name = Object.keys(headers).find((k) => k.toLowerCase() === 'content-security-policy') || 'Content-Security-Policy';
      headers[name] = [...(headers[name] || []), policy];
    }
    cb(headers ? { responseHeaders: headers } : {});
  });

  // Download guard: block programs and scripts (the usual "update your player" malware)
  ses.on('will-download', (_e, item, from) => {
    const url = item.getURL(), at = wanted.findIndex((w) => w.ses === ses && !from && (w.url === url || (w.url.startsWith('data:') && /^(data:|$)/.test(url)))), by = at < 0 ? null : wanted.splice(at, 1)[0];
    const name = by?.name || item.getFilename();
    // A download link that opened a new tab: nothing will ever show there, so the tab goes again
    const own = from && !from.isDestroyed() ? from.getURL() : '', empty = !own || own === 'about:blank';
    const page = empty && from ? ctx.cameFrom.get(from.id) || '' : own;
    if (from && empty && from.getType() === 'webview' && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('tab-was-download', from.id);
    if (ctx.settings.downloadGuard && ctx.RISKY_EXT.has(path.extname(name).toLowerCase()) && !ctx.keptPrograms.has(url)) {
      item.cancel();
      // You decide. After a no, the same tab only gets to ask again when you click something.
      if (from && !from.isDestroyed() && ctx.mode === 'real' && (ctx.recentGesture(from) || !ctx.refusedPrograms.has(from.id))) {
        ctx.refusedPrograms.add(from.id);
        const id = from.id;
        ctx.asks.keepProgram(page, name).then((yes) => { if (!yes || ctx.mode !== 'real') return; ctx.refusedPrograms.delete(id); ctx.keptPrograms.add(url); ctx.downloadFrom(from, url, page, ses); });
      } else ctx.notify('Blocked risky download: ' + name);
      by?.tell({ refused: true });
      return;
    }
    // Tests set SULTAN_DOWNLOAD_DIR to skip the Save dialog (it can't be driven automatically)
    if (process.env.SULTAN_DOWNLOAD_DIR) item.setSavePath(path.join(process.env.SULTAN_DOWNLOAD_DIR, name));
    else if (ctx.mainWin) ctx.downloadLocations.apply(ctx.mainWin, item, name);
    const id = ++ctx.downloadSeq;
    ctx.downloads.set(id, item);
    ctx.spaces.noteDownload(id, ses);
    const started = Date.now();
    let told = {};
    by?.tell({ id, name, cancel: () => item.cancel() });
    const send = (more) => { told = { ...told, ...more }; by?.tell(told); if (ctx.mainWin && !ctx.mainWin.isDestroyed() && ctx.downloads.has(id)) ctx.mainWin.webContents.send('download', told); };
    downloadNews.set(id, () => send());
    const report = (state, result) => {
      if (!ctx.downloads.has(id) && !ctx.awayDownloads.has(id)) return;
      send({
        check: result?.check || '',
        canOpenAfter: !result && ctx.mode === 'real' && downloadActions.eligibleImage(item),
        openAfter: !result && downloadActions.requested(item),
        id, started, retryable: !!result?.retry, speed: item.getCurrentBytesPerSecond(),
        name: by ? name : item.getFilename(), state: result ? state : 'progressing', paused: result ? false : downloadActions.progressPaused(item, state), // (also when the connection broke and it can go on)
        received: item.getReceivedBytes(), total: item.getTotalBytes(), path: item.getSavePath() ? path.basename(item.getSavePath()) : '',
      });
    };
    report('progressing');
    item.on('updated', (_e, state) => { report(state); taskbarProgress(); });
    item.once('done', (_e, state) => {
      const list = [ctx.downloads, ctx.awayDownloads].find((l) => l.get(id) === item); // away: Sultan is locked
      if (!list) return;
      const result = downloadActions.finished(item, state);
      state = result.getState(); // a file that is not whole is no finished download, whatever the engine says
      const checked = state === 'completed' && ctx.settings.virusCheck ? virusCheck.check(result.getSavePath()) : null;
      if (state === 'completed' && ctx.settings.virusCheck) result.check = checked ? 'checking' : 'unchecked'; // no Defender on this PC: say so instead of staying silent
      list.set(id, result);
      report(state, result);
      taskbarProgress();
      const owner = ctx.mainWin;
      const current = () => !!owner && owner === ctx.mainWin && !owner.isDestroyed() &&
        ctx.mode === 'real' && !ctx.bossActive && ctx.downloads.get(id) === result;
      downloadActions.openCompletedImage(item, state, current, async file => (checked && await checked === 'threat') || !current() ? '' : shell.openPath(file))
        .catch(() => { if (current()) ctx.notify(ctx.T('Not available.')); });
      if (checked) checked.then((answer) => {
        result.check = answer;
        if (ctx.downloads.get(id) !== result && ctx.awayDownloads.get(id) !== result) return; // locked or removed from the list meanwhile
        send({ check: answer });
        if (answer === 'threat' && ctx.downloads.has(id)) ctx.notify(ctx.T('Microsoft Defender found a threat') + ': ' + name);
      });
      if (list === ctx.awayDownloads) return; // nobody who may know is there
      if (state === 'completed') ctx.notify('Saved: ' + name);
      else if (state === 'interrupted') ctx.notify('Download failed: ' + name);
    });
  });
}

// A file an extension saves (extension-downloads.js): the same way as every other download, under the name it gave
const wanted = []; // { ses, url, name, tell }
function saveFor(ses, url, name, tell) {
  const entry = { ses, url, name, tell };
  wanted.push(entry);
  setTimeout(() => { const at = wanted.indexOf(entry); if (at >= 0) wanted.splice(at, 1); }, 15000);
  ses.downloadURL(url);
}

// You are back: what went on while Sultan was locked is in the list again, finished or not
const downloadNews = new Map(); // id -> tells the window how that download stands
function downloadsBack() {
  for (const [id, d] of ctx.awayDownloads) { ctx.downloads.set(id, d); downloadNews.get(id)?.(); }
  ctx.awayDownloads.clear();
  for (const id of downloadNews.keys()) if (!ctx.downloads.has(id)) downloadNews.delete(id);
}
// Sultan's button in the taskbar fills up while something downloads
function taskbarProgress() {
  if (!ctx.mainWin || ctx.mainWin.isDestroyed()) return;
  let got = 0, all = 0;
  for (const d of ctx.downloads.values()) if (typeof d.getState === 'function' && d.getState() === 'progressing' && d.getTotalBytes() > 0) { got += d.getReceivedBytes(); all += d.getTotalBytes(); }
  try { ctx.mainWin.setProgressBar(all ? Math.min(1, got / all) : -1); } catch { /* no taskbar right now */ }
}

return { pageOf, dnsLookup, applyDns, download, downloadsBack, saveFor, blockingPausedFor, firefoxUserAgent, isGoogleSignIn, matchUserAgent, setupSession };
};
