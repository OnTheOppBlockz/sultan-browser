// Domain functions. The composition root supplies live references to shared state.
module.exports = function createNavigation(deps) {

function hiddenFor(url) {
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return []; const p = deps.videoPrefs[deps.siteKey(u.hostname)]; return p && Array.isArray(p.hide) ? p.hide : []; } catch { return []; }
}

function applyUserHides(contents) {
  const list = hiddenFor(contents.getURL());
  if (list.length) contents.insertCSS(list.join(',\n') + ' { display: none !important; }', { cssOrigin: 'user' }).catch(() => {});
}

async function hideElementAt(contents, x, y) {
  if (deps.mode !== 'real' || !deps.vaultKey) return;
  let host;
  try { host = new URL(contents.getURL()).hostname; } catch { return; }
  let res = null;
  try { res = await contents.executeJavaScriptInIsolatedWorld(1999, [{ code: deps.PICK_JS(x, y) }]); } catch { /* page gone */ }
  if (!res || !res.sel) { deps.notify(res && res.err === 'big' ? 'That\u2019s most of the page, so Sultan left it alone' : 'Nothing to hide there'); return; }
  const k = deps.siteKey(host);
  const cur = { ...(deps.videoPrefs[k] || {}) };
  const list = Array.isArray(cur.hide) ? cur.hide.slice() : [];
  if (!list.includes(res.sel)) list.push(res.sel);
  cur.hide = list.slice(-40);
  deps.videoPrefs[k] = cur;
  deps.saveVault();
  applyUserHides(contents);
  deps.notify('Hidden on ' + k + '. The shield menu can show it again.');
}

