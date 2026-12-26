'use strict';
// Translates the page you are on, only when you ask. Runs in every tab, but does nothing until then; page-services.js asks Google.
const { ipcRenderer } = require('electron');

/* ---------- translate this page (only when you ask: the text goes to Google Translate) ---------- */
if (window.top === window && /^https?:$/.test(location.protocol)) {
  const reportLang = () => {
    const meta = document.querySelector('meta[http-equiv="content-language" i]');
    const l = (document.documentElement.getAttribute('lang') || (meta && meta.getAttribute('content')) || '').trim().split(',')[0];
    ipcRenderer.sendToHost('page-lang', l.slice(0, 12));
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', reportLang, { once: true }); else reportLang();

  const SKIP_TR = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1, KBD: 1, SAMP: 1, VAR: 1, svg: 1, math: 1, IFRAME: 1, TEMPLATE: 1 };
  const LETTER = /\p{L}{2}/u;
  let tr = null; // { to, nodes: Map(text node -> original), mine: WeakMap(node -> our text), attrs: [[el, name, original]], obs, queue }
  const report = (state, extra) => ipcRenderer.sendToHost('translate-state', { state, ...(extra || {}) });
  const skipEl = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
      if (SKIP_TR[n.nodeName] || n.getAttribute('translate') === 'no' || n.classList.contains('notranslate') || n.isContentEditable) return true;
    }
    return false;
  };
  // Text that left the page and came back (long feeds reuse it) is known by its original, not translated a second time
  const known = (n) => {
    if (tr.nodes.has(n)) return true;
    if (!tr.was.has(n) || tr.mine.get(n) !== n.nodeValue) return false;
    tr.nodes.set(n, tr.was.get(n));
    return true;
  };
  // What is no longer on the page is let go of: a feed can throw away thousands of texts in an hour
  const tidy = () => {
    for (const [n, original] of tr.nodes) if (!n.isConnected && n !== tr.titleNode) { tr.was.set(n, original); tr.nodes.delete(n); }
    tr.attrs = tr.attrs.filter((x) => (x.kept = x[0].isConnected));
  };
  const collect = (root, out) => {
    if (!root) return;
    if (root.nodeType === 3) { if (root.parentNode && !known(root) && LETTER.test(root.nodeValue) && !skipEl(root.parentNode)) out.push(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && skipEl(root)) return;
    const w = document.createTreeWalker(root, 5, { acceptNode: (n) => (n.nodeType === 1 ? (SKIP_TR[n.nodeName] || n.getAttribute('translate') === 'no' || n.classList.contains('notranslate') ? 2 : 3) : 1) });
    for (let n = w.nextNode(); n && out.length < 8000; n = w.nextNode()) {
      if (n.nodeType === 3 && !known(n) && LETTER.test(n.nodeValue) && !(n.parentNode && n.parentNode.isContentEditable)) out.push(n);
    }
    if (root.querySelectorAll) {
      const HINTS = '[placeholder], [title], input[type=submit][value], input[type=button][value]';
      for (const el of [...(root.matches && root.matches(HINTS) ? [root] : []), ...root.querySelectorAll(HINTS)]) {
        for (const a of ['placeholder', 'title', 'value']) {
          if (a === 'value' && !/^(submit|button)$/i.test(el.type || '')) continue;
          const v = el.getAttribute(a), had = tr.named.get(el) || {}, x = had[a]; // x: [el, name, original, our text]
          if (!v || !LETTER.test(v) || (x && x.kept && (v === x[2] || v === x[3]))) continue;
          const entry = x && v === x[3] ? x : [el, a, v];
          entry.kept = true;
          tr.attrs.push(entry);
          tr.named.set(el, { ...had, [a]: entry });
        }
      }
    }
  };
  const run = async (nodes, attrs) => {
    const items = nodes.map((n) => ({ n, text: n.nodeValue.trim() })).filter((x) => x.text);
    const at = attrs.map((x) => ({ x, text: x[2].trim() }));
    const all = items.map((i) => i.text).concat(at.map((a) => a.text));
    let from = '';
    for (let i = 0; i < all.length; i += 120) {
      if (!tr) return '';
      let res = null;
      try { res = await ipcRenderer.invoke('sultan:translate-text', { to: tr.to, texts: all.slice(i, i + 120) }); } catch { res = null; }
      if (!tr) return '';
      if (!res || !res.ok) throw new Error('failed');
      from = from || res.from;
      res.out.forEach((txt, k) => {
        const idx = i + k;
        if (idx < items.length) {
          const { n } = items[idx];
          const v = n.nodeValue;
          if (!tr.nodes.has(n)) tr.nodes.set(n, v);
          const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
          const nv = lead + txt + trail;
          tr.mine.set(n, nv);
          n.nodeValue = nv;
        } else {
          const { x } = at[idx - items.length];
          x[0].setAttribute(x[1], x[3] = txt);
        }
      });
    }
    return from;
  };
  const flush = async () => {
    if (!tr || !tr.queue.size) return;
    const roots = [...tr.queue];
    tr.queue.clear();
    tidy();
    const nodes = [];
    const before = tr.attrs.length;
    for (const r of roots) if (r.isConnected) collect(r, nodes);
    try { await run(nodes, tr.attrs.slice(before)); } catch { /* the next change tries again */ }
  };
  ipcRenderer.on('sultan:translate', async (_e, req) => {
    if (tr) return;
    tr = { to: req && req.to, nodes: new Map(), mine: new WeakMap(), was: new WeakMap(), attrs: [], named: new WeakMap(), obs: null, queue: new Set(), timer: 0 };
    report('working');
    const nodes = [];
    if (document.title) { const tn = document.createTextNode(document.title); tr.title = document.title; nodes.push(tn); tr.titleNode = tn; }
    collect(document.body || document.documentElement, nodes);
    let from = '';
    try { from = await run(nodes, tr.attrs.slice()); } catch { if (tr) { restore(); report('failed'); } return; }
    if (!tr) return;
    if (tr.titleNode) document.title = tr.titleNode.nodeValue;
    // text the page adds or changes later (feeds, comments, menus) is translated too
    tr.obs = new MutationObserver((list) => {
      if (!tr) return;
      for (const m of list) {
        if (m.type === 'characterData') {
          const n = m.target;
          if (tr.mine.get(n) === n.nodeValue) continue;
          tr.nodes.delete(n);
          tr.queue.add(n);
        } else for (const n of m.addedNodes) tr.queue.add(n);
      }
      tr.timer ||= setTimeout(() => { if (tr) { tr.timer = 0; flush(); } }, 600); // (not "once it is quiet": some pages never are)
    });
    tr.obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    report('done', { from, to: tr.to });
  });
  const restore = () => {
    if (!tr) return;
    const t = tr;
    tr = null;
    if (t.obs) t.obs.disconnect();
    clearTimeout(t.timer);
    for (const [n, orig] of t.nodes) if (t.mine.get(n) === n.nodeValue) n.nodeValue = orig;
    for (const [el, a, orig] of t.attrs) { try { el.setAttribute(a, orig); } catch { /* gone */ } }
    if (t.title) document.title = t.title;
  };
  ipcRenderer.on('sultan:translate-restore', () => { restore(); report('off'); });
}
