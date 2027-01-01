// DownloadItem objects can disappear after 'done'. Keep only the final path
// or a retry URL in memory. The renderer can only refer to an existing id.
const pendingRetries = new WeakSet();
const cancelledItems = new WeakSet();
const liveItems = new WeakSet();
const cancellingItems = new WeakSet();
const failed = state => ['cancelled', 'interrupted', 'failed'].includes(state);

// The session reports an interruption as a still-active row. Use its existing
// Resume control; Electron owns the partial file, range request and validators.
// If the server cannot resume, Electron's resume() discards the old bytes.
// A resumable interrupted native handle is still an active transfer.
function running(item) {
  const state = item?.getState?.();
  return state === 'progressing' || (state === 'interrupted' && !!item.canResume?.());
}

function progressPaused(item, state) {
  liveItems.add(item);
  return !!(item.isPaused() || (state === 'interrupted' && item.canResume()));
}

function completionState(item, state) {
  if (state !== 'completed') return state;
  // Zero means unknown size (or a legitimate empty download). Use the
  // native counters; do not infer an expected length from the response URL.
  const total = item.getTotalBytes?.(), received = item.getReceivedBytes?.();
  if (Number.isSafeInteger(total) && total > 0 &&
      Number.isSafeInteger(received) && received !== total) return 'interrupted';
  // Native completion must also correspond to a real whole ordinary file.
  // Absent native counters means this is a non-native/test record; retain
  // the existing contract for that record. Do not follow a replacement link.
  if (!item.private && !item.stream && Number.isSafeInteger(received) && received >= 0) {
    try {
      const file = item.getSavePath(), stat = require('node:fs').lstatSync(file);
      if (!stat.isFile() || stat.size !== received) return 'interrupted';
    } catch { return 'interrupted'; }
  }
  return state;
}

function finished(item, state) {
  liveItems.delete(item);
  state = completionState(item, state);
  const file = state === 'completed' ? item.getSavePath() : '';
  let retry = '';
  if (failed(state) && !item.private && !item.stream && typeof item.getURLChain === 'function') {
    try {
      const chain = item.getURLChain();
      const last = item.getURL?.();
      const urls = [...chain, ...(last ? [last] : [])].map(value => new URL(value));
      if (urls.length && urls.every(url => ['https:', 'http:'].includes(url.protocol) &&
          !url.username && !url.password)) retry = urls[0].href;
    } catch { /* Missing or non-replayable addresses leave retry unavailable. */ }
  }
  return { getState: () => state, getSavePath: () => file, retry };
}

async function act(items, id, action, services) {
  const item = items.get(id);
  // Native completion can be queued after cancel() returns. Ignore subsequent controls
  // for that handle, but let the new terminal record be retried or forgotten normally.
  if (!item || cancellingItems.has(item)) return false;
  const state = item.getState();
  // Electron also reports 'interrupted' on updated before the terminal
  // done event. Keep the live item and its original destination in that case.
  const resumable = state === 'interrupted' && item.canResume?.();
  if (state === 'progressing' || resumable) {
    if (action === 'cancel') {
      // Cancellation can race with completion. Revoke consent before
      // invoking the native method, even if the transfer still finishes.
      // Late progress and queued checkbox events can arrive before done.
      cancelledItems.add(item);
      openRequests.delete(item);
      cancellingItems.add(item);
      try { item.cancel(); } catch (error) { cancellingItems.delete(item); throw error; }
    } else if (action === 'pause' && !resumable && !item.isPaused()) item.pause();
    else if (action === 'resume' && (resumable || item.canResume())) item.resume();
    else return false;
    return true;
  }
  if (liveItems.has(item)) return false; // Native handle is not a terminal record yet.
  if (action === 'forget') return items.delete(id);
  if (action === 'retry') {
    if (!failed(state) || !item.retry || item.private || item.stream || pendingRetries.has(item)) return false;
    pendingRetries.add(item);
    try {
      // Only the stored address for this id can re-enter will-download.
      const request = services.retry(item.retry);
      // downloadURL may return void. Keep the guard through the current
      // batch of IPC messages even when there's no promise to await.
      if (request === undefined) await new Promise(resolve => setImmediate(resolve));
      else await request;
      return true;
    } finally { pendingRetries.delete(item); }
  }
  if (state !== 'completed' || !item.getSavePath()) return false;
  const file = item.getSavePath();
  if (action === 'delete') {
    if (item.check !== 'threat') return false;
    await services.remove(file);
    return items.delete(id);
  }
  if (action === 'keep') { // your decision: the warning stays, but it can be opened
    if (item.check !== 'threat') return false;
    item.check = 'kept';
    return true;
  }
  if ((action === 'open' || action === 'drag') && ['checking', 'threat'].includes(item.check)) return false;
  if (action === 'open') return !(await services.open(file));
  if (action === 'show') services.show(file);
  else if (action === 'drag') services.drag(file);
  else return false;
  return true;
}

