// The right-click menu of pages, and "Hide this element".
// main.js shares its state and helpers through ctx.
const { Menu, clipboard } = require('electron');
const i18n = require('./i18n-core.js');
const SultanSearch = require('./search-engines');

module.exports = (ctx) => {
/* ====================== right-click menus ====================== */

const isWebUrl = (u) => /^https?:\/\//i.test(String(u || ''));

// An address that opens the page at this very text (a "text fragment", which all newer browsers understand).
// Of a long selection only its first and last words are named.
function textLink(address, selected) {
  const words = String(selected).toWellFormed().replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let url; try { url = new URL(address); } catch { return ''; }
  if (!words.length || !/^https?:$/.test(url.protocol) || url.username || url.password) return '';
  const part = (list) => encodeURIComponent(list.join(' ')).replace(/-/g, '%2D');
  const text = words.length > 14 ? part(words.slice(0, 5)) + ',' + part(words.slice(-5)) : part(words);
  if (text.length > 1500) return '';
  const place = url.hash.replace(/:~:.*$/, ''); // (only behind the #: an address may hold the same signs elsewhere)
  url.hash = '';
  return url.href.replace(/#$/, '') + (place || '#') + ':~:text=' + text;
}

/* ---------- "Hide this element": your own hiding rules, like Brave's and uBlock's element blocker ---------- */
// Right-click an ad that got through > Hide this element. Sultan works out a rule for it, hides it, and hides it
// again on every later visit to that site. Kept per site with your other encrypted site settings.
const PICK_JS = (x, y) => `(() => {
  let el = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
  const ok = (e) => e && e !== document.body && e !== document.documentElement;
  if (!ok(el)) return { err: 'page' };
  let r = el.getBoundingClientRect();
  // take the box around it as long as that box holds little else (ads sit in wrappers)
  for (let p = el.parentElement; ok(p); p = p.parentElement) {
    const q = p.getBoundingClientRect();
    if (q.width * q.height > r.width * r.height * 1.6 + 2500) break;
    el = p; r = q;
  }
  if (r.width * r.height > innerWidth * innerHeight * 0.8) return { err: 'big' };
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);
  const steady = (c) => /^[A-Za-z_-][\w-]{1,40}$/.test(c) && !/\d{3,}/.test(c) && !/^(active|hover|focus|show|open|visible|hidden|selected)$/i.test(c);
  const part = (e) => {
    if (e.id && steady(e.id)) return '#' + esc(e.id);
    const cls = [...e.classList].filter(steady).slice(0, 3).map((c) => '.' + esc(c)).join('');
    let s = e.tagName.toLowerCase() + cls;
    if (!cls && e.parentElement) { const same = [...e.parentElement.children].filter((c) => c.tagName === e.tagName); if (same.length > 1) s += ':nth-of-type(' + (same.indexOf(e) + 1) + ')'; }
    return s;
  };
  let sel = part(el);
  for (let p = el.parentElement, i = 0; p && i < 4 && document.querySelectorAll(sel).length !== 1 && !sel.startsWith('#'); p = p.parentElement, i++) {
    if (p === document.body) { sel = 'body > ' + sel; break; }
    sel = part(p) + ' > ' + sel;
  }
  el.style.setProperty('display', 'none', 'important');
  return { sel };
})()`;
function hiddenFor(url) {
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return []; const p = ctx.videoPrefs[ctx.siteKey(u.hostname)]; return p && Array.isArray(p.hide) ? p.hide.filter((s) => typeof s === 'string' && !/[{}@;]/.test(s)) : []; } catch { return []; }
}
function applyUserHides(contents) {
  const list = hiddenFor(contents.getURL());
  if (list.length) contents.insertCSS(list.join(',\n') + ' { display: none !important; }', { cssOrigin: 'user' }).catch(() => {});
}
async function hideElementAt(contents, x, y) {
  if (ctx.mode !== 'real' || !ctx.vaultKey) return;
  let host;
  try { host = new URL(contents.getURL()).hostname; } catch { return; }
  let res = null;
  try { res = await contents.executeJavaScriptInIsolatedWorld(1999, [{ code: PICK_JS(x, y) }]); } catch { /* page gone */ }
  if (!res || !res.sel) { ctx.notify(res && res.err === 'big' ? 'That\u2019s most of the page, so Sultan left it alone' : 'Nothing to hide there'); return; }
  const k = ctx.siteKey(host);
  const cur = { ...(ctx.videoPrefs[k] || {}) };
  const list = Array.isArray(cur.hide) ? cur.hide.slice() : [];
  if (!list.includes(res.sel)) list.push(res.sel);
  cur.hide = list.slice(-40);
  ctx.videoPrefs[k] = cur;
  ctx.saveVault();
  applyUserHides(contents);
  ctx.notify('Hidden on ' + k + '. The shield menu can show it again.');
}

// Sultan's own error and sleep pages must not get in the way of Back: without this, Back on an error page
// opened the address that had just failed, which led straight to the same error page again.
function tidyHistory(contents) {
  const nav = contents.navigationHistory;
  const own = (url) => /^file:.*\/(error|sleep)\.html(\?|#|$)/.exec(url || '')?.[1];
  const bare = (url) => String(url).replace(/^https?:/, '');
  try {
    const at = nav.getActiveIndex(), now = nav.getEntryAtIndex(at).url;
    let about = now;
    if (own(now) === 'error') about = new URL(now).searchParams.get('u') || '';
    else if (own(now)) return;
    // [page, failed address, error page] and [page, sleep page, page]: only one of them is a place you visited
    let replaced = !!own(now);
    for (let i = at - 1; i >= 0; i--) {
      const url = nav.getEntryAtIndex(i).url;
      if (own(url)) { nav.removeEntryAtIndex(i); replaced = true; continue; }
      if (replaced && bare(url) === bare(about)) nav.removeEntryAtIndex(i);
      break;
    }
  } catch { /* the tab is closing */ }
}
function showPageMenu(contents, params) {
  if (!ctx.mainWin || ctx.mainWin.isDestroyed()) return;
  const send = (channel, ...args) => { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send(channel, ...args); };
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
  if (isWebUrl(params.linkURL)) {
    items.push({ label: 'Open link in new tab', click: () => send('open-tab-behind', params.linkURL, contents.id) });
    items.push({ label: 'Save link to Watch later', click: () => ctx.addWatchLater(params.linkURL, params.linkText || params.titleText) });
    items.push({ label: 'Save link\u2026', click: () => ctx.downloadFrom(contents, params.linkURL) });
    items.push({ label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) });
    items.push(sep);
  }
  if (params.mediaType === 'image') {
    if (/^(https?|data|blob):/i.test(params.srcURL)) items.push({ label: 'Save image\u2026', click: () => ctx.downloadFrom(contents, params.srcURL) });
    items.push({ label: 'Copy image', click: () => contents.copyImageAt(params.x, params.y) });
    if (isWebUrl(params.srcURL)) items.push({ label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) });
    // Google Lens: sends the image's address to Google (only when you choose this)
    if (isWebUrl(params.srcURL)) items.push({ label: 'Search image with Google Lens', click: () => send('open-tab-behind', 'https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(params.srcURL), contents.id) });
    items.push(sep);
  }
  if (params.mediaType === 'video' || params.mediaType === 'audio') {
    if (isWebUrl(params.srcURL)) items.push({ label: 'Copy video address', click: () => clipboard.writeText(params.srcURL) });
    items.push(sep);
  }
  if (params.isEditable) {
    items.push({ role: 'undo' }, { role: 'redo' }, sep, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { label: 'Paste as plain text', accelerator: 'CmdOrCtrl+Shift+V', registerAccelerator: false, enabled: params.editFlags.canPaste, click: () => contents.pasteAndMatchStyle() }, { role: 'selectAll' });
  } else if (params.selectionText) {
    const text = params.selectionText.trim();
    items.push({ role: 'copy' });
    items.push({
      label: 'Search ' + ctx.engine().name + ' for \u201c' + (text.length > 30 ? text.slice(0, 30) + '\u2026' : text) + '\u201d',
      click: () => send('open-tab-behind', SultanSearch.url(ctx.engine(), text), contents.id),
    });
    const link = (!params.frameURL || params.frameURL === params.pageURL) && textLink(contents.getURL(), text);
    if (link) items.push({ label: 'Copy link to selected text', click: () => clipboard.writeText(link) });
  } else {
    items.push({ label: 'Save page to Watch later', enabled: isWebUrl(contents.getURL()), click: () => ctx.addWatchLater(contents.getURL(), contents.getTitle()) });
    items.push(sep);
    items.push({ label: 'Back', enabled: canBack, click: () => (nav ? nav.goBack() : contents.goBack()) });
    items.push({ label: 'Forward', enabled: canForward, click: () => (nav ? nav.goForward() : contents.goForward()) });
    items.push({ label: 'Reload', click: () => (ctx.shownForms.has(contents.id) ? send('hotkey', 'reload') : contents.reload()) });
    items.push(sep, { role: 'selectAll' });
    if (isWebUrl(contents.getURL())) {
      const tl = (i18n.LANGUAGES.find((l) => l[0] === ctx.translateTarget()) || [])[1] || ctx.translateTarget();
      items.push(sep,
        { label: ctx.T('Translate to') + ' ' + tl, click: () => send('hotkey', 'translate') },
        { label: 'Reader mode', click: () => send('hotkey', 'reader') },
        { label: 'Print\u2026', accelerator: 'CmdOrCtrl+P', click: () => send('hotkey', 'print') });
    }
  }
  if (ctx.mode === 'real' && isWebUrl(contents.getURL()) && !params.isEditable) {
    items.push(sep, { label: 'Hide this element (an ad that got through)', click: () => { hideElementAt(contents, params.x, params.y); } });
  }
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  const menu = ctx.buildMenu(items);
  // Extensions name their own entries, so those are not translated
  const more = ctx.extensions ? ctx.extensions.menuFor(contents, params) : [];
  if (more.length) for (const item of Menu.buildFromTemplate([{ type: 'separator' }, ...more]).items) menu.append(item);
  menu.popup({ window: ctx.mainWin });
}

return { isWebUrl, applyUserHides, tidyHistory, showPageMenu };
};
