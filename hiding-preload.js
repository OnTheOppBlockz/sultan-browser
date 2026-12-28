'use strict';
// Ad boxes in frames, and those a page adds later. Runs in every page and frame; ad-hiding.js answers.
const { ipcRenderer, webFrame } = require('electron');
if (/^https?:$/.test(location.protocol)) window.addEventListener('DOMContentLoaded', () => {
  const question = 'input[type=password i],input[autocomplete~="current-password" i],input[autocomplete~="new-password" i],input[autocomplete~="one-time-code" i],input[autocomplete~="cc-number" i],input[autocomplete~="cc-csc" i],input[autocomplete~="cc-exp" i],input[autocomplete~="cc-exp-month" i],input[autocomplete~="cc-exp-year" i],input[autocomplete~="cc-name" i],iframe[src^="https://www.google.com/recaptcha/" i],iframe[src^="https://www.recaptcha.net/recaptcha/" i],iframe[src^="https://hcaptcha.com/" i],iframe[src^="https://newassets.hcaptcha.com/" i],iframe[src^="https://challenges.cloudflare.com/" i]'; // the same as in ad-hiding.js
  const plain = []; // rules added while the page had no such field
  const guard = (code) => webFrame.executeJavaScriptInIsolatedWorld(1999, [{ code }]).then((g) => {
    if (!g || typeof g.css !== 'string' || !g.css) return;
    const key = webFrame.insertCSS(g.css, { cssOrigin: 'user' });
    if (g.plain) plain.push({ code, key });
  }).catch(() => {});
  const seen = new Set();
  const names = (roots) => {
    const dom = { classes: [], ids: [], hrefs: [] };
    const add = (kind, x) => { if (x && seen.size < 6000 && !seen.has(kind + x)) { seen.add(kind + x); dom[kind].push(x); } };
    for (const root of roots) for (const e of [root, ...root.querySelectorAll('[class], [id], a[href]')]) {
      add('ids', e.id); for (const c of e.classList || []) add('classes', c);
      if (e.tagName === 'A') add('hrefs', e.href);
    }
    return dom;
  };
  const hide = (dom, whole) => (whole || dom.classes.length || dom.ids.length || dom.hrefs.length) && ipcRenderer.invoke('sultan:hide', dom, whole).then((r) => {
    if (r && r.styles) webFrame.insertCSS(r.styles, { cssOrigin: 'user' });
    if (r && r.genericCode) guard(r.genericCode);
    if (r && r.code) webFrame.executeJavaScriptInIsolatedWorld(1999, [{ code: r.code }]).catch(() => {});
  }).catch(() => {});
  if (window.top !== window) hide(names([document.documentElement]), true); // the page itself is looked at by Sultan
  let added = [], timer = null;
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) added.push(n);
    if (added.length && !timer) timer = setTimeout(() => { const now = added; added = []; timer = null;
      if (now.some((n) => n.matches(question) || n.querySelector(question))) {
        ipcRenderer.send('sultan:question');
        for (const p of plain.splice(0)) { webFrame.removeInsertedCSS(p.key); guard(p.code); }
      }
      hide(names(now), false); }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
}, { once: true });
