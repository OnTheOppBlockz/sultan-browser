// Hides the boxes ads leave behind.
// main.js shares its state and helpers through ctx.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Generic cosmetic rules must not erase a structurally identified question.
// Match attributes only, never field values, or any page text. This stays
// dynamic for newly inserted fields and dialogs without a new page observer.
const field = 'input[type=password i],input[autocomplete~="current-password" i],input[autocomplete~="new-password" i],input[autocomplete~="cc-number" i],input[autocomplete~="cc-csc" i],input[autocomplete~="cc-exp" i],input[autocomplete~="cc-exp-month" i],input[autocomplete~="cc-exp-year" i],input[autocomplete~="cc-name" i],input[autocomplete~="bday" i],input[type=date][required],iframe[src*="recaptcha" i],iframe[src*="hcaptcha" i],iframe[src*="challenges.cloudflare.com" i],[data-sitekey]';
const modal = ':is(dialog,[role=dialog],[role=alertdialog],[aria-modal=true])';
const nuisance = ':is([aria-label*="cookie" i],[aria-label*="newsletter" i],[aria-label*="open in our app" i])';
const namedQuestion = modal + ':not(' + nuisance + '):is([aria-label*="sign in" i],[aria-label*="log in" i],[aria-label~="payment" i],[aria-label~="checkout" i],[aria-label~="age" i],[aria-label~="captcha" i])';
const unnamedModal = modal + ':not(' + nuisance + ')';
const continuation = ':is(button[aria-label="Continue" i]:only-of-type,input[type=submit][value="Continue" i]:only-of-type)';
const realQuestion = ':is(' + namedQuestion + ',' + unnamedModal + ':has(' + continuation + '))';
// No nested :has() (not valid CSS); protect both the exact control/dialog
// and any generic selector which matches an ancestor containing it.
const protectedQuestion = ':is(' + field + ',' + realQuestion + ',:has(' + field + ',' + namedQuestion + ',' + unnamedModal + ' ' + continuation + '),' + realQuestion + ' *)';

// CSSOM parses what Chromium actually understands. Group selectors to avoid
// repeating the guard for thousands of generic rules; pseudo-elements are
// independent decoration and cannot hide their originating input.
function protectGenericCss(css, protectedSelector) {
  if (!css) return '';
  const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
  const split = text => {
    let quote = '', depth = 0, start = 0, out = [];
    for (let i=0;i<text.length;i++) {
      const c=text[i]; if (c==='\\') { i++; continue; }
      if (quote) { if(c===quote) quote=''; continue; }
      if (c==='"'||c==="'") quote=c;
      else if(c==='('||c==='[') depth++;
      else if(c===')'||c===']') depth--;
      else if(c===','&&!depth) { out.push(text.slice(start,i).trim());start=i+1; }
    }
    out.push(text.slice(start).trim());return out;
  };
  return [...sheet.cssRules].map(r => {
    if (!r.selectorText || !r.style) return ''; // no unclassified generic at-rules
    const ordinary=[],pseudo=[],guard=':not(:where('+protectedSelector+'))';
    for (const selector of split(r.selectorText)) {
      let quote='',depth=0,at=-1;
      for(let i=0;i<selector.length;i++){
        const c=selector[i];if(c==='\\'){i++;continue}
        if(quote){if(c===quote)quote='';continue}
        if(c==='"'||c==="'")quote=c;
        else if(c==='('||c==='[')depth++;
        else if(c===')'||c===']')depth--;
        else if(!depth&&c===':'&&/^(::|:(?:before|after|first-line|first-letter)\b)/i.test(selector.slice(i))){at=i;break}
      }
      if(at>=0) pseudo.push((selector.slice(0,at)||'*')+guard+selector.slice(at)); else ordinary.push(selector);
    }
    const guarded=ordinary.length ? ':is('+ordinary.join(',')+')'+guard : '';
    return [guarded,...pseudo].filter(Boolean).join(',')+' { '+r.style.cssText+' }';
  }).join('\n');
}
function questionCssCode(css) {
  return `(${protectGenericCss.toString()})(${JSON.stringify(css)},${JSON.stringify(protectedQuestion)})`;
}

// Use Ghostery's own filter classification and exception resolution. Negated
// domain-only rules are still generic; positive site rules stay unchanged.
function questionCosmetics(blocker, opts) {
  const {matches,allowGenericHides}=blocker.matchCosmeticFilters(opts);
  const generic=[],specific=[];
  for(const {filter,exception} of matches) if(filter && !exception) (filter.isGenericHide()?generic:specific).push(filter);
  const config={url:opts.url,injectExtended:opts.getExtendedRules,injectScriptlets:false,allowGenericHides};
  const g=blocker.injectCosmeticFilters(generic,{...config,getBaseRules:opts.getBaseRules!==false});
  const s=blocker.injectCosmeticFilters(specific,{...config,getBaseRules:false});
  return {styles:s.styles,genericStyles:g.styles,extended:[...s.extended,...g.extended.map(r=>({...r,generic:true}))]};
}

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
  if (extended && extended.length && !wc.isDestroyed()) applyExtended(wc, extended);
  if (genericStyles && current()) {
    try { const guarded = await wc.executeJavaScriptInIsolatedWorld(1999, [{ code: questionCssCode(genericStyles) }]); if (typeof guarded === 'string') styles += '\n' + guarded; } catch { /* do not apply unguarded generic CSS */ }
  }
  if (!styles.trim() || !current()) return;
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
        for (const el of found) { if (r.generic && el.matches(${JSON.stringify(protectedQuestion)})) continue; if (r.directive) sx.handlePseudoDirective(el, r.directive); else if (r.attribute && !el.hasAttribute(r.attribute)) el.setAttribute(r.attribute, ''); }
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
  const hide = () => { if (ctx.isPage(wc)) applyCosmetics(wc); };
  wc.on('dom-ready', hide);
  wc.on('did-finish-load', hide); // again once ads that load late are in
  wc.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    if (ctx.blockedCount.has(wc.id)) { ctx.blockedCount.delete(wc.id); ctx.sendBlocked(); } // a new page starts at 0
  });
});
};
