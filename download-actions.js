// DownloadItem objects can disappear after 'done'. Keep only the final path
// or a retry URL in memory. The renderer can only refer to an existing id.
function finished(item, state) {
  const file = state === 'completed' ? item.getSavePath() : '';
  let retry = '';
  if (state === 'cancelled' || state === 'interrupted') {
    try {
      const url = new URL(item.getURLChain()[0] || item.getURL());
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) retry = url.href;
    } catch { /* Blob and local downloads cannot be replayed. */ }
  }
  return { getState: () => state, getSavePath: () => file, retry };
}

async function act(items, id, action, services) {
  const item = items.get(id);
  if (!item) return false;
  const state = item.getState();
  if (action === 'forget' && state !== 'progressing') return items.delete(id);
  if (action === 'retry' && item.retry && ['cancelled', 'interrupted'].includes(state)) {
    services.retry(item.retry);
    return true;
  }
  if (state === 'progressing') {
    if (action === 'cancel') item.cancel();
    else if (action === 'pause' && !item.isPaused()) item.pause();
    else if (action === 'resume' && item.canResume()) item.resume();
    else return false;
    return true;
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
  const pending = new Set();
  async function change(owner, command, choose, current) {
    const saved = prefs.get(owner);
    const prior = saved || { folder:'', ask:true };
    let next;
    if (command === 'read') return prior;
    if (command === 'reset') next = { folder:'', ask:true };
    else if (command === 'choose') {
      const result = await choose();
      if (!current() || prefs.get(owner) !== saved) return null;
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
    if (!pref?.folder || !name || name.startsWith('.') || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) ||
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
      pending.add(key);
      item.once('done', () => pending.delete(key));
      try { item.setSavePath(file); } catch { pending.delete(key); }
    } catch { /* Missing or read-only directory. Leave the normal dialog enabled. */ }
  }
  return { change, apply };
}
module.exports.locationController = locationController;
