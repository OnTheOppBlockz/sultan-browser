// Domain functions. The composition root supplies live references to shared state.
module.exports = function createSession(deps) {

// Network limiter: caps download/upload speed for every open tab (via the browser's own throttling)
function throttleContents(wc) {
  try {
    if (wc.isDestroyed() || wc.getType() !== 'webview') return;
    if (!deps.settings.netLimit && !wc.debugger.isAttached()) return; // nothing to turn off
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
    const bytesPerSecond = deps.settings.netLimit ? (deps.settings.netLimit * 1000 * 1000) / 8 : -1;
    wc.debugger.sendCommand('Network.enable')
      .then(() => wc.debugger.sendCommand('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: bytesPerSecond, uploadThroughput: bytesPerSecond,
      }))
      .catch(() => { /* tab is closing */ });
  } catch { /* ignore */ }
}

function applyNetworkLimit() {
  for (const wc of deps.webContents.getAllWebContents()) throttleContents(wc);
}

function applyPageFilter(wc) {
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return;
  const url = wc.getURL();
  const old = deps.filterKeys.get(wc.id);
  if (old) { wc.removeInsertedCSS(old).catch(() => {}); deps.filterKeys.delete(wc.id); }
  const f = deps.PAGE_FILTERS[deps.settings.pageFilter] || '';
  if (!f || !/^https?:/.test(url)) return;
  wc.insertCSS('html { filter: ' + f + ' !important; }', { cssOrigin: 'user' }).then((key) => { if (!wc.isDestroyed()) deps.filterKeys.set(wc.id, key); }).catch(() => {});
}

function setupSession() {
  const ses = deps.session.fromPartition(deps.PARTITION);
  deps.app.userAgentFallback = deps.cleanUserAgent();
  ses.setUserAgent(deps.app.userAgentFallback);

  // Camera, mic, location and notifications: you're asked once per site, and your answer is kept
  // (encrypted, per site). Everything else that could identify or track you stays off.
  ses.setPermissionRequestHandler(deps.permissionRequest);
  ses.setPermissionCheckHandler(deps.permissionCheck);
  ses.setDevicePermissionHandler(() => false);

  ses.webRequest.onBeforeRequest((details, cb) => {
    let url;
    try { url = new URL(details.url); } catch { return cb({}); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return cb({});
    if (/\.m3u8$/i.test(url.pathname)) deps.noteStream(details.webContentsId, details.url);

    const adblockOn = deps.settings.adblock && !deps.blockingPausedFor(details);
    if (adblockOn && deps.isBlockedHost(url.hostname)) { deps.countBlocked(details); return cb({ cancel: true }); }

    // Tracking tags in links (fbclid, gclid, ...) are taken off before the page opens, as Brave does
    if (adblockOn && (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') && url.search) {
      let changed = false;
      for (const k of [...url.searchParams.keys()]) if (deps.TRACKING_PARAMS.has(k)) { url.searchParams.delete(k); changed = true; }
      if (changed) return cb({ redirectURL: url.toString() });
    }

    const upgrade = () => {
      if (url.protocol === 'http:' && deps.settings.httpsOnly !== false && !deps.localAddress(url.hostname) && !deps.httpAllowed.has(url.hostname.toLowerCase())) {
        const from = url.toString();
        url.protocol = 'https:';
        // a page that only exists on http gets a "Continue to the insecure site" choice, not a dead end
        if (details.resourceType === 'mainFrame') deps.httpsUpgraded.set(details.webContentsId, { https: url.toString(), http: from });
        return cb({ redirectURL: url.toString() });
      }
      return cb({});
    };

    if (adblockOn && deps.blocker && deps.strictAdPage(details)) {
      deps.strictBlocked.set(details.webContentsId, details.url);
      deps.countBlocked(details);
      // Chromium stops the navigation silently, so the tab is told to show the notice itself
      if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('ad-page-blocked', details.webContentsId, details.url);
      return cb({ cancel: true });
    }
    if (adblockOn && deps.blocker && deps.maybeCloaked(details, url)) {
      // waits at most a moment for the answer: a slow lookup never holds the page up
      return Promise.race([deps.cloakedTracker(details, url).catch(() => false), new Promise((r) => setTimeout(() => r(false), 350))]).then((cloaked) => {
        if (cloaked) { deps.countBlocked(details); return cb({ cancel: true }); }
        deps.blocker.onBeforeRequest(details, (result) => {
          if (result && result.cancel) deps.countBlocked(details);
          if (result && (result.cancel || result.redirectURL)) return cb(result);
          upgrade();
        });
      });
    }
    if (adblockOn && deps.blocker) {
      return deps.blocker.onBeforeRequest(details, (result) => {
        if (result && result.cancel) deps.countBlocked(details);
        if (result && (result.cancel || result.redirectURL)) return cb(result);
        upgrade();
      });
    }
    upgrade();
  });

  // Third-party cookies: never sent, never stored
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    let headers = null;
    if (deps.settings.blockThirdPartyCookies && deps.isThirdParty(details)) {
      headers = { ...details.requestHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'cookie') delete headers[k];
    }
    // Every request names the browser the way Google Chrome does (the engine's own hints only say "Chromium")
    const chromeHints = deps.settings.googleIdentity !== 'firefox' || !deps.isGoogleSignIn(details.url);
    if (chromeHints && /^https:/i.test(details.url)) {
      // A real Chrome sends these three on every secure request; Sultan's engine leaves them out when the
      // browser name is customised, which is itself a sign of an unusual browser. So they are always set.
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'sec-ch-ua' || l === 'sec-ch-ua-mobile' || l === 'sec-ch-ua-platform') delete headers[k];
        else if (l === 'sec-ch-ua-full-version-list') headers[k] = deps.chromeBrandHeader(true);
      }
      headers['sec-ch-ua'] = deps.chromeBrandHeader(false);
      headers['sec-ch-ua-mobile'] = '?0';
      headers['sec-ch-ua-platform'] = deps.CHROME_PLATFORM;
    }
    // Optional: on Google sign-in, every request there says Firefox, and leaves out the Chrome-only hints
    if (!chromeHints) {
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'user-agent' || l.startsWith('sec-ch-ua')) delete headers[k];
      }
      headers['User-Agent'] = deps.firefoxUserAgent();
    }
    cb(headers ? { requestHeaders: headers } : {});
  });

  ses.webRequest.onHeadersReceived((details, cb) => {
    // Playlists that don't end in .m3u8 still say what they are in their content type
    const type = Object.entries(details.responseHeaders || {}).find(([k]) => k.toLowerCase() === 'content-type');
    if (type && /mpegurl/i.test(String(type[1]))) deps.noteStream(details.webContentsId, details.url);
    if (deps.settings.blockThirdPartyCookies && deps.isThirdParty(details)) {
      const headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'set-cookie') delete headers[k];
      return cb({ responseHeaders: headers });
    }
    cb({});
  });

  deps.installDownloadListener(ses);
}

