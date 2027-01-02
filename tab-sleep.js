// Tabs that sleep, and closed ones you open again: the page goes completely, and comes back where it was: same place on the page, same way back, and what
// you had typed. All of it stays in memory and is forgotten when you lock. When a tab may sleep: ui-control.js.
// main.js shares its state and helpers through ctx.
const { ipcMain, webContents } = require('electron');

module.exports = (ctx) => {
  const pages = new Map();  // tab -> { url, entries, index, session }
  const calls = new Set();  // pages that got the camera, the microphone or your screen
  let waking = null;        // the page that the next guest starts with
  const given = new Map();  // page that woke up -> what its sites kept for the tab, until each has it back
  const tabOf = (e, id) => {
    const wc = ctx.fromUI(e) ? webContents.fromId(Number(id)) : null;
    return wc && !wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents === e.sender ? wc : null;
  };

  // Every frame says why it should stay awake, or '', and hands over what its site keeps for this tab only (sessionStorage):
  // a sign-in or a basket may be in there. A page that doesn't answer in time is left alone
  const asked = new Map(); // question -> { id, answer }
  let question = 0;
  ipcMain.on('sultan:busy', (e, id, why, items) => { const q = asked.get(id); if (q && q.id === e.sender.id) q.answer(why, e.senderFrame?.origin, items); });
  function askPage(wc) {
    return new Promise((done) => {
      const id = ++question, frames = wc.mainFrame.framesInSubtree, session = new Map();
      let left = frames.length, timer = 0, reason = '';
      const end = () => { clearTimeout(timer); asked.delete(id); done({ why: reason || (left > 0 ? 'silent' : ''), session }); };
      timer = setTimeout(end, 1500);
      asked.set(id, { id: wc.id, answer: (why, origin, items) => {
        if (['text', 'film', 'storage'].includes(why) && reason !== 'text') reason = why;
        if (origin && origin !== 'null' && items && typeof items === 'object') session.set(origin, items);
        if (--left <= 0) end();
      } });
      for (const f of frames) { try { f.send('busy?', id); } catch { left--; } }
      if (left <= 0) end();
    });
  }
  ipcMain.handle('tab:busy', async (e, wcId) => {
    const wc = tabOf(e, wcId);
    if (!wc) return 'gone';
    if (wc.isCurrentlyAudible()) return 'sound';
    if (calls.has(wc.id)) return 'call';
    if (ctx.downloads.size) return 'download'; // it may come from this page
    if (ctx.shownForms.has(wc.id)) return 'form'; // loading it again would send the form again
    if (wc.isDevToolsOpened()) return 'tools';
    if (ctx.sitePerm(wc.getURL(), 'notifications') === 'allow') return 'messages';
    return (await askPage(wc)).why;
  });
  ipcMain.handle('tab:memory', (e) => {
    if (!ctx.fromUI(e)) return null;
    const m = process.getSystemMemoryInfo(); // KB. On Linux "free" leaves out what the system would give back at once
    return { freeMB: Math.round((m.available ?? m.free) / 1024), totalMB: Math.round(m.total / 1024) };
  });

  ipcMain.handle('tab:sleep', async (e, wcId, tab) => {
    const wc = tabOf(e, wcId);
    if (!wc || !Number.isSafeInteger(tab)) return;
    const { session } = await askPage(wc);
    if (wc.isDestroyed()) return;
    try { pages.set(tab, { session, url: wc.getURL(), entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() }); } catch { /* it starts again from its address */ }
  });
  // A closed tab can be opened again with its way back. The last 30 are kept; the answer to a form is not, it would be sent again
  const closed = [];
  const dropClosed = (left) => { while (closed.length > left) pages.delete(closed.shift()); };
  ipcMain.on('tab:closing', (e, wcId, tab) => {
    if (!ctx.fromUI(e) || !Number.isSafeInteger(tab)) return;
    const wc = tabOf(e, wcId); // none: it was asleep, and is kept already
    if (wc && !ctx.shownForms.has(wc.id)) try { pages.set(tab, { session: new Map(), url: wc.getURL(), entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() }); } catch { /* its address is enough */ }
    if (pages.has(tab)) { closed.push(tab); dropClosed(30); }
  });
  ipcMain.on('tab:forget-closed', (e) => { if (ctx.fromUI(e)) dropClosed(0); });
  ipcMain.on('tab:wake', (e, tab, url) => {
    if (!ctx.fromUI(e)) return;
    const page = pages.get(tab);
    pages.delete(tab);
    if (closed.includes(tab)) closed.splice(closed.indexOf(tab), 1);
    waking = page && page.url === url ? page : null;
  });
  ipcMain.on('tab:forget', (e, tab) => { if (ctx.fromUI(e)) pages.delete(tab); });

  return {
    // The guest of a waking tab starts empty and then gets its history back
    attaching: (params) => { if (waking && params.src === waking.url) { waking.ready = true; params.src = ''; } else waking = null; },
    attached: (wc) => {
      const page = waking;
      waking = null;
      if (!page?.ready) return;
      if (page.session.size) { const { id } = wc; given.set(id, page.session); wc.once('destroyed', () => given.delete(id)); }
      const plainly = () => { if (!wc.isDestroyed()) wc.loadURL(page.url).catch(() => {}); };
      try { wc.navigationHistory.restore({ entries: page.entries, index: page.index }).catch(() => {}); } catch { plainly(); }
    },
    // Camera, microphone or screen: a call, until the page goes
    inCall: (wc) => { if (calls.has(wc.id)) return; const { id } = wc, over = () => calls.delete(id); calls.add(id); wc.once('did-navigate', over); wc.once('destroyed', over); },
    // Asked for at the start of every frame, before the site's own code runs (ad-blocking.js, sultan:begin)
    sessionOf: (e) => { const all = given.get(e.sender.id), origin = all && e.senderFrame?.origin, items = all?.get(origin); if (items) all.delete(origin); return items; },
    forget: () => { pages.clear(); closed.length = 0; given.clear(); waking = null; },
  };
};
