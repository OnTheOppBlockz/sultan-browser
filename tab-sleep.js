// Tabs that sleep: the page goes completely, and comes back where it was: same place on the page, same way back, and what
// you had typed. All of it stays in memory and is forgotten when you lock. When a tab may sleep: ui-control.js.
// main.js shares its state and helpers through ctx.
const { ipcMain, webContents } = require('electron');

module.exports = (ctx) => {
  const pages = new Map();  // tab -> { url, entries, index }
  const calls = new Set();  // pages that got the camera, the microphone or your screen
  let waking = null;        // the page that the next guest starts with
  const tabOf = (e, id) => {
    const wc = ctx.fromUI(e) ? webContents.fromId(Number(id)) : null;
    return wc && !wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents === e.sender ? wc : null;
  };

  // Why this page should stay awake, or ''
  const asked = new Map(); // question -> { wc, answer }
  let question = 0;
  ipcMain.on('sultan:busy', (e, id, why) => { const q = asked.get(id); if (q && q.id === e.sender.id) q.answer(why); });
  // Every frame answers; a page that says nothing in time is left alone
  function askPage(wc) {
    return new Promise((done) => {
      const id = ++question, frames = wc.mainFrame.framesInSubtree;
      let left = frames.length, timer = 0;
      const end = (why) => { clearTimeout(timer); asked.delete(id); done(why); };
      timer = setTimeout(end, 1500, 'silent');
      asked.set(id, { id: wc.id, answer: (why) => { if (why === 'text' || why === 'film') end(why); else if (--left <= 0) end(''); } });
      for (const f of frames) { try { f.send('busy?', id); } catch { left--; } }
      if (left <= 0) end('');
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
    return askPage(wc);
  });
  ipcMain.handle('tab:memory', (e) => {
    if (!ctx.fromUI(e)) return null;
    const m = process.getSystemMemoryInfo(); // KB. On Linux "free" leaves out what the system would give back at once
    return { freeMB: Math.round((m.available ?? m.free) / 1024), totalMB: Math.round(m.total / 1024) };
  });

  ipcMain.on('tab:sleep', (e, wcId, tab) => {
    const wc = tabOf(e, wcId);
    if (!wc || !Number.isSafeInteger(tab)) return;
    try { pages.set(tab, { url: wc.getURL(), entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() }); } catch { /* it starts again from its address */ }
  });
  ipcMain.on('tab:wake', (e, tab, url) => {
    if (!ctx.fromUI(e)) return;
    const page = pages.get(tab);
    pages.delete(tab);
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
      const plainly = () => { if (!wc.isDestroyed()) wc.loadURL(page.url).catch(() => {}); };
      try { wc.navigationHistory.restore({ entries: page.entries, index: page.index }).catch(() => {}); } catch { plainly(); }
    },
    // Camera, microphone or screen: a call, until the page goes
    inCall: (wc) => { if (calls.has(wc.id)) return; const { id } = wc, over = () => calls.delete(id); calls.add(id); wc.once('did-navigate', over); wc.once('destroyed', over); },
    forget: () => { pages.clear(); waking = null; },
  };
};
