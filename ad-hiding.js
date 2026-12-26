// Hides the boxes ads leave behind.
// main.js shares its state and helpers through ctx.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

module.exports = (ctx) => {
/* ====================== hiding ad boxes (cosmetic filtering) ====================== */
// Blocking the ad itself can leave an empty box. The filter lists also say which page elements are
// ads, so Sultan hides those too: it reads the page's class and id names (read only) and adds the
// matching "hide this" styles. Pages with blocking paused are left alone.
const cosmeticsKey = new Map(); // tab id -> the style sheet added to its current page
async function applyCosmetics(wc) {
  if (!ctx.settings.adblock || !ctx.blocker || wc.isDestroyed()) return;
  let u;
  try { u = new URL(wc.getURL()); } catch { return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
  const pref = ctx.videoPrefs[ctx.siteKey(u.hostname)];
  if (pref && pref.noBlock) return;
  const page = wc.mainFrame;
  const current = () => !wc.isDestroyed() && wc.mainFrame === page && wc.getURL() === u.href;
  let dom;
  try {
    dom = await wc.executeJavaScript(`(() => {
      const c = new Set(), i = new Set(), h = new Set();
      for (const e of document.querySelectorAll('[class], [id], a[href]')) {
        if (c.size >= 4000 && i.size >= 4000 && h.size >= 500) break;
        if (i.size < 4000 && e.id) i.add(e.id);
        for (const x of e.classList) { if (c.size >= 4000) break; c.add(x); }
        if (e.tagName === 'A' && h.size < 500) h.add(e.href);
      }
      return { classes: [...c], ids: [...i], hrefs: [...h] };
    })()`);
  } catch { return; }
  if (!current()) return;
  let styles = '';
  let extended = [];
  try {
    let domain = u.hostname;
    try { domain = ctx.siteOf(u.href); } catch { /* keep host */ }
    ({ styles, extended } = ctx.blocker.getCosmeticsFilters({
      url: u.href, hostname: u.hostname, domain, classes: dom.classes, ids: dom.ids, hrefs: dom.hrefs,
      getInjectionRules: false, getExtendedRules: true, // scripts are handled separately, before the page runs
    }));
  } catch { return; }
  if (extended && extended.length && !wc.isDestroyed()) applyExtended(wc, extended);
  if (!styles || wc.isDestroyed()) return;
  try {
    const old = cosmeticsKey.get(wc.id);
    if (old && old.url === u.href) await wc.removeInsertedCSS(old.key).catch(() => {});
    if (!current()) return;
    const key = await wc.insertCSS(styles, { cssOrigin: 'user' });
    if (current()) cosmeticsKey.set(wc.id, { key, url: u.href });
    else if (!wc.isDestroyed()) await wc.removeInsertedCSS(key).catch(() => {});
  } catch { /* page went away */ }
}

/* ---------- extended hiding rules (":has-text(...)", ":upward(...)" etc., as Brave and uBlock support) ---------- */
// The lists' rules that plain CSS can't express are matched by Ghostery's selector engine, run in Sultan's
// own isolated world (the page can't see it): matching elements get the marker the hiding style already
// targets, again whenever the page changes (at most twice a second).
let extendedLib = null;
function extendedLibrary() {
  if (extendedLib === null) {
    try {
      // the package's main file sits in dist/commonjs/; its ready-made browser bundle is next to that folder
      const main = require.resolve('@ghostery/adblocker-extended-selectors');
      let dir = path.dirname(main);
      while (dir && path.basename(dir) !== 'dist' && path.dirname(dir) !== dir) dir = path.dirname(dir);
      extendedLib = fs.readFileSync(path.join(dir, 'adblocker.umd.min.js'), 'utf8');
    } catch { extendedLib = ''; }
  }
  return extendedLib;
}
function extendedCode(rules) {
  const lib = extendedLibrary();
  if (!lib) return '';
  const list = rules.slice(0, 500).map((r) => ({ ast: r.ast, attribute: r.attribute, directive: r.directive })); // directive: :remove(), :remove-attr(), :remove-class()
  return `(() => {
    if (!globalThis.__sultanSX) { ${lib}\n; globalThis.__sultanSX = globalThis.adblocker; }
    const sx = globalThis.__sultanSX;
    if (!sx || !sx.querySelectorAll) return;
    globalThis.__sultanSXRules = ${JSON.stringify(list)};
    const run = () => {
      for (const r of globalThis.__sultanSXRules) {
        let found = [];
        try { found = sx.querySelectorAll(document.documentElement, r.ast); } catch (e) { continue; }
        for (const el of found) { if (r.directive) sx.handlePseudoDirective(el, r.directive); else if (r.attribute && !el.hasAttribute(r.attribute)) el.setAttribute(r.attribute, ''); }
      }
    };
    run();
    if (!globalThis.__sultanSXObs) {
      let pending = null;
      globalThis.__sultanSXObs = new MutationObserver(() => { if (pending) return; pending = setTimeout(() => { pending = null; run(); }, 500); });
      globalThis.__sultanSXObs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    }
  })();`;
}
function applyExtended(wc, rules) {
  const code = extendedCode(rules);
  if (code) try { wc.executeJavaScriptInIsolatedWorld(1999, [{ code }]).catch(() => {}); } catch { /* page gone */ }
}

// Frames in a page, and what a page adds later: the page script reports the new names, and gets back what to hide
const words = (list) => (Array.isArray(list) ? list.slice(0, 4000).filter((x) => typeof x === 'string' && x.length < 2000) : []);
ipcMain.handle('sultan:hide', (e, dom, whole) => {
  try {
    if (e.sender.getType() !== 'webview' || !ctx.settings.adblock || !ctx.blocker || !dom || ctx.blockingPausedFor({ resourceType: 'mainFrame', url: e.sender.getURL() })) return null;
    const u = new URL(e.senderFrame.url);
    if (!/^https?:$/.test(u.protocol)) return null;
    let domain = u.hostname;
    try { domain = ctx.siteOf(u.href); } catch { /* keep host */ }
    const { styles, extended } = ctx.blocker.getCosmeticsFilters({ url: u.href, hostname: u.hostname, domain, classes: words(dom.classes), ids: words(dom.ids), hrefs: words(dom.hrefs),
      getBaseRules: !!whole, getRulesFromHostname: !!whole, getInjectionRules: false, getExtendedRules: !!whole });
    return { styles, code: extended && extended.length ? extendedCode(extended) : '' };
  } catch { return null; }
});

// The engine holds back every script Sultan runs in a page until the whole page has loaded, and one picture that never
// arrives makes that forever. Sultan's scripts only need the page's content, so from then on they run at once.
app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() !== 'webview') return;
  let ready = false;
  wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) ready = false; });
  wc.on('dom-ready', () => { ready = true; });
  for (const name of ['executeJavaScript', 'executeJavaScriptInIsolatedWorld']) {
    const run = wc[name];
    wc[name] = function (...args) {
      if (!ready) return run.apply(wc, args);
      wc.isLoadingMainFrame = () => false; // what the engine asks, right at the start of the call
      try { return run.apply(wc, args); } finally { delete wc.isLoadingMainFrame; }
    };
  }
});
app.on('web-contents-created', (_e, wc) => {
  wc.once('destroyed', () => { cosmeticsKey.delete(wc.id); ctx.blockedCount.delete(wc.id); });
  if (wc.getType() === 'webview') {
    wc.on('dom-ready', () => applyCosmetics(wc));
    wc.on('did-finish-load', () => applyCosmetics(wc)); // again once ads that load late are in
  }
  wc.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    if (ctx.blockedCount.has(wc.id)) { ctx.blockedCount.delete(wc.id); ctx.sendBlocked(); } // a new page starts at 0
  });
});
};