function showPageMenu(contents, params) {
  if (!deps.mainWin || deps.mainWin.isDestroyed()) return;
  const send = (channel, ...args) => { if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send(channel, ...args); };
  const nav = contents.navigationHistory;
  const canBack = nav ? nav.canGoBack() : contents.canGoBack();
  const canForward = nav ? nav.canGoForward() : contents.canGoForward();
  const sep = { type: 'separator' };
  const items = [];

  // spelling: suggestions for the word under the mouse
  if (params.isEditable && params.misspelledWord) {
    const sugg = (params.dictionarySuggestions || []).slice(0, 5);
    for (const w of sugg) items.push({ label: w, click: () => contents.replaceMisspelling(w) });
    if (!sugg.length) items.push({ label: 'No spelling suggestions', enabled: false });
    items.push({ label: 'Add to dictionary', click: () => { try { contents.session.addWordToSpellCheckerDictionary(params.misspelledWord); } catch { /* ignore */ } } });
    items.push(sep);
  }
  if (deps.isWebUrl(params.linkURL)) {
    items.push({ label: 'Open link in new tab', click: () => send('open-tab', params.linkURL) });
    items.push({ label: 'Save link to Watch later', click: () => deps.addWatchLater(params.linkURL, params.linkText || params.titleText) });
    items.push({ label: 'Copy link address', click: () => deps.clipboard.writeText(params.linkURL) });
    items.push(sep);
  }
  if (params.mediaType === 'image') {
    items.push({ label: 'Copy image', click: () => contents.copyImageAt(params.x, params.y) });
    if (deps.isWebUrl(params.srcURL)) items.push({ label: 'Copy image address', click: () => deps.clipboard.writeText(params.srcURL) });
    // Google Lens: sends the image's address to Google (only when you choose this)
    if (deps.isWebUrl(params.srcURL)) items.push({ label: 'Search image with Google Lens', click: () => send('open-tab', 'https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(params.srcURL)) });
    items.push(sep);
  }
  if (params.mediaType === 'video' || params.mediaType === 'audio') {
    if (deps.mode === 'real') items.push({ label: 'Save video\u2026', click: () => send('hotkey', 'save-video') });
    if (deps.isWebUrl(params.srcURL)) items.push({ label: 'Copy video address', click: () => deps.clipboard.writeText(params.srcURL) });
    items.push(sep);
  }
  if (params.isEditable) {
    items.push({ role: 'undo' }, { role: 'redo' }, sep, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
  } else if (params.selectionText) {
    const text = params.selectionText.trim();
    items.push({ role: 'copy' });
    items.push({
      label: 'Search ' + deps.engine().name + ' for \u201c' + (text.length > 30 ? text.slice(0, 30) + '\u2026' : text) + '\u201d',
      click: () => send('open-tab', deps.SultanSearch.url(deps.engine(), text)),
    });
  } else {
    items.push({ label: 'Save page to Watch later', enabled: deps.isWebUrl(contents.getURL()), click: () => deps.addWatchLater(contents.getURL(), contents.getTitle()) });
    items.push(sep);
    items.push({ label: 'Back', enabled: canBack, click: () => (nav ? nav.goBack() : contents.goBack()) });
    items.push({ label: 'Forward', enabled: canForward, click: () => (nav ? nav.goForward() : contents.goForward()) });
    items.push({ label: 'Reload', click: () => contents.reload() });
    items.push(sep, { role: 'selectAll' });
    if (deps.isWebUrl(contents.getURL())) {
      const tl = (deps.i18n.LANGUAGES.find((l) => l[0] === deps.translateTarget()) || [])[1] || deps.translateTarget();
      items.push(sep,
        { label: deps.T('Translate to') + ' ' + tl, click: () => send('hotkey', 'translate') },
        { label: 'Reader mode', click: () => send('hotkey', 'reader') },
        { label: 'Print\u2026', accelerator: 'CmdOrCtrl+P', click: () => send('hotkey', 'print') });
    }
  }
  if (deps.mode === 'real' && deps.isWebUrl(contents.getURL()) && !params.isEditable) {
    items.push(sep, { label: 'Hide this element (an ad that got through)', click: () => { hideElementAt(contents, params.x, params.y); } });
  }
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  deps.buildMenu(items).popup({ window: deps.mainWin });
}

function addIntent(wc, url) {
  try {
    const site = deps.siteOf(url);
    const list = (deps.navIntents.get(wc.id) || []).filter((x) => Date.now() - x.at < deps.INTENT_MS);
    list.push({ site, at: Date.now() });
    deps.navIntents.set(wc.id, list.slice(-8));
  } catch { /* not a URL */ }
}

function hasIntent(wc, url) {
  try {
    const site = deps.siteOf(url);
    return (deps.navIntents.get(wc.id) || []).some((x) => x.site === site && Date.now() - x.at < deps.INTENT_MS);
  } catch { return false; }
}

function isSignIn(u) {
  try {
    const { protocol, hostname, pathname } = new URL(u);
    if (protocol !== 'https:') return false;
    const host = hostname.toLowerCase();
    if (deps.SIGNIN_HOSTS.includes(host)) return true;
    return deps.SIGNIN_PATHS.some(([h, p]) => h.test(host) && p.test(pathname));
  } catch { return false; }
}

function closeSignInWindows() {
  for (const w of deps.signInWins) { try { if (!w.isDestroyed()) w.destroy(); } catch { /* gone */ } }
  deps.signInWins.clear();
}

// Pure decision (easy to test): should a page-made navigation from `from` to `to` be stopped?
function redirectBlocked({ from, to, intended, enabled }) {
  if (!enabled || intended) return false;
  // Going to a sign-in page, and the sign-in page sending you back to the site, are never hijacks
  if (isSignIn(to) || isSignIn(from)) return false;
  if (!/^https?:/i.test(String(from)) || !/^https?:/i.test(String(to))) return false; // our own pages, about:blank etc.
  return !deps.sameSite(from, to);
}

return { hiddenFor, applyUserHides, hideElementAt, showPageMenu, addIntent, hasIntent, isSignIn, closeSignInWindows, redirectBlocked };
};
