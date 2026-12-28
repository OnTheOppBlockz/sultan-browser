// Hides the boxes ads leave behind.
// main.js shares its state and helpers through ctx.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Runs only in the existing isolated world, on a top-level page. Match a
// directly hidden cover before and after Sultan's own user-origin stylesheet.
// Never change a site's content, click a control, or remove a backdrop.
/* global CSSStyleSheet, MutationObserver, document, getComputedStyle, innerHeight, innerWidth -- this one runs in the page */
function scrollRepair(phase, css, serial) {
  const prior = globalThis.__sultanScrollRepair;
  if (phase === 'before') {
    if (prior) prior.stop();
    const roots = [document.documentElement, document.body].filter(Boolean);
    const locked = roots.filter(e => { const s = getComputedStyle(e); return /^(hidden|clip)$/.test(s.overflowY) || s.position === 'fixed'; });
    if (!locked.length || !document.body || document.fullscreenElement ||
        Math.max(...roots.map(e => e.scrollHeight)) <= innerHeight + 20 || css.length > 100000) return;
    let matches;
    try {
      const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
      const selectors = [...sheet.cssRules].filter(r => r.style?.getPropertyValue('display') === 'none').map(r => r.selectorText);
      if (!selectors.length) return;
      matches = document.querySelectorAll(selectors.join(','));
    } catch { return; }
    if (matches.length > 100) return;
    const visible = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility === 'visible' && e.getClientRects().length > 0; };
    const covers = [...matches].filter(e => {
      if (roots.includes(e) || getComputedStyle(e).position !== 'fixed' || !visible(e)) return false;
      const r = e.getBoundingClientRect();
      if (r.width < innerWidth * .5 || r.height < innerHeight * .1) return false;
      // Sultan's own hide rule, not the language of a button, identifies
      // the cover. Do not repair around form fields, frames or alert dialogs.
      const fields = 'input,select,textarea,form,iframe,frame,[contenteditable]:not([contenteditable=false]),[inert],[role=alertdialog]';
      return !e.matches(fields) && !e.querySelector(fields);
    });
    if (!covers.length) return;
    let observer, saved = [];
    const stop = () => {
      observer?.disconnect(); document.removeEventListener('fullscreenchange', stop);
      for (const [e, name, value, priority, applied] of saved) {
        if (e.style.getPropertyValue(name) === applied && e.style.getPropertyPriority(name) === 'important') {
          if (value) e.style.setProperty(name, value, priority); else e.style.removeProperty(name);
        }
      }
      saved = [];
      if (globalThis.__sultanScrollRepair === state) delete globalThis.__sultanScrollRepair;
    };
    const blocks = e => {
      if (roots.includes(e)) return false;
      const s = getComputedStyle(e);
      if (e.matches('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')) return visible(e);
      if ((s.position !== 'fixed' && s.position !== 'absolute') || !visible(e)) return false;
      const r = e.getBoundingClientRect();
      const area = Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) *
        Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top));
      return area > innerWidth * innerHeight * (s.position === 'fixed' ? 1/3 : 1/2);
    };
    const state = { serial, stop, finish() {
      if (!covers.every(e => e.isConnected && getComputedStyle(e).display === 'none') ||
          document.fullscreenElement || document.querySelector('[inert]')) return stop();
      // One bounded scan, only after a cover really disappeared. Anything
      // still a large fixed/absolute cover or a visible modal wins over repair.
      const all = document.body.querySelectorAll('*');
      if (all.length > 6000 || [...all].some(blocks)) return stop();
      const change = (e, name, applied) => {
        saved.push([e, name, e.style.getPropertyValue(name), e.style.getPropertyPriority(name), applied]);
        e.style.setProperty(name, applied, 'important');
      };
      for (const e of locked) {
        const s = getComputedStyle(e);
        if (/^(hidden|clip)$/.test(s.overflowY)) change(e, 'overflow-y', 'auto');
        if (s.position === 'fixed') change(e, 'position', 'static');
      }
      if (!saved.length) return stop();
      // Event-driven and only while repaired. Revoke on a new visible
      // blocker, stylesheet or root change, or an ambiguous large mutation.
      observer = new MutationObserver(records => {
        let checked = 0;
        for (const r of records) {
          if (r.type === 'attributes' && roots.includes(r.target) ||
              r.target === document.head || document.head?.contains(r.target) || covers.some(e => !e.isConnected || visible(e))) return stop();
          const nodes = r.type === 'attributes' ? [r.target] : [...r.addedNodes];
          for (const e of nodes) {
            if (e.nodeType !== 1) continue;
            const children = e.querySelectorAll('*');
            if (checked + children.length + 1 > 300) return stop();
            checked += children.length + 1;
            if (blocks(e) || e.matches('style,link[rel=stylesheet],[inert]') ||
                [...children].some(x => blocks(x) || x.matches('style,link[rel=stylesheet],[inert]'))) return stop();
          }
        }
      });
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['class','id','style','hidden','open','role','aria-modal','inert','rel','href'] });
      document.addEventListener('fullscreenchange', stop);
    } };
    globalThis.__sultanScrollRepair = state;
    return true;
  } else if (prior && prior.serial === serial) {
    if (phase === 'after') prior.finish(); else prior.stop();
  }
}

