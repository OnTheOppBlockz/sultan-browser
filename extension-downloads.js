// Files an extension saves ("downloads" permission). They go through Sultan's own downloads: your folder, the list, the
// question about programs and the virus check. An extension sees only its own files, and never where they lie.
const { allowsHost } = require('./extension-files');
const LIMIT = 64 * 1024 * 1024, AT_ONCE = 20;
// "pictures/2027/cat.jpg" -> "cat.jpg": the folder is yours to choose
const cleanName = (name) => String(name || '').split(/[\\/]/).pop().replace(/[<>:"|?*\x00-\x1f]/g, '_').trim().slice(0, 200);

module.exports = function extensionDownloads({ save, emit, fail, has }) {
  const files = new WeakMap(); // extension -> Map of its files
  const mine = (x) => { if (!files.has(x)) files.set(x, new Map()); return files.get(x); };
  const allowed = (x) => { if (!has(x, 'downloads')) fail('The extension has no permission for downloads.'); };
  const out = ({ cancel, ...file }) => ({ ...file });
  return {
    'downloads.download': async (x, options) => {
      allowed(x);
      const url = options && typeof options.url === 'string' ? options.url : '';
      if (url.length > LIMIT * 1.4 || !/^(https?:\/\/|data:)/i.test(url)) fail('Invalid URL.');
      // An address can carry data away, so "only on sites I choose" counts here too
      if (x.limited && !/^data:/i.test(url) && !allowsHost(x.m, url)) fail('The extension has no permission for this site.');
      if (options.method && options.method !== 'GET') fail('Not supported in Sultan: ' + String(options.method).slice(0, 10));
      if ([...mine(x).values()].filter((f) => f.state === 'in_progress').length >= AT_ONCE) fail('Too many downloads at once.');
      return new Promise((done, no) => {
        const timer = setTimeout(() => no(new Error('The download did not start.')), 15000); timer.unref?.();
        save(url, cleanName(options.filename), (news) => {
          clearTimeout(timer);
          if (news.refused) return no(new Error('USER_CANCELED'));
          let file = mine(x).get(news.id);
          if (!file) {
            file = { id: news.id, url: url.startsWith('data:') ? 'data:' : url, filename: news.name, state: 'in_progress', startTime: new Date().toISOString(), paused: false, exists: true, danger: 'safe', incognito: false, bytesReceived: 0, totalBytes: -1, fileSize: -1, cancel: news.cancel };
            mine(x).set(file.id, file);
            emit('downloads.onCreated', () => [out(file)], x);
            return done(file.id);
          }
          Object.assign(file, { bytesReceived: news.received, totalBytes: news.total || -1, fileSize: news.total || -1 });
          const current = { completed: 'complete', cancelled: 'interrupted', interrupted: 'interrupted' }[news.state];
          if (!current || current === file.state) return;
          const previous = file.state; file.state = current;
          if (current === 'interrupted') file.error = news.state === 'cancelled' ? 'USER_CANCELED' : 'NETWORK_FAILED';
          emit('downloads.onChanged', () => [{ id: file.id, state: { previous, current }, ...(file.error ? { error: { current: file.error } } : {}) }], x);
        });
      });
    },
    'downloads.search': async (x, query) => {
      allowed(x);
      const q = query || {};
      return [...mine(x).values()].filter((f) => ['id', 'state', 'url', 'filename'].every((k) => q[k] === undefined || q[k] === null || q[k] === f[k])).reverse().slice(0, Number(q.limit) || 1000).map(out);
    },
    'downloads.cancel': async (x, id) => { allowed(x); const f = mine(x).get(id); if (f && f.state === 'in_progress') f.cancel(); },
    'downloads.erase': async (x, query) => { allowed(x); const ids = [...mine(x).values()].filter((f) => f.state !== 'in_progress' && (query?.id === undefined || query.id === f.id)).map((f) => f.id); for (const id of ids) mine(x).delete(id); return ids; },
  };
};
module.exports.cleanName = cleanName;