module.exports = { finished, act, progressPaused, running };

// Files go straight to one folder: Windows' own Downloads folder, or the one you chose. Only the native chooser
// supplies a path. An existing file is never overwritten: the new one gets a number.
const FRESH = { folder:'', ask:true };
function locationController({ load = () => FRESH, save = () => {}, standard = () => '' } = {}) {
  const prefs = new WeakMap(), attempts = new WeakMap();
  const pending = new Map();
  const prefOf = owner => prefs.get(owner) || { ...load() };
  const usable = folder => {
    const fs = require('node:fs');
    try { return !!folder && fs.statSync(folder).isDirectory() && (fs.accessSync(folder, fs.constants.W_OK), true); }
    catch { return false; }
  };
  async function change(owner, command, choose, current = () => true) {
    const prior = prefOf(owner);
    if (!current()) return null;
    if (command === 'read') return { ...prior, available: usable(prior.folder || standard()) };
    let next;
    // Every change (including a cancelled chooser) supersedes an older picker.
    const attempt = Symbol();
    attempts.set(owner, attempt);
    if (command === 'reset') next = { folder:'', ask:usable(standard()) ? prior.ask : true };
    else if (command === 'choose') {
      let result;
      try { result = await choose(); } catch { return null; }
      if (!current() || attempts.get(owner) !== attempt) return null;
      if (result.canceled || !result.filePaths?.[0]) return { ...prior, available: usable(prior.folder || standard()) };
      if (!usable(result.filePaths[0])) return null;
      next = { ...prior, folder:result.filePaths[0] };
    } else if (command === 'ask' || (command === 'automatic' && usable(prior.folder || standard()))) {
      next = { ...prior, ask:command === 'ask' };
    } else return null;
    if (!current() || attempts.get(owner) !== attempt) return null;
    // Persistence owns the durable settings: it must throw or return false
    // on failure. Never promote or report an uncommitted preference.
    prefs.set(owner, prior);
    try { if (save(next) === false) return null; }
    catch { return null; }
    prefs.set(owner, next);
    return { ...next, available: usable(next.folder || standard()) };
  }
  function apply(owner, item, name) {
    const pref = prefOf(owner), folder = pref.folder || standard();
    // Unusual names (also ones with hidden direction marks) get the normal save window, where you see them
    if (!folder || !name || name.startsWith('.') || /[<>:"/\\|?*\x00-\x1f\u200e\u200f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(name) ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(\.|$)/i.test(name)) return;
    const fs = require('node:fs');
    const path = require('node:path');
    try {
      if (!usable(folder)) return;
      const realFolder = fs.realpathSync(folder);
      // The Windows save dialog can offer another path/name for a long path.
      // Avoid silently creating a truncated or unsupported automatic name.
      const fits = file => path.basename(file).length <= 255 && file.length < 260;
      const defaultPath = path.join(realFolder, name);
      item.setSaveDialogOptions({ defaultPath: fits(defaultPath) ? defaultPath : realFolder });
      if (pref.ask || !fits(defaultPath)) return;
      const taken = file => {
        if (pending.has(file.toLowerCase())) return true;
        try { fs.lstatSync(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
      };
      const end = /^.+?((\.tar)?\.[^.]+)$/i.exec(name)?.[1] || '', stem = name.slice(0, name.length - end.length);
      let file = defaultPath;
      for (let n = 1; taken(file); n++) {
        if (n > 999) return;
        file = path.join(realFolder, stem + ' (' + n + ')' + end);
        if (!fits(file)) return;
      }
      const key = file.toLowerCase(), reservation = Symbol();
      pending.set(key, reservation);
      const release = () => { if (pending.get(key) === reservation) pending.delete(key); };
      try { item.once('done', release); item.setSavePath(file); } catch { release(); }
    } catch { /* Missing or read-only directory. Leave the normal dialog enabled. */ }
  }
  return { change, apply };
}
module.exports.locationController = locationController;

// Opt-in applies to one live item. A retry gets a new identity.
const openRequests = new WeakMap();
function eligibleImage(item) {
  if (cancelledItems.has(item)) return false;
  try {
    const mime = item.getMimeType();
    const matches = name => mime === 'image/png' ? /\.png$/i.test(name) :
      mime === 'image/jpeg' && /\.jpe?g$/i.test(name);
    return /^https:\/\//i.test(item.getURL()) && matches(item.getFilename()) &&
      !!item.getSavePath() && matches(item.getSavePath());
  } catch { return false; }
}

function requestOpen(item, enabled) {
  if (!item) return false;
  if (!enabled && openRequests.has(item)) return openRequests.delete(item);
  if (item.getState() !== 'progressing') return false;
  if (!enabled) { openRequests.delete(item); return true; }
  if (!eligibleImage(item)) return false;
  openRequests.set(item, item.getSavePath());
  return true;
}

async function openCompletedImage(item, state, current, open) {
  const selected = openRequests.get(item);
  if (!openRequests.delete(item) || completionState(item, state) !== 'completed' || !eligibleImage(item) || !current()) return;
  const file = item.getSavePath();
  if (file !== selected) return;
  const png = item.getMimeType() === 'image/png';
  const fs = require('node:fs/promises');
  const stat = await fs.lstat(file);
  if (!stat.isFile() || !current()) return;
  const handle = await fs.open(file, 'r');
  const signature = Buffer.from(png ? '89504e470d0a1a0a' : 'ffd8ff', 'hex');
  const bytes = Buffer.alloc(signature.length);
  try { await handle.read(bytes, 0, bytes.length, 0); }
  finally { await handle.close(); }
  if (!bytes.equals(signature)) return;
  const latest = await fs.lstat(file);
  if (!latest.isFile() || stat.dev !== latest.dev || stat.ino !== latest.ino ||
      stat.size !== latest.size || stat.mtimeMs !== latest.mtimeMs || !current()) return;
  if (await open(file)) throw Error('Open failed');
}
Object.assign(module.exports, { eligibleImage, requestOpen, openCompletedImage, requested:item => openRequests.has(item) });

// Programs, and files that can start one: asked about before they are kept
const RISKY_EXT = new Set([
  '.exe', '.msi', '.scr', '.bat', '.cmd', '.com', '.pif', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh',
  '.ps1', '.jar', '.apk', '.dll', '.hta', '.lnk', '.reg', '.cpl', '.msp', '.appx', '.msix', '.appxbundle', '.msixbundle', '.appinstaller', '.application',
  '.iso', '.img', '.vhd', '.vhdx', '.msc', '.chm', '.url', '.scf', '.wsc', '.sct', '.xll', '.diagcab', // disc images and Windows files that can start programs
  '.library-ms', '.search-ms', '.settingcontent-ms', '.theme', '.themepack', '.desktopthemepackfile', '.job', '.msh', '.rdp', '.website', '.gadget', '.hlp', '.ade', '.adp', '.accde', '.mde', '.inf', '.contact', '.ocx', '.sys', '.mst',
]);
module.exports.RISKY_EXT = RISKY_EXT;