// Guard generic hiding only; no page text or field values are read.
const questionField = 'input[type=password i],input[autocomplete~="current-password" i],input[autocomplete~="new-password" i],input[autocomplete~="one-time-code" i],input[autocomplete~="cc-number" i],input[autocomplete~="cc-csc" i],input[autocomplete~="cc-exp" i],input[autocomplete~="cc-exp-month" i],input[autocomplete~="cc-exp-year" i],input[autocomplete~="cc-name" i],iframe[src^="https://www.google.com/recaptcha/" i],iframe[src^="https://www.recaptcha.net/recaptcha/" i],iframe[src^="https://hcaptcha.com/" i],iframe[src^="https://newassets.hcaptcha.com/" i],iframe[src^="https://challenges.cloudflare.com/" i]';
const question = ':is(' + questionField + ',:has(' + questionField + '))';
// The check costs time on every change of a big page, so only a page with such a field gets it (plain: it has none so far)
function protectGenericCss(css, guard, field) {
  if (!document.querySelector(field)) return { css, plain: true };
  const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
  // :is is forgiving of pseudo-elements (which cannot hide their originating element).
  return { css: [...sheet.cssRules].filter(r => r.selectorText && r.style).map(r =>
    ':is(' + r.selectorText + '):not(:where(' + guard + ')) {' + r.style.cssText + '}').join('\n') };
}
const questionCssCode = css => `(${protectGenericCss.toString()})(${JSON.stringify(css)},${JSON.stringify(question)},${JSON.stringify(questionField)})`;
function questionCosmetics(blocker, opts) {
  const { matches, allowGenericHides } = blocker.matchCosmeticFilters(opts);
  const generic = [], specific = [];
  for (const { filter, exception } of matches) if (filter && !exception) (filter.isGenericHide() ? generic : specific).push(filter);
  const config = { url: opts.url, injectExtended: opts.getExtendedRules, injectScriptlets: false, allowGenericHides };
  const g = blocker.injectCosmeticFilters(generic, { ...config, getBaseRules: opts.getBaseRules !== false });
  const s = blocker.injectCosmeticFilters(specific, { ...config, getBaseRules: false });
  return { styles: s.styles, genericStyles: g.styles, extended: [...s.extended, ...g.extended.map(r => ({ ...r, generic: true }))] };
}

