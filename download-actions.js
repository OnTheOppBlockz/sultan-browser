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
