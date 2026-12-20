// Puts Sultan's own windows (browser window, lock screen) into your language: every text and tooltip
// that appears is looked up as it appears. Sites' own texts (tab titles, favorites, history) are marked
// translate="no" and left alone.
/* DOMTR-START */
function sultanTranslateDom(t, root, noTr) {
  if (!t || !t.size || !root) return;
  // sites' own words (page titles, addresses, file names) shown in Sultan's window stay as they are
  const NO_TR = noTr || '.tab .title, #tabpreview, .sg .t, .sg .u, .txt, #mp-title, .notranslate';
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, WEBVIEW: 1, CODE: 1, PRE: 1, svg: 1, SVG: 1, NOSCRIPT: 1 };
  const seen = new WeakMap();
  const skipped = (node) => {
    for (let n = node; n && n.nodeType === 1; n = n.parentNode) {
      if (SKIP[n.nodeName] || n.getAttribute('translate') === 'no' || (n.matches && n.matches(NO_TR))) return true;
      if (n.isContentEditable) return true;
    }
    return false;
  };
  const doText = (n) => {
    const v = n.nodeValue;
    if (!v || seen.get(n) === v || !/[A-Za-z]/.test(v)) return;
    if (skipped(n.parentNode)) { seen.set(n, v); return; }
    const o = t(v);
    seen.set(n, o);
    if (o !== v) n.nodeValue = o;
  };
  const doAttr = (e, a) => {
    const v = e.getAttribute(a);
    if (!v || !/[A-Za-z]/.test(v)) return;
    let m = seen.get(e);
    if (!m) { m = {}; seen.set(e, m); }
    if (m[a] === v) return;
    const o = t(v);
    m[a] = o;
    if (o !== v) e.setAttribute(a, o);
  };
  const doElement = (e) => {
    if (skipped(e)) return;
    for (const a of ATTRS) if (e.hasAttribute(a)) doAttr(e, a);
    if ((e.nodeName === 'INPUT') && /^(button|submit|reset)$/i.test(e.type) && e.value) { const o = t(e.value); if (o !== e.value) e.value = o; }
  };
  const walk = (node) => {
    if (node.nodeType === 3) { doText(node); return; }
    if (node.nodeType !== 1 || skipped(node)) return;
    doElement(node);
    const w = document.createTreeWalker(node, 5 /* elements and texts */, {
      acceptNode: (n) => (n.nodeType === 1 && (SKIP[n.nodeName] || n.getAttribute('translate') === 'no' || n.matches(NO_TR)) ? 2 : 1),
    });
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) doText(n); else doElement(n); }
  };
  walk(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') { if (!skipped(m.target)) doAttr(m.target, m.attributeName); }
      else for (const n of m.addedNodes) walk(n);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
/* DOMTR-END */

(function () {
  let info = null;
  try { const b = (window.sultan && window.sultan.i18n) ? window.sultan : window.sultanPage; info = b && b.i18n ? b.i18n() : null; } catch { info = null; }
  const t = window.SultanI18n.makeTranslator(info && info.dict);
  window.T = t; // for Sultan's own scripts: T('Some text')
  window.SULTAN_LANG = (info && info.lang) || 'en-US';
  document.documentElement.lang = window.SULTAN_LANG;
  // Arabic, Persian, Hebrew, Urdu: the layout stays as it is, but every line of text reads right to left
  // (taking its direction from its own first letters, so addresses and code stay left to right)
  if (/^(ar|fa|he|ur)\b/.test(window.SULTAN_LANG)) {
    const st = document.createElement('style');
    st.textContent = 'body *:not(input):not(textarea):not(svg):not(svg *){unicode-bidi:plaintext;text-align:start}';
    (document.head || document.documentElement).appendChild(st);
  }
  if (!t.size) return;
  // the page title, also when a script sets it later (the error page names the problem in its title)
  const fixTitle = () => { const v = document.title; if (v) { const o = t(v); if (o !== v) document.title = o; } };
  fixTitle();
  const watchTitle = () => { const el = document.querySelector('title'); if (el) new MutationObserver(fixTitle).observe(el, { childList: true, characterData: true, subtree: true }); fixTitle(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchTitle); else watchTitle();
  const start = () => sultanTranslateDom(t, document.body || document.documentElement);
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
