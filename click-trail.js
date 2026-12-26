'use strict';
// Tells a redirect you asked for from an ad that hijacks the tab. Many sites (video sites above all) send you to the real
// page in steps: you click, a short page in between opens, and that passes you on. Looking only at the last step, both are
// "a page that sends you to another site by itself". So Sultan remembers per tab how the page came to be: did it start with
// a click of yours, and has it shown anything since? A page that shows something and then sends you away is hijacking;
// one that never showed anything only passes on your click. The ad and scam lists are checked at every step all the same.
const HOPS = 3, WAIT = 15000;

module.exports = (ctx) => {
  const { ipcMain } = require('electron');
  const tabs = new Map(); // tab id -> { from, hops, before, shown, at }: from = the page you clicked on ('' = nobody clicked)
  const labelled = new Set(); // sites that say themselves that they are for adults (until Sultan locks)
  const key = (url) => { try { return ctx.siteKey(new URL(url).hostname); } catch { return ''; } };
  const pref = (url) => ctx.videoPrefs[key(url)] || {};
  const page = (id) => { if (!tabs.has(id)) tabs.set(id, { from: '', hops: 0, shown: false, at: 0 }); return tabs.get(id); };

  const tabOf = (e) => { try { return e.sender.getType() === 'webview' && e.senderFrame === e.sender.mainFrame ? e.sender : null; } catch { return null; } };
  // From guest-preload: the page has real content / carries the adult label of the industry. Answered at once, so they come before what follows
  ipcMain.on('page-shown', (e) => { const wc = tabOf(e); if (wc) page(wc.id).shown = true; e.returnValue = true; });
  ipcMain.on('page-adult', (e) => { const wc = tabOf(e), k = wc && key(wc.getURL()); if (k) labelled.add(k); e.returnValue = true; });

  return {
    // An adult site you are on because you want to be: its videos on other adult sites aren't ads
    adultPlace: (url) => { const k = key(url); return !!k && (labelled.has(k) || pref(url).adultOk === true || ctx.siteKind(url) === 'adult'); },
    maySendAway: (url) => pref(url).outOk === true,
    // You opened what Sultan had stopped on this site: from now on it may do that
    learn(from, to) {
      const k = key(from);
      if (!k || ctx.mode !== 'real' || !ctx.vaultKey) return;
      ctx.storeSitePreferences(k, { ...ctx.videoPrefs[k], outOk: true, ...(ctx.siteKind(to) === 'adult' ? { adultOk: true } : {}) });
      ctx.saveVault();
    },
    // A new page starts to load. from: the page whose link you clicked for this tab, '' otherwise
    starts(id, from) { const p = page(id); p.before = { from: p.from, hops: p.hops, shown: p.shown, at: p.at }; p.from = from; p.hops = 0; },
    arrives(id) { const p = page(id); p.shown = false; p.at = Date.now(); },
    since: (id) => { const p = page(id); return (p.before || p).at; },
    // A page leads somewhere. Returns the page you clicked on when this is only the next step of that click, otherwise ''
    leads(id, at, wanted) {
      const p = page(id), b = p.before || p;
      if (wanted) { p.from = at; p.hops = 0; return at; }
      if (!b.from || b.shown || b.hops >= HOPS || Date.now() - b.at > WAIT) { p.from = ''; return ''; }
      p.from = b.from; p.hops = b.hops + 1;
      return b.from;
    },
    // The navigation was stopped: the tab is still on the page it was on
    stopped(id) { const p = page(id); if (p.before) Object.assign(p, p.before); },
    gone(id) { tabs.delete(id); },
    forget() { labelled.clear(); tabs.clear(); },
  };
};