module.exports = (ctx) => {
/* ====================== hiding ad boxes (cosmetic filtering) ====================== */
// Blocking the ad itself can leave an empty box. The filter lists also say which page elements are
// ads, so Sultan hides those too: it reads the page's class and id names (read only) and adds the
// matching "hide this" styles. Pages with blocking paused are left alone.
let repairSerial = 0;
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
      const locked = [document.documentElement, document.body].some(e => { if (!e) return false; const s = getComputedStyle(e); return /^(hidden|clip)$/.test(s.overflowY) || s.position === 'fixed'; });
      return { classes: [...c], ids: [...i], hrefs: [...h], locked };
    })()`);
  } catch { return; }
  if (!current()) return;
  let styles = '', genericStyles = '';
  let extended = [];
  try {
    let domain = u.hostname;
    try { domain = ctx.siteOf(u.href); } catch { /* keep host */ }
    ({ styles, genericStyles, extended } = questionCosmetics(ctx.blocker, {
      url: u.href, hostname: u.hostname, domain, classes: dom.classes, ids: dom.ids, hrefs: dom.hrefs,
      getInjectionRules: false, getExtendedRules: true, // scripts are handled separately, before the page runs
    }));
  } catch { return; }
  let plain = false;
  if (genericStyles && current()) {
    try { const guarded = await wc.executeJavaScriptInIsolatedWorld(1999, [{ code: questionCssCode(genericStyles) }]); if (typeof guarded?.css === 'string') { styles += '\n' + guarded.css; plain = !!guarded.plain; } } catch { /* never insert unguarded generic CSS */ }
  }
  if (!current()) return;
  if (extended && extended.length && !wc.isDestroyed()) applyExtended(wc, extended);
  if (!styles || wc.isDestroyed()) return;
  const serial = ++repairSerial;
  const repair = (phase, css = '') => wc.executeJavaScriptInIsolatedWorld(1999, [{ code: `(${scrollRepair.toString()})(${JSON.stringify(phase)},${JSON.stringify(css)},${serial})` }]).catch(() => {});
  try {
    const old = cosmeticsKey.get(wc.id);
    if (old && old.url === u.href) await wc.removeInsertedCSS(old.key).catch(() => {});
    if (!current()) return;
    if (ctx.blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) return;
    // No extra page execution on the common unlocked page. If a previous
    // scan repaired it, restore that repair before examining new CSS.
    const candidate = (dom.locked || old?.repaired) && await repair('before', styles);
    if (!current() || !ctx.settings.adblock || ctx.blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) { if (candidate && current()) await repair('stop'); return; }
    const key = await wc.insertCSS(styles, { cssOrigin: 'user' });
    if (current()) {
      cosmeticsKey.set(wc.id, { key, url: u.href, repaired: !!candidate, plain });
      if (ctx.settings.adblock && !ctx.blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) { if (candidate) await repair('after'); }
      else { if (candidate) await repair('stop'); await wc.removeInsertedCSS(key).catch(() => {}); }
    }
    else if (!wc.isDestroyed()) await wc.removeInsertedCSS(key).catch(() => {});
  } catch { if (current()) await repair('stop'); /* page went away */ }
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
  const list = rules.slice(0, 500).map((r) => ({ ast: r.ast, attribute: r.attribute, directive: r.directive, generic: r.generic })); // directive: :remove(), :remove-attr(), :remove-class()
  return `(() => {
    if (!globalThis.__sultanSX) { ${lib}\n; globalThis.__sultanSX = globalThis.adblocker; }
    const sx = globalThis.__sultanSX;
    if (!sx || !sx.querySelectorAll) return;
    globalThis.__sultanSXRules = ${JSON.stringify(list)};
    const run = () => {
      for (const r of globalThis.__sultanSXRules) {
        let found = [];
        try { found = sx.querySelectorAll(document.documentElement, r.ast); } catch (e) { continue; }
        for (const el of found) { if (r.generic && el.matches(${JSON.stringify(question)})) continue; if (r.directive) sx.handlePseudoDirective(el, r.directive); else if (r.attribute && !el.hasAttribute(r.attribute)) el.setAttribute(r.attribute, ''); }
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
    if (!ctx.isPage(e.sender) || !ctx.settings.adblock || !ctx.blocker || !dom || ctx.blockingPausedFor({ resourceType: 'mainFrame', url: e.sender.getURL() })) return null;
    const u = new URL(e.senderFrame.url);
    if (!/^https?:$/.test(u.protocol)) return null;
    let domain = u.hostname;
    try { domain = ctx.siteOf(u.href); } catch { /* keep host */ }
    const { styles, genericStyles, extended } = questionCosmetics(ctx.blocker, { url: u.href, hostname: u.hostname, domain, classes: words(dom.classes), ids: words(dom.ids), hrefs: words(dom.hrefs),
      getBaseRules: !!whole, getRulesFromHostname: !!whole, getInjectionRules: false, getExtendedRules: !!whole });
    return { styles, genericCode: genericStyles ? questionCssCode(genericStyles) : '', code: extended && extended.length ? extendedCode(extended) : '' };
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
  let pending = Promise.resolve();
  const hide = () => {
    if (!ctx.isPage(wc)) return;
    const frame = wc.mainFrame; // one after the other, and never for a page that has gone
    pending = pending.then(() => ctx.isPage(wc) && wc.mainFrame === frame && applyCosmetics(wc)).catch(() => {});
  };
  // the page has just added a password, card or captcha field: from now on its window must not be hidden
  wc.ipc.on('sultan:question', (e) => {
    if (e.senderFrame === wc.mainFrame) pending = pending.then(() => { if (cosmeticsKey.get(wc.id)?.plain) hide(); });
  });
  wc.on('dom-ready', hide);
  wc.on('did-finish-load', hide); // again once ads that load late are in
  wc.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    if (ctx.blockedCount.has(wc.id)) { ctx.blockedCount.delete(wc.id); ctx.sendBlocked(); } // a new page starts at 0
  });
});
};
