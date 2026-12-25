// DownloadItem objects can disappear after 'done'. Keep only the final path
// or a retry URL in memory. The renderer can only refer to an existing id.
const pendingRetries = new WeakSet();
const cancelledItems = new WeakSet();
const failed = state => ['cancelled', 'interrupted', 'failed'].includes(state);

function finished(item, state) {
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
  if (!item) return false;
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
      item.cancel();
    } else if (action === 'pause' && !resumable && !item.isPaused()) item.pause();
    else if (action === 'resume' && (resumable || item.canResume())) item.resume();
    else return false;
    return true;
  }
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
  if (action === 'open') return !(await services.open(file));
  if (action === 'show') services.show(file);
  else if (action === 'drag') services.drag(file);
  else return false;
  return true;
}

module.exports = { finished, act };

// A download folder belongs to the unlocked window. Only the native chooser
// supplies a path. Falling back to the Save dialog must never overwrite a file.
function locationController() {
  const prefs = new WeakMap();
  const pending = new Map();
  async function change(owner, command, choose, current) {
    const saved = prefs.get(owner);
    const prior = saved || { folder:'', ask:true };
    let next;
    if (command === 'read') return prior;
    if (command === 'reset') next = { folder:'', ask:true };
    else if (command === 'choose') {
      // Invalidate older pickers even if this one is cancelled or rejects.
      const snapshot = { ...prior };
      prefs.set(owner, snapshot);
      const result = await choose();
      if (!current() || prefs.get(owner) !== snapshot) return null;
      if (result.canceled || !result.filePaths?.[0]) return prior;
      next = { folder:result.filePaths[0], ask:true };
    } else if (command === 'ask' || (command === 'automatic' && prior.folder)) {
      next = { ...prior, ask:command === 'ask' };
    } else return null;
    prefs.set(owner, next);
    return next;
  }
  function apply(owner, item, name) {
    const pref = prefs.get(owner);
    if (!pref?.folder || !name || name.startsWith('.') || /[<>:"/\\|?*\x00-\x1f\u200e\u200f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(name) ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(\.|$)/i.test(name)) return;
    const fs = require('node:fs');
    const path = require('node:path');
    const file = path.join(pref.folder, name);
    const key = file.toLowerCase();
    try {
      if (!fs.statSync(pref.folder).isDirectory()) return;
      fs.accessSync(pref.folder, fs.constants.W_OK);
      item.setSaveDialogOptions({ defaultPath:file });
      if (pref.ask || pending.has(key) || !/\.(pdf|png|jpe?g|gif|webp|mp3|wav|mp4|webm|txt)$/i.test(name)) return;
      try { fs.lstatSync(file); return; } catch (error) { if (error.code !== 'ENOENT') return; }
      const reservation = Symbol();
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
  if (!openRequests.delete(item) || state !== 'completed' || !eligibleImage(item) || !current()) return;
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