// Sites you chose to forget (shield menu > "Forget me on this site"): never kept, like Brave's "Forget me when I close this site"
function forgetSite(host) {
  const h = String(host || '').toLowerCase().replace(/^\./, '');
  for (let k = h; k; k = k.includes('.') ? k.slice(k.indexOf('.') + 1) : '') {
    const p = deps.videoPrefs[deps.siteKey(k)];
    if (p && p.forget) return true;
    if (!k.includes('.')) break;
  }
  return false;
}

async function keepSignIns() {
  if (deps.mode !== 'real' || !deps.vaultKey) return;
  deps.lastKeep = Date.now();
  if (!deps.settings.keepSignedIn) { if (deps.siteCookies.length || Object.keys(deps.siteStorage).length) { deps.siteCookies = []; deps.siteStorage = {}; deps.saveVault(); } return; }
  let list = [];
  try { list = await deps.session.fromPartition(deps.PARTITION).cookies.get({}); } catch { return; }
  const next = list.filter((c) => c && c.name && c.domain && String(c.value).length < 8192 && !forgetSite(c.domain)).slice(0, 4000).map((c) => ({
    name: c.name, value: c.value, domain: c.domain, hostOnly: !!c.hostOnly, path: c.path || '/', secure: !!c.secure,
    httpOnly: !!c.httpOnly, sameSite: c.sameSite || 'unspecified', ...(c.session || !c.expirationDate ? {} : { expirationDate: c.expirationDate }),
  }));
  if (!deps.vaultKey || deps.mode !== 'real') return; // locked meanwhile
  if (JSON.stringify(next) === JSON.stringify(deps.siteCookies)) return;
  deps.siteCookies = next;
  deps.saveVault();
}

async function restoreSignIns() {
  if (deps.mode !== 'real' || !deps.vaultKey || !deps.settings.keepSignedIn || !deps.siteCookies.length) return;
  const jar = deps.session.fromPartition(deps.PARTITION).cookies;
  const now = Date.now() / 1000;
  await Promise.all(deps.siteCookies.map(async (c) => {
    if (c.expirationDate && c.expirationDate < now) return;
    if (forgetSite(c.domain)) return;
    const host = String(c.domain).replace(/^\./, '');
    const details = { url: (c.secure ? 'https://' : 'http://') + host + (c.path || '/'), name: c.name, value: c.value, path: c.path || '/',
      secure: c.secure, httpOnly: c.httpOnly, sameSite: ['unspecified', 'no_restriction', 'lax', 'strict'].includes(c.sameSite) ? c.sameSite : 'unspecified' };
    if (!c.hostOnly) details.domain = c.domain;
    if (c.expirationDate) details.expirationDate = c.expirationDate;
    try { await jar.set(details); } catch { /* a cookie the engine won't take back is skipped */ }
  }));
}

function startKeepTimer() {
  clearInterval(deps.keepTimer);
  deps.keepTimer = setInterval(() => { keepSignIns().catch(() => {}); }, 2 * 60 * 1000);
  // a sign-in (or sign-out) is kept a few seconds after it happens, so even a crash or a power cut can't lose it
  if (!deps.cookieWatch) {
    deps.cookieWatch = true;
    deps.session.fromPartition(deps.PARTITION).cookies.on('changed', () => {
      if (deps.mode !== 'real' || !deps.vaultKey || !deps.settings.keepSignedIn) return;
      // a few seconds after the change, but not more often than every 30 seconds (sites change cookies constantly)
      if (deps.keepSoonTimer) return;
      const wait = Math.max(4000, deps.lastKeep + 30000 - Date.now());
      deps.keepSoonTimer = setTimeout(() => { deps.keepSoonTimer = null; keepSignIns().catch(() => {}); }, wait);
    });
  }
}

async function wipeSession() {
  const ses = deps.session.fromPartition(deps.PARTITION);
  try {
    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearAuthCache();
  } catch { /* ignore */ }
}

return { throttleContents, applyNetworkLimit, applyPageFilter, setupSession, forgetSite, keepSignIns, restoreSignIns, startKeepTimer, wipeSession };
};
