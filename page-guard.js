// What a page may do with its tab: the redirect guard, pop-ups and sign-in windows.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session, webContents } = require('electron');
const path = require('path');
const crypto = require('crypto');
const ownPage = require('./own-page');
const START_PAGES = ['start.html', 'start-decoy.html'];

module.exports = (ctx) => {
/* ====================== per-page protections ====================== */

/* ====================== redirect guard ====================== */

// What you just clicked (links) or submitted (forms), per tab, for a few seconds.
// A page may only take you to another site, or open one in a new tab, if it matches one of these.
const navIntents = new Map(); // webContents id -> [{ site, at }]
const INTENT_MS = 4000;

function addIntent(wc, url) {
  try {
    const site = ctx.siteOf(url);
    const list = (navIntents.get(wc.id) || []).filter((x) => Date.now() - x.at < INTENT_MS);
    list.push({ site, at: Date.now() });
    navIntents.set(wc.id, list.slice(-8));
  } catch { /* not a URL */ }
}
function hasIntent(wc, url) {
  try {
    const site = ctx.siteOf(url);
    return (navIntents.get(wc.id) || []).some((x) => x.site === site && Date.now() - x.at < INTENT_MS);
  } catch { return false; }
}

/* ---------- "Sign in with Google" and similar: sign-in windows are allowed ---------- */
// These pages only ever ask you to log in. They open as a small popup window that must stay
// linked to the site that opened it, or the site never learns that you signed in.
const SIGNIN_HOSTS = ['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com', 'account.live.com'];
const SIGNIN_PATHS = [
  [/(^|\.)facebook\.com$/, /\/dialog\/oauth/],
  [/^(www\.)?discord\.com$/, /^\/(api\/)?oauth2\//],
  [/^(www\.|api\.)?(x|twitter)\.com$/, /^\/(i\/)?oauth/],
  [/^github\.com$/, /^\/login(\/oauth)?/],
  // Paying: these open a small window from a shop and report back to it
  [/(^|\.)(paypal\.com|klarna\.com|klarna\.net|sofort\.com|giropay\.de|paydirekt\.de|wero-wallet\.eu|twint\.ch|mollie\.com|adyen\.com|stripe\.com|stripe\.network|afterpay\.com|clearpay\.co\.uk|affirm\.com|trustly\.com|trustly\.one|shop\.app|squareup\.com|braintreegateway\.com|cardinalcommerce\.com|sumup\.com|revolut\.com)$/, /^\//],
  [/^(pay|payments|wallet)\.(google|amazon|apple)\.(com|[a-z]{2}|com?\.[a-z]{2})$/, /^\//],
];
const isSignInHost = (host) => SIGNIN_HOSTS.includes(host.toLowerCase());
// Any other sign-in: hosts that companies and email providers use for it, and the standard OAuth and SAML requests
const SIGNIN_NAMES = /^(login|signin|sign-in|auth|sso|idp|account|accounts|passport|oauth|identity)\.|\.(okta|auth0|onelogin|b2clogin|amazoncognito)\.com$/;
function isSignIn(u) {
  try {
    const { protocol, hostname, pathname, searchParams } = new URL(u);
    if (protocol !== 'https:') return false;
    const host = hostname.toLowerCase();
    if (SIGNIN_HOSTS.includes(host)) return true;
    if (ctx.siteKind(u) || ctx.isPopupAd(u, '')) return false; // an ad that only dresses up as one
    if (SIGNIN_NAMES.test(host) || (searchParams.has('client_id') && (searchParams.has('redirect_uri') || searchParams.has('response_type'))) || searchParams.has('SAMLRequest')) return true;
    if (/^(www\.)?amazon\./.test(host) && pathname.startsWith('/ap/')) return true;
    return SIGNIN_PATHS.some(([h, p]) => h.test(host) && p.test(pathname));
  } catch { return false; }
}
const trail = require('./click-trail')(ctx);
const signInWins = new Set();
function closeSignInWindows() {
  for (const w of signInWins) { try { if (!w.isDestroyed()) w.destroy(); } catch { /* gone */ } }
  signInWins.clear();
}

// Pure decision (easy to test): should a page-made navigation from `from` to `to` be stopped?
// A download button often fetches its file from another address by script: right after a click on it, that is no redirect
const FILE = /\.(?:pdf|zip|rar|7z|gz|bz2|xz|tar|iso|img|exe|msi|msix|apk|dmg|docx?|xlsx?|pptx?|od[tsp]|rtf|csv|txt|epub|mobi|torrent|srt|vtt|mp3|m4a|wav|flac|ogg|mp4|m4v|mkv|webm|mov|avi|jpe?g|png|gif|webp)$/i;
const isFile = (url) => { try { return FILE.test(new URL(url).pathname); } catch { return false; } };
function redirectBlocked({ from, to, intended, enabled }) {
  if (!enabled || intended) return false;
  // Going to a sign-in page, and the sign-in page sending you back to the site, are never hijacks
  if (isSignIn(to) || isSignIn(from)) return false;
  if (!/^https?:/i.test(String(from)) || !/^https?:/i.test(String(to))) return false; // our own pages, about:blank etc.
  return !ctx.sameSite(from, to);
}

const boundedAddress = (url) => typeof url === 'string' && url.length > 0 && url.length <= 2 * 1024 * 1024;
const validContentsId = (id) => Number.isSafeInteger(id) && id > 0 && id <= 0x7fffffff;
// The page script reports clicks and form submits synchronously, so they always arrive before the navigation
ipcMain.on('nav-intent', (e, url, link) => {
  // The page waits for this answer, so it must always be sent, whatever happens
  e.returnValue = false;
  try {
    if (e.sender.getType() !== 'webview' || !boundedAddress(url) || typeof link !== 'boolean') return;
    if (!['http:', 'https:'].includes(new URL(url).protocol)) return;
    addIntent(e.sender, url);
    if (link) lastLinks.set(e.sender.id, { url, at: Date.now() });
    e.returnValue = true;
  } catch { /* closing or invalid address */ }
});

// One click or key press lets a page open one pop-up, for a few seconds (as in Chrome). Sultan's page script
// reports it from every frame, so a site can't open windows by itself or several at once.
const GESTURE_MS = 5000;
const gestures = new Map(); // tab id -> { at, used }
ipcMain.on('nav-gesture', (e, picture, button) => {
  e.returnValue = false;
  try {
    if (e.sender.isDestroyed() || typeof picture !== 'boolean' || typeof button !== 'boolean') return;
    gestures.set(e.sender.id, { at: Date.now(), used: false, picture, button });
    e.returnValue = true;
  } catch { /* closing */ }
});
const lastLink = (wc) => { const l = lastLinks.get(wc.id); return l && Date.now() - l.at < 2000 ? l.url : ''; };
const lastLinks = new Map(); // tab id -> the link you clicked last
const recentGesture = (wc) => { const g = gestures.get(wc.id); return !!g && Date.now() - g.at < GESTURE_MS; };
function takeGesture(wc) {
  if (!recentGesture(wc) || gestures.get(wc.id).used) return false;
  gestures.get(wc.id).used = true;
  return true;
}
// Reloading a page that answers a form means sending the form again. The engine would want to ask, has no way to, and
// does nothing at all. So the last form of each tab is remembered, in memory, as long as its answer is on screen.
const sentForms = new Map(), shownForms = new Map(); // tab id -> { url, data, type }
function noteForm({ webContentsId: id, method, url, uploadData }) {
  if (method !== 'POST') return sentForms.delete(id);
  const data = (uploadData || []).map((d) => (d.file ? { type: 'file', filePath: d.file, offset: 0, length: -1, modificationTime: 0 } : { type: 'rawData', bytes: d.bytes }));
  sentForms.set(id, { url, data, type: '' });
}
ipcMain.handle('tab:form-reload', async (e, wcId) => { // true: this page came from a form, and the question has been put
  const wc = ctx.fromUI(e) && validContentsId(wcId) && webContents.fromId(wcId), form = wc && shownForms.get(wc.id);
  if (!form) return false;
  if (await asks.sendAgain(wc) && !wc.isDestroyed() && shownForms.get(wc.id) === form) wc.loadURL(form.url, { postData: form.data, extraHeaders: form.type ? 'Content-Type: ' + form.type : '' }).catch(() => {});
  return true;
});
// A form that answers in a new tab (invoices, tickets): what was filled in is sent once that tab exists
const formPosts = new Map();
ipcMain.on('tab:send-form', (e, form, wcId) => {
  if (!ctx.fromUI(e) || !validContentsId(wcId) || typeof form !== 'string' || form.length !== 36) return;
  const wc = webContents.fromId(wcId), post = formPosts.get(form);
  if (!wc || !post || wc.getType() !== 'webview') return;
  formPosts.delete(form);
  const { contentType, boundary, data } = post.postBody;
  wc.once('did-navigate', () => { const nav = wc.navigationHistory; if (nav.length() > 1 && nav.getEntryAtIndex(0).url === 'about:blank') nav.removeEntryAtIndex(0); });
  wc.loadURL(post.url, { postData: data, httpReferrer: post.referrer, extraHeaders: 'Content-Type: ' + contentType + (boundary ? '; boundary=' + boundary : '') }).catch(() => {});
});
// Addresses pages opened in a new tab without a link you clicked: these tabs may not be passed on to another site
const scriptTabs = new Map(); // address -> { at }
const OPENED_TAB_MS = 15000;

// Calls (Meet, Discord, WhatsApp) need direct connections. They may use the way every site already sees you, but learn
// no address of your home network; where Windows goes through a proxy, nothing goes past it.
function callConnections(wc) {
  const strict = 'disable_non_proxied_udp';
  const set = async () => {
    let direct = false;
    try { direct = (await wc.session.resolveProxy(/^https?:/.test(wc.getURL()) ? wc.getURL() : 'https://example.com')).trim() === 'DIRECT'; } catch { /* unknown: stay strict */ }
    if (!wc.isDestroyed()) wc.setWebRTCIPHandlingPolicy(direct ? 'default_public_interface_only' : strict);
  };
  wc.setWebRTCIPHandlingPolicy(strict);
  set();
  wc.on('did-navigate', set);
}

const asks = require('./page-asks.js')({ app, win: () => ctx.mainWin, fromUI: (e) => ctx.fromUI(e), recentGesture, lastLink, sameSite: ctx.sameSite, isLocal: ctx.localAddress, T: (text) => ctx.T(text), notify: ctx.notify });
// What was stopped last, and on which page: if you open it after all, Sultan has learned something about that page
let lastStop = null;
const stopped = (from, to) => { lastStop = { from, to }; };
ipcMain.on('guard:opened', (e, url) => { if (ctx.fromUI(e) && boundedAddress(url) && lastStop && lastStop.to === url && ctx.siteKind(url) !== 'scam') { trail.learn(lastStop.from, url); lastStop = null; } });
const plainPages = new WeakSet(); // their pages are protected like those in tabs
const isPage = (wc) => wc.getType() === 'webview' || plainPages.has(wc);
let plainWindow = false; // the window being created now is an ordinary one, not a sign-in
// There is no address bar in these windows, so the title says which site it is. Asked of the page that is really there: whoever
// opened the window can write into it, whatever address it was opened for
function nameSite(win, opener) {
  const wc = win.webContents, hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
  const name = () => { let origin = ''; try { origin = wc.mainFrame.origin; } catch { return; /* closing */ } if (!win.isDestroyed()) win.setTitle([hostOf(origin) || hostOf(opener), wc.getTitle()].filter(Boolean).join(' \u2013 ')); };
  win.on('page-title-updated', (e) => { e.preventDefault(); name(); });
  for (const event of ['did-navigate', 'dom-ready']) wc.on(event, name);
  name();
}

function watchPlainWindow(win, opener) {
  signInWins.add(win);
  plainPages.add(win.webContents);
  win.once('closed', () => signInWins.delete(win));
  try { win.setContentProtection(!!ctx.settings.captureProtection); win.removeMenu(); } catch { /* closing */ }
  const wc = win.webContents;
  callConnections(wc);
  asks.watchTab(wc);
  nameSite(win, opener);
  wc.on('context-menu', (_e, params) => ctx.showPageMenu(wc, params));
  wc.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && (input.control || input.meta) && input.key.toLowerCase() === 'w') { e.preventDefault(); win.close(); } });
  // The usual trick is to open an empty window and send it to an ad: such a window may not leave the site by itself
  const guard = (e) => {
    if (e.isMainFrame === false) return;
    const at = /^https?:/.test(wc.getURL()) ? wc.getURL() : opener;
    if (e.url.startsWith('file:')) return e.preventDefault();
    if ((ctx.settings.blockHarmful === false || !(ctx.siteKind(e.url) === 'scam' || ctx.adultAd(at, e.url))) && !ctx.isPopupAd(e.url, at)
      && (recentGesture(wc) || !redirectBlocked({ from: at, to: e.url, intended: false, enabled: ctx.settings.redirectGuard }))) return;
    e.preventDefault();
    if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('popup-blocked', e.url, 0,
      ctx.siteKind(e.url) !== 'scam' && !ctx.adultAd(at, e.url) && !ctx.isPopupAd(e.url, at) ? { source: at, repeatable: true } : undefined);
    if (!/^https?:/.test(wc.getURL())) setImmediate(() => { if (!win.isDestroyed()) win.destroy(); });
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) && takeGesture(wc) && !ctx.isPopupAd(url, wc.getURL()) && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('open-tab', url); return { action: 'deny' }; });
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.once('destroyed', () => { navIntents.delete(contents.id); gestures.delete(contents.id); ctx.cameFrom.delete(contents.id); lastLinks.delete(contents.id); trail.gone(contents.id); });
  asks.watchTab(contents);
  // Where the current page load began, when nobody asked for it to leave the site (null = you did)
  let guarded = null, opened = false;
  contents.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    const opener = ctx.tabOpeners.get(e.url);
    ctx.tabOpeners.delete(e.url);
    const from = opener && Date.now() - opener.at < OPENED_TAB_MS ? opener.from : '';
    ctx.cameFrom.set(contents.id, from); // will-navigate comes after this
    trail.starts(contents.id, opener && opener.asked ? from : '');
  });
  contents.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument || !scriptTabs.has(e.url)) return;
    if (Date.now() - scriptTabs.get(e.url).at < OPENED_TAB_MS) { guarded = e.url; opened = true; }
    scriptTabs.delete(e.url);
  });
  contents.on('did-navigate', () => { guarded = null; opened = false; trail.arrives(contents.id); });
  let step = ''; // the page you clicked on, when the navigation now is only the next step of that click
  contents.on('will-navigate', (e) => {
    if (e.isMainFrame === false) return;
    const at = contents.getURL(), wanted = hasIntent(contents, e.url) || recentGesture(contents);
    // (the click has to be on this page: one that brought you here a second ago says nothing about where it goes next)
    step = trail.leads(contents.id, at, hasIntent(contents, e.url) || (recentGesture(contents) && gestures.get(contents.id).at > trail.since(contents.id)));
    ctx.cameFrom.set(contents.id, step || at);
    guarded = wanted || step ? null : e.url; opened = false;
  });
  // Sultan's own addresses (sultan-video: and the like) are no place for a site, neither in a frame nor by a redirect
  for (const event of ['will-frame-navigate', 'will-redirect']) contents.on(event, (e) => { if (/^sultan-/i.test(e.url) && /^https?:/i.test(contents.getURL())) e.preventDefault(); });
  contents.on('will-redirect', (e) => {
    if (!e.isMainFrame || !guarded || !redirectBlocked({ from: guarded, to: e.url, intended: hasIntent(contents, e.url), enabled: ctx.settings.redirectGuard })) return;
    e.preventDefault();
    stopped(ctx.cameFrom.get(contents.id) || contents.getURL(), e.url);
    if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send(opened ? 'popup-blocked' : 'redirect-blocked', e.url, opened ? contents.id : 0, { source: ctx.cameFrom.get(contents.id) || contents.getURL(), repeatable: true });
    guarded = null; opened = false; trail.stopped(contents.id);
  });

  callConnections(contents);
  ctx.watchMedia(contents);

  contents.once('dom-ready', () => ctx.throttleContents(contents));
  contents.on('dom-ready', () => { if (ctx.mode === 'real') ctx.applyUserHides(contents); ctx.filterKeys.delete(contents.id); ctx.applyPageFilter(contents); });
  contents.once('destroyed', () => ctx.filterKeys.delete(contents.id));
  contents.on('context-menu', (_e, params) => ctx.showPageMenu(contents, params));
  contents.on('before-input-event', (e, input) => ctx.pageKeyHandler(contents, e, input));
  contents.on('zoom-changed', (_e, way) => { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('wheel-zoom', contents.id, way === 'in' ? 1 : -1); }); // Ctrl and the mouse wheel
  // Esc stops a page that is still loading; the page gets the key as well
  contents.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && contents.isLoadingMainFrame()) contents.stop(); });

  // Popups: new tabs are allowed on the same site, or to a site you just clicked a link to
  contents.setWindowOpenHandler(({ url, disposition, features, referrer, postBody }) => {
    if (ctx.settings.blockHarmful !== false && (ctx.siteKind(url) === 'scam' || ctx.adultAd(contents.getURL(), url))) {
      ctx.countBlocked({ webContentsId: contents.id, resourceType: 'popup', url });
      if (ctx.siteKind(url) !== 'scam') stopped(contents.getURL(), url);
      if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('popup-blocked', url);
      return { action: 'deny' };
    }
    const link = hasIntent(contents, url), picture = !!gestures.get(contents.id)?.picture;
    const allowed = takeGesture(contents) || link; // a clicked link uses up the click too
    const known = allowed && trail.maySendAway(contents.getURL()); // you opened such a page from here before
    if (isSignIn(url) && allowed && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520, height: 680, parent: ctx.mainWin, modal: false, show: true,
          autoHideMenuBar: true, backgroundColor: '#ffffff', icon: ctx.iconNow(),
          title: 'Sign in',
          webPreferences: { session: contents.session, preload: path.join(__dirname, 'signin-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
        },
      };
    }
    // A pop-up ad on the lists stays shut, even after a real click (Brave and uBlock do the same)
    if (ctx.isPopupAd(url, contents.getURL()) && !ctx.blockingPausedFor({ resourceType: 'popup', webContents: contents })) { ctx.countBlocked({ webContentsId: contents.id, resourceType: 'popup', url }); return { action: 'deny' }; }
    // On some sites, say the lists, every tab that opens is an ad: often a see-through link over the player. It may be what you
    // wanted all the same, so you can open it, and from then on this site may do that.
    if (!known && ctx.popupKind(url, contents.getURL()) === 'site' && !ctx.blockingPausedFor({ resourceType: 'popup', webContents: contents })) {
      ctx.countBlocked({ webContentsId: contents.id, resourceType: 'popup', url });
      stopped(contents.getURL(), url);
      if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('popup-blocked', url, 0, { source: contents.getURL(), repeatable: true });
      return { action: 'deny' };
    }
    // Pages that keep working with the window they opened (an invoice written into it, a chat, a payment step) get a
    // real one. Everything else opens as a tab.
    const own = /^(about:blank|blob:|$)/.test(url);
    if (allowed && !link && ctx.mainWin && !ctx.mainWin.isDestroyed() && (own || (disposition === 'new-window' && ctx.sameSite(contents.getURL(), url)))) {
      const size = (name, d, min, max) => Math.min(max, Math.max(min, Number((new RegExp('(?:^|,)\\s*' + name + '\\s*=\\s*(\\d+)').exec(features || '') || [])[1]) || d));
      plainWindow = true;
      return { action: 'allow', overrideBrowserWindowOptions: { width: size('width', 1000, 320, 1600), height: size('height', 720, 240, 1100), parent: ctx.mainWin, modal: false, show: true, autoHideMenuBar: true, backgroundColor: '#ffffff', icon: ctx.iconNow(),
        webPreferences: { session: contents.session, preload: path.join(__dirname, 'guest-preload.js'), nodeIntegrationInSubFrames: true, sandbox: true, contextIsolation: true, nodeIntegration: false, plugins: true, spellcheck: false } } };
    }
    if (ctx.mainWin && !ctx.mainWin.isDestroyed()) {
      if (link || known || (allowed && ctx.sameSite(contents.getURL(), url))) {
        // A click on a picture (a video's thumbnail) that is no link means what it opens, wherever that leads
        const asked = link || known || picture;
        const href = new URL(url).href, opener = { from: contents.getURL(), at: Date.now(), asked };
        ctx.tabOpeners.set(href, opener);
        const script = !asked && ctx.settings.redirectGuard ? { at: Date.now() } : null;
        if (script) scriptTabs.set(href, script);
        // Both records use the same navigation window. A tab may never arrive;
        // expire just these records, not a newer popup of the same address.
        setTimeout(() => {
          if (ctx.tabOpeners.get(href) === opener) ctx.tabOpeners.delete(href);
          if (script && scriptTabs.get(href) === script) scriptTabs.delete(href);
        }, OPENED_TAB_MS).unref?.();
        const form = postBody ? crypto.randomUUID() : '';
        if (form) { formPosts.set(form, { url, postBody, referrer }); setTimeout(() => formPosts.delete(form), 30000); }
        ctx.mainWin.webContents.send('open-tab-behind', url, contents.id, { form, referrer: (referrer && referrer.url) || '', space: ctx.spaces.idOf(contents.session) }); // you stay on the page you were reading
      }
      else { stopped(contents.getURL(), url); ctx.mainWin.webContents.send('popup-blocked', url, 0, { source: contents.getURL(), repeatable: true }); }
    }
    return { action: 'deny' };
  });

  contents.on('did-navigate', () => ctx.tidyHistory(contents));
  contents.on('did-navigate', () => { const f = sentForms.get(contents.id); sentForms.delete(contents.id); if (f) shownForms.set(contents.id, f); else shownForms.delete(contents.id); });
  contents.once('destroyed', () => { sentForms.delete(contents.id); shownForms.delete(contents.id); });
  contents.on('did-start-navigation', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) ctx.matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });
  contents.on('will-redirect', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) ctx.matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });

  // A page whose script is stuck: tell the window so it can offer "Wait" or "Reload page"
  contents.on('unresponsive', () => { if (!asks.talking(contents) && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('tab-hung', contents.id, true); });
  contents.on('responsive', () => { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('tab-hung', contents.id, false); });

  contents.on('did-create-window', (win) => {
    if (plainWindow) { plainWindow = false; watchPlainWindow(win, contents.getURL()); return; }
    signInWins.add(win);
    win.once('closed', () => signInWins.delete(win));
    try { win.setContentProtection(!!ctx.settings.captureProtection); } catch { /* ignore */ }
    try { win.removeMenu(); } catch { /* ignore */ }
    const wc = win.webContents;
    nameSite(win, contents.getURL());
    callConnections(wc);
    ctx.matchUserAgent(wc, wc.getURL());
    wc.on('did-start-navigation', (ev) => { if (ev && ev.isMainFrame) ctx.matchUserAgent(wc, ev.url); });
    wc.on('will-redirect', (ev) => { if (ev && ev.isMainFrame) ctx.matchUserAgent(wc, ev.url); });
    // The sign-in window can't open more windows or wander off to unrelated sites
    wc.setWindowOpenHandler(({ url }) => {
      if (isSignIn(url)) { setImmediate(() => { if (!win.isDestroyed()) wc.loadURL(url).catch(() => { /* cancelled or closed meanwhile */ }); }); }
      return { action: 'deny' };
    });
    wc.on('will-navigate', (ev) => { if (ev.url && !/^https:/i.test(ev.url) && !/^about:blank/.test(ev.url)) ev.preventDefault(); });
    // Leaving the sign-in pages: a site's own sign-in finish page closes itself within moments. If the
    // window instead stays on an ordinary page (e.g. Gmail after signing in to Google), that page
    // moves into a normal Sultan tab and the small window closes.
    let moveTimer = null;
    const checkMove = () => {
      clearTimeout(moveTimer);
      let url = '';
      try { url = wc.getURL(); } catch { return; }
      if (!/^https?:/i.test(url) || isSignIn(url)) return;
      moveTimer = setTimeout(() => {
        if (win.isDestroyed()) return;
        let now = '';
        try { now = wc.getURL(); } catch { return; }
        if (!/^https?:/i.test(now) || isSignIn(now)) return;
        if (ctx.mainWin && !ctx.mainWin.isDestroyed()) { ctx.mainWin.webContents.send('open-tab', now); ctx.mainWin.focus(); }
        win.destroy();
      }, 2500);
    };
    wc.on('did-navigate', checkMove);
    wc.on('did-navigate-in-page', checkMove);
    win.once('closed', () => clearTimeout(moveTimer));
  });

  contents.on('will-navigate', (e, legacyUrl) => {
    const url = (e && e.url) || legacyUrl;
    if (e && e.isMainFrame === false) return;
    // Pages can't send you to local files (except our own start pages)
    if ((url.startsWith('file:') && !START_PAGES.includes(ownPage(url))) || /^sultan-/i.test(url)) { e.preventDefault(); return; } // (sultan-video: and the like are Sultan's own)
    // Redirect guard: stop scripts and ads hijacking the tab to another site
    const at = contents.getURL(), link = hasIntent(contents, url), click = recentGesture(contents) && gestures.get(contents.id);
    // A click on a picture or a button you can see means where it leads, as long as the page used it for nothing else: opening
    // the video in a new tab and sending this one to an ad is the oldest trick
    const meant = !!click && !click.used && (click.picture || click.button);
    const fine = link || !!step && step !== at || (!!click && (meant || isFile(url) || trail.maySendAway(at)));
    if (meant && !link && !ctx.sameSite(at, url)) click.used = true;
    // An address on the pop-up lists stays an ad, whatever led to it (a link you clicked yourself aside)
    const ad = !link && ctx.settings.redirectGuard && /^https?:/i.test(at) && !ctx.sameSite(step || at, url) && !trail.maySendAway(step || at) && ctx.isPopupAd(url, step || at) && !ctx.blockingPausedFor({ resourceType: 'popup', webContents: contents });
    if (ad || redirectBlocked({ from: at, to: url, intended: fine, enabled: ctx.settings.redirectGuard })) {
      e.preventDefault(); trail.stopped(contents.id); stopped(at, url);
      if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('redirect-blocked', url, 0, { source: at, repeatable: true });
    }
  });
});

return { isPage, trail, navIntents, isSignInHost, isSignIn, signInWins, closeSignInWindows, redirectBlocked, recentGesture, sentForms, shownForms, noteForm, asks };
};
