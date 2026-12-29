// Staying signed in, and workspaces with sign-ins of their own ("spaces"). Space 0 is the ordinary one every other tab uses.
// Each space has its own engine session in memory (cookies, site storage, cache). They all go through the same set-up, so
// blocking, permissions and download checks are the same everywhere. What is kept between unlocks lies in the vault.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session } = require('electron');

module.exports = (ctx, setUp) => {
  const slots = new Map();   // workspace id -> number of its engine session
  const sessions = new Map(); // that number -> the session, set up once and used again after it was emptied
  const emptying = new Set();
  const main = () => session.fromPartition(ctx.PARTITION);
  const nameOf = (slot) => 'sultan-space-' + slot;
  const own = (id) => ctx.mode === 'real' && !!ctx.vaultKey && ctx.workspaceList.some((w) => w.id === id && w.own === true);

  function sessionOf(id) {
    if (!id) return main();
    if (!own(id)) return null;
    let slot = slots.get(id);
    if (!slot) {
      slot = 1;
      while (emptying.has(slot) || [...slots.values()].includes(slot)) slot++;
      slots.set(id, slot);
    }
    if (!sessions.has(slot)) {
      const ses = session.fromPartition(nameOf(slot));
      sessions.set(slot, ses);
      setUp(ses);
      watch(ses);
    }
    return sessions.get(slot);
  }
  // The window asks for "space:3". Anything that is no space gets the ordinary session, a space that is gone gets nothing:
  // a page meant for it must never open with your other sign-ins.
  function partitionFor(asked) {
    const id = /^space:(\d+)$/.exec(String(asked));
    if (!id) return ctx.PARTITION;
    return sessionOf(Number(id[1])) && Number(id[1]) ? nameOf(slots.get(Number(id[1]))) : '';
  }
  function idOf(ses) {
    if (ses === main()) return 0;
    for (const [id, slot] of slots) if (sessions.get(slot) === ses) return id;
    return -1;
  }
  const open = () => [[0, main()], ...[...slots].map(([id, slot]) => [id, sessions.get(slot)])];
  const everySession = () => [main(), ...sessions.values()];
  async function empty(ses) { await ses.clearStorageData(); await ses.clearCache(); await ses.clearAuthCache(); }

  /* ---- what is kept ---- */
  function kept(id) {
    if (!id) return { get cookies() { return ctx.siteCookies; }, set cookies(v) { ctx.siteCookies = v; }, get storage() { return ctx.siteStorage; }, set storage(v) { ctx.siteStorage = v; } };
    return ctx.spaceData[id] ||= { cookies: [], storage: {} };
  }
  const hasKept = () => [0, ...Object.keys(ctx.spaceData).map(Number)].some((id) => kept(id).cookies.length || Object.keys(kept(id).storage).length);
  function forgetKept() { ctx.siteCookies = []; ctx.siteStorage = {}; ctx.spaceData = {}; }
  // "Forget me on this site" was switched on: its sign-ins go from every space
  function forgetSites() {
    for (const id of [0, ...Object.keys(ctx.spaceData).map(Number)]) {
      const k = kept(id);
      k.cookies = k.cookies.filter((c) => !ctx.forgetSite(c.domain));
      for (const o of Object.keys(k.storage)) { try { if (ctx.forgetSite(new URL(o).hostname)) delete k.storage[o]; } catch { /* skip */ } }
    }
  }
  // Workspaces were changed: a space that is gone, or no longer has its own sign-ins, is forgotten and emptied
  // `save` writes the vault. When that fails, nothing here has changed.
  function tidy(save) {
    const before = { ...ctx.spaceData };
    for (const id of Object.keys(ctx.spaceData).map(Number)) if (!own(id)) delete ctx.spaceData[id];
    try { save(); } catch (e) { ctx.spaceData = before; throw e; }
    for (const [id, slot] of [...slots]) if (!own(id)) {
      slots.delete(id); emptying.add(slot);
      const ses = sessions.get(slot);
      // twice: a page that was just closing may still write something. A session that can't be emptied is never used again.
      empty(ses).catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1500))).then(() => empty(ses)).then(() => emptying.delete(slot), () => {});
    }
    for (const [id, space] of downloadedIn) if (space && !own(space)) downloadedIn.set(id, -1);
  }
  // Locked: every space is emptied (the ordinary one by main.js). The vault keeps what is needed to sign in again.
  async function wipe() { slots.clear(); await Promise.all([...sessions].map(([slot, ses]) => empty(ses).catch(() => emptying.add(slot)))); }
  function read(data) {
    const out = {};
    if (data && typeof data === 'object' && !Array.isArray(data)) for (const [id, x] of Object.entries(data)) {
      if (!/^[1-9]\d{0,2}$/.test(id) || !x || typeof x !== 'object') continue;
      out[id] = { cookies: Array.isArray(x.cookies) ? x.cookies : [], storage: x.storage && typeof x.storage === 'object' && !Array.isArray(x.storage) ? x.storage : {} };
    }
    return out;
  }

  /* ---- cookies ---- */
  let netCrashes = 0, keepTimer = null, keepSoonTimer = null, lastKeep = 0;
  let collectionEpoch = 0, lockCollection = null;
  let back = Promise.resolve(true); // true once the sign-ins are back. Until then the cookies in the engine are incomplete and are never saved.
  const busy = () => ctx.wiping || ctx.quitting || ctx.mode !== 'real' || !ctx.vaultKey;
  function bringBack(wait = 0) { back = tryBack(wait); return back; }
  async function tryBack(wait) {
    const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
    await Promise.race([ctx.wiping, pause(15000)]); // locking may still be erasing the session
    for (let i = 0; i < 6; i++) {
      if (i || wait) await pause(i ? 500 : wait);
      if (await Promise.race([restore().then(() => true, () => false), pause(3000)])) return true;
    }
    return false;
  }
  function afterNetCrash() { netCrashes++; bringBack(100); } // right after the crash the engine may never answer, so it tries again until it does
  async function keep(token = null) {
    const epoch = collectionEpoch, key = ctx.vaultKey;
    // Ignore a periodic collection already awaiting the engine when lock starts,
    // or a lock collection that outlives its time limit or vault session.
    const current = () => epoch === collectionEpoch && key === ctx.vaultKey &&
      (token ? lockCollection === token : !lockCollection) && !busy();
    const commit = () => { if (token) token.dirty = true; else ctx.saveVault(); };
    if (!(await back) || !current()) return;
    const crashes = netCrashes;
    lastKeep = Date.now();
    if (!ctx.settings.keepSignedIn) { if (hasKept()) { forgetKept(); commit(); } return; }
    const now = [];
    for (const [id, ses] of open()) {
      let list = [];
      try { list = await ses.cookies.get({}); } catch { return; }
      now.push([id, ses, list.filter((c) => c && c.name && c.domain && String(c.value).length < 8192 && !ctx.forgetSite(c.domain)).slice(0, 4000).map((c) => ({
        name: c.name, value: c.value, domain: c.domain, hostOnly: !!c.hostOnly, path: c.path || '/', secure: !!c.secure,
        httpOnly: !!c.httpOnly, sameSite: c.sameSite || 'unspecified', ...(c.session || !c.expirationDate ? {} : { expirationDate: c.expirationDate }),
      }))]);
    }
    if (!current() || crashes !== netCrashes) return; // locked, closed or crashed meanwhile
    let changed = ctx.unsaved;
    for (const [id, ses, next] of now) {
      if (idOf(ses) !== id || JSON.stringify(next) === JSON.stringify(kept(id).cookies)) continue; // (the space may be gone by now)
      kept(id).cookies = next;
      changed = true;
    }
    if (changed) commit();
  }
  async function restore() {
    if (ctx.mode !== 'real' || !ctx.vaultKey || !ctx.settings.keepSignedIn) return;
    const now = Date.now() / 1000;
    await Promise.all([0, ...ctx.workspaceList.filter((w) => w.own === true).map((w) => w.id)].flatMap((id) => {
      const jar = sessionOf(id).cookies;
      return kept(id).cookies.map(async (c) => {
        if (c.expirationDate && c.expirationDate < now) return;
        if (ctx.forgetSite(c.domain)) return;
        const host = String(c.domain).replace(/^\./, '');
        const details = { url: (c.secure ? 'https://' : 'http://') + host + (c.path || '/'), name: c.name, value: c.value, path: c.path || '/',
          secure: c.secure, httpOnly: c.httpOnly, sameSite: ['unspecified', 'no_restriction', 'lax', 'strict'].includes(c.sameSite) ? c.sameSite : 'unspecified' };
        if (!c.hostOnly) details.domain = c.domain;
        if (c.expirationDate) details.expirationDate = c.expirationDate;
        try { await jar.set(details); } catch { /* a cookie the engine won't take back is skipped */ }
      });
    }));
  }
  const watched = new WeakSet();
  // a sign-in (or sign-out) is kept a few seconds after it happens, so even a crash or a power cut can't lose it
  function watch(ses) {
    if (watched.has(ses)) return;
    watched.add(ses);
    ses.cookies.on('changed', () => {
      if (ctx.mode !== 'real' || !ctx.vaultKey || !ctx.settings.keepSignedIn) return;
      // a few seconds after the change, but not more often than every 30 seconds (sites change cookies constantly)
      if (keepSoonTimer) return;
      const wait = Math.max(4000, lastKeep + 30000 - Date.now());
      keepSoonTimer = setTimeout(() => { keepSoonTimer = null; keep().catch(() => {}); }, wait);
    });
  }
  function startKeeping() {
    clearInterval(keepTimer);
    keepTimer = setInterval(() => { keep().catch(() => {}); }, 2 * 60 * 1000);
    watch(main());
  }
  function cancelSoon() { clearTimeout(keepSoonTimer); keepSoonTimer = null; }

  /* ---- sites' own storage (localStorage): some sites keep your sign-in there instead of in a cookie (Discord, for one) ---- */
  // The page script hands it over now and then; it's given back before the site's own code runs at the next visit.
  const STORAGE_MAX_SITE = 2 * 1024 * 1024, STORAGE_MAX_SITES = 150, STORAGE_MAX_TOTAL = 16 * 1024 * 1024;
  let storageTimer = null;
  const saveSoon = () => { if (lockCollection) { lockCollection.dirty = true; return; } storageTimer ||= setTimeout(() => { storageTimer = null; try { if (ctx.vaultKey && ctx.mode === 'real') ctx.saveVault(); } catch { /* next save */ } }, 30000); }; // (and always when Sultan locks or closes)
  function flushStorage() { if (!storageTimer) return; dropStorageTimer(); try { ctx.saveVault(); } catch { /* best effort */ } }
  function dropStorageTimer() { clearTimeout(storageTimer); storageTimer = null; }
  function beginLockCollection() {
    collectionEpoch++;
    cancelSoon();
    const token = lockCollection = { dirty: !!storageTimer };
    dropStorageTimer();
    return token;
  }
  function finishLockCollection(token) {
    if (lockCollection !== token) return false;
    collectionEpoch++;
    lockCollection = null;
    return token.dirty;
  }
  const senderOrigin = (e) => { try { return new URL(e.senderFrame.url).origin; } catch { return ''; } };
  const storageOf = (e) => {
    if (e.sender.getType() !== 'webview' || ctx.mode !== 'real' || !ctx.vaultKey || !ctx.settings.keepSignedIn) return null;
    const id = idOf(e.sender.session);
    return id < 0 ? null : kept(id).storage;
  };
  ipcMain.on('sultan:storage-get', (e) => {
    let out = null;
    try {
      const origin = senderOrigin(e), storage = storageOf(e);
      if (storage && /^https:/.test(origin) && storage[origin] && !ctx.forgetSite(new URL(origin).hostname)) out = storage[origin].items;
    } catch { /* nothing to give back */ }
    e.returnValue = out;
  });
  ipcMain.on('sultan:storage-keep', (e, items) => {
    try {
      const origin = senderOrigin(e), storage = storageOf(e);
      if (!storage || !/^https:/.test(origin)) return;
      if (ctx.forgetSite(new URL(origin).hostname)) { if (storage[origin]) { delete storage[origin]; saveSoon(); } return; }
      if (!items || typeof items !== 'object' || Array.isArray(items)) return;
      const clean = {};
      let size = 0;
      for (const [k, v] of Object.entries(items)) { if (typeof v !== 'string') continue; size += k.length + v.length; clean[k] = v; }
      if (size > STORAGE_MAX_SITE) return;
      const had = storage[origin];
      if (!Object.keys(clean).length) { if (!had) return; delete storage[origin]; }
      else {
        if (!ctx.unsaved && had && JSON.stringify(had.items) === JSON.stringify(clean)) return;
        storage[origin] = { items: clean, at: Date.now() };
        const keys = Object.keys(storage);
        // the sites you used least recently make room when there are too many or it gets too big
        keys.sort((a, b) => storage[a].at - storage[b].at);
        const sizeOf = (k) => Object.entries(storage[k].items).reduce((n, [x, y]) => n + x.length + y.length, 0);
        let total = keys.reduce((n, k) => n + sizeOf(k), 0);
        for (const k of keys) {
          if (Object.keys(storage).length <= STORAGE_MAX_SITES && total <= STORAGE_MAX_TOTAL) break;
          if (k === origin) continue;
          total -= sizeOf(k); delete storage[k];
        }
      }
      saveSoon();
    } catch { /* ignore */ }
  });

  // "Try again" on a failed download asks with the sign-ins it was started with
  const downloadedIn = new Map();
  function noteDownload(id, ses) { downloadedIn.set(id, idOf(ses)); }
  const downloadSession = (id) => { const space = downloadedIn.get(id); return space >= 0 ? sessionOf(space) : null; };
  app.on('quit', () => clearInterval(keepTimer));

  return { sessionOf, partitionFor, idOf, everySession, tidy, wipe, read, hasKept, forgetKept, forgetSites, bringBack, afterNetCrash, keep, startKeeping, cancelSoon, flushStorage, dropStorageTimer, beginLockCollection, finishLockCollection, noteDownload, downloadSession };
};
