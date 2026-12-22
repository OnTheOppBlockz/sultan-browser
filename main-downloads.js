// Domain functions. The composition root supplies live references to shared state.
module.exports = function createDownloads(deps) {

function noteStream(wcId, url) {
  if (!wcId) return;
  const list = (deps.streamsSeen.get(wcId) || []).filter((s) => s.url !== url);
  list.push({ url, at: Date.now() });
  deps.streamsSeen.set(wcId, list.slice(-12));
}

function parsePlaylist(text, base) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U') return null;
  const abs = (u) => new URL(u, base).href;
  const attrs = (line) => {
    const out = {};
    for (const m of line.replace(/^#[^:]*:/, '').matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) out[m[1]] = m[2].replace(/^"|"$/g, '');
    return out;
  };
  const pl = { variants: [], audio: [], segments: [], keyed: false, ended: false, map: null, byteRange: false, duration: 0 };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('#EXT-X-STREAM-INF')) {
      const a = attrs(l);
      const uri = lines[i + 1] && !lines[i + 1].startsWith('#') ? lines[++i] : null;
      if (uri) pl.variants.push({ url: abs(uri), bandwidth: Number(a.BANDWIDTH) || 0, height: Number((a.RESOLUTION || '').split('x')[1]) || 0, audio: a.AUDIO || '' });
    } else if (l.startsWith('#EXT-X-MEDIA') && /TYPE=AUDIO/.test(l)) {
      const a = attrs(l);
      if (a.URI) pl.audio.push({ group: a['GROUP-ID'] || '', url: abs(a.URI), def: a.DEFAULT === 'YES' });
    } else if (l.startsWith('#EXT-X-KEY') || l.startsWith('#EXT-X-SESSION-KEY')) {
      if (!/METHOD=NONE/.test(l)) pl.keyed = true;
    } else if (l.startsWith('#EXT-X-MAP')) {
      const a = attrs(l);
      if (a.URI) pl.map = abs(a.URI);
    } else if (l.startsWith('#EXT-X-BYTERANGE')) {
      pl.byteRange = true;
    } else if (l.startsWith('#EXTINF:')) {
      const d = parseFloat(l.slice(8)) || 0;
      pl.duration += d;
      (pl.durations = pl.durations || []).push(d);
    } else if (l === '#EXT-X-ENDLIST') {
      pl.ended = true;
    } else if (!l.startsWith('#')) {
      pl.segments.push(abs(l));
    }
  }
  return pl;
}

async function fetchStreamPart(ses, url, referrer, asText, signal) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal && signal.aborted) throw new Error('cancelled');
    try {
      // Sent like the page's own player would: with the page as referrer and origin
      let origin = '';
      try { origin = new URL(referrer).origin; } catch { /* no page */ }
      const headers = referrer ? { Referer: referrer, ...(origin && origin !== new URL(url).origin ? { Origin: origin } : {}) } : {};
      const r = await ses.fetch(url, { credentials: 'include', headers, referrer: referrer || undefined, signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return asText ? await r.text() : Buffer.from(await r.arrayBuffer());
    } catch (err) {
      if (signal && signal.aborted) throw new Error('cancelled');
      lastErr = err; await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// Works out which stream the tab is playing and checks it can be saved. A page can load several
// (hover previews, ads), so the longest one is taken to be the video you're watching.
async function pickStream(ses, wcId, pageUrl, allowSeparate) {
  const seen = (deps.streamsSeen.get(wcId) || []).slice().reverse().slice(0, 8);
  if (!seen.length) return { error: 'No streamed video found. Start the video playing, then try again.' };
  const read = async (url) => { try { return parsePlaylist(await fetchStreamPart(ses, url, pageUrl, true), url); } catch { return null; } };
  const lists = new Map(); // url -> parsed playlist
  for (const s of seen) if (!lists.has(s.url)) { const pl = await read(s.url); if (pl) lists.set(s.url, pl); }
  // Quality of each variant, from the master playlists that list them
  const heightOf = new Map();
  const soundOf = new Map();   // picture-only variant -> its separate sound playlist
  const notMain = new Set();   // sound playlists, and picture-only ones we can't use
  let problem = null;
  for (const pl of [...lists.values()].filter((p) => p.variants.length)) {
    if (pl.keyed) { problem = problem || 'encrypted'; continue; }
    const best = pl.variants.slice().sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth))[0];
    for (const a of pl.audio) notMain.add(a.url);
    const group = best.audio ? pl.audio.filter((a) => a.group === best.audio) : [];
    if (group.length) {
      if (!allowSeparate) { for (const v of pl.variants) notMain.add(v.url); problem = problem || 'audio'; continue; }
      const sound = group.find((a) => a.def) || group[0];
      soundOf.set(best.url, sound.url);
      if (!lists.has(sound.url)) { const m = await read(sound.url); if (m) lists.set(sound.url, m); }
    }
    for (const v of pl.variants) heightOf.set(v.url, { height: v.height, bandwidth: v.bandwidth, best: v === best });
    if (!lists.has(best.url)) { const m = await read(best.url); if (m) lists.set(best.url, m); }
  }
  const candidates = [...lists.entries()].filter(([url, pl]) => pl.segments.length && !notMain.has(url))
    .map(([url, pl]) => ({ url, pl, height: (heightOf.get(url) || {}).height || 0, bandwidth: (heightOf.get(url) || {}).bandwidth || 0,
      sound: soundOf.has(url) && lists.get(soundOf.get(url)) ? { url: soundOf.get(url), pl: lists.get(soundOf.get(url)) } : null }));
  // Longest first (rounded, so two qualities of the same video tie), then the best quality
  candidates.sort((a, b) => (Math.round(b.pl.duration) - Math.round(a.pl.duration)) || (b.height - a.height) || (b.bandwidth - a.bandwidth));
  const media = candidates[0];
  if (!media) {
    if (problem === 'encrypted') return { error: 'This video is encrypted, so it can’t be saved.' };
    if (problem === 'audio') return { error: 'This site sends the sound separately from the picture. Save it to Private videos instead: Sultan plays both together there.' };
    return { error: 'The video couldn’t be read. Try again while it plays.' };
  }
  if (media.pl.keyed) return { error: 'This video is encrypted, so it can’t be saved.' };
  if (media.pl.byteRange) return { error: 'This video is stored in a way Sultan can’t save yet.' };
  if (!media.pl.ended) return { error: 'This is a live stream, so it can\u2019t be saved.' };
  if (media.sound && (media.sound.pl.keyed || !media.sound.pl.ended || media.sound.pl.byteRange)) return { error: 'The sound of this video can\u2019t be saved.' };
  return { media };
}

// Reads bytes [start, end] of a private video, decrypting only the pieces needed
async function readVideoRange(entry, start, end, fd, key) { // entry: { id, size } of one stored file
  const out = [];
  for (let n = Math.floor(start / deps.PIECE); n * deps.PIECE <= end; n++) {
    const plainLen = Math.min(deps.PIECE, entry.size - n * deps.PIECE);
    const stored = Buffer.alloc(plainLen + 28);
    await fd.read(stored, 0, stored.length, n * deps.PIECE_STORED);
    const d = deps.crypto.createDecipheriv('aes-256-gcm', key, stored.subarray(0, 12));
    d.setAAD(deps.pieceAad(entry.id, n));
    d.setAuthTag(stored.subarray(12 + plainLen));
    const plain = Buffer.concat([d.update(stored.subarray(12, 12 + plainLen)), d.final()]);
    const from = Math.max(0, start - n * deps.PIECE);
    const to = Math.min(plainLen, end - n * deps.PIECE + 1);
    out.push(plain.subarray(from, to));
  }
  return Buffer.concat(out);
}

function registerVideoProtocol() {
  const ses = deps.session.fromPartition(deps.PARTITION);
  ses.protocol.handle('sultan-video', async (req) => {
    const notFound = () => new Response('Not available', { status: 404 });
    if (deps.mode !== 'real' || !deps.vaultKey) return notFound(); // locked or decoy: nothing plays
    if (/^https?:/i.test(req.referrer || '')) return notFound(); // a web page can't embed your videos
    let id; let what;
    try { [, id, what] = new URL(req.url).pathname.split('/'); } catch { return notFound(); }
    const entry = deps.privateVideos.find((v) => v.id === id);
    if (!entry) return notFound();
    const page = (body, type) => new Response(body, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
    if (what === 'play') return page(playerPage(entry), 'text/html; charset=utf-8');
    if (what === 'player.js') {
      try { return page(await deps.fs.promises.readFile(require.resolve('hls.js/dist/hls.min.js')), 'text/javascript'); } catch { return notFound(); }
    }
    if (what === 'master.m3u8' && entry.sound) {
      return page('#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Sound",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,AUDIO="a"\nindex.m3u8\n', 'application/vnd.apple.mpegurl');
    }
    if (what === 'index.m3u8' || (what === 'audio.m3u8' && entry.sound)) {
      if (!entry.hls) return notFound();
      const lay = what === 'audio.m3u8' ? entry.sound : entry.hls;
      const dataName = what === 'audio.m3u8' ? 'adata' : 'data';
      // A playlist of the original pieces, as byte ranges of the one stored file
      const lines = ['#EXTM3U', '#EXT-X-VERSION:6', '#EXT-X-PLAYLIST-TYPE:VOD',
        '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(1, ...lay.parts.map((x) => x[0])))];
      let off = 0;
      if (lay.init) { lines.push('#EXT-X-MAP:URI="' + dataName + '",BYTERANGE="' + lay.init + '@0"'); off = lay.init; }
      for (const [dur, len] of lay.parts) { lines.push('#EXTINF:' + dur.toFixed(3) + ',', '#EXT-X-BYTERANGE:' + len + '@' + off, dataName); off += len; }
      lines.push('#EXT-X-ENDLIST');
      return page(lines.join('\n') + '\n', 'application/vnd.apple.mpegurl');
    }
    const file = what === 'adata' && entry.sound ? { id: entry.id + '-a', size: entry.sound.size } : { id: entry.id, size: entry.size };
    const size = file.size;
    let start = 0; let end = size - 1; let partial = false;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (m) {
      partial = true;
      if (m[1]) start = Number(m[1]);
      if (m[2]) end = Math.min(size - 1, Number(m[2]));
      if (!m[1] && m[2]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
      end = Math.min(end, start + 8 * deps.PIECE - 1); // answer in pieces of up to 8 MB; the player asks for more
    }
    let fd;
    try {
      fd = await deps.fs.promises.open(deps.videoFile(file.id), 'r');
      const body = await readVideoRange(file, start, end, fd, deps.videoKey(file.id));
      const headers = { 'Content-Type': what === 'adata' ? 'audio/mp4' : entry.mime || 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(body.length), 'Cache-Control': 'no-store' };
      if (partial) headers['Content-Range'] = 'bytes ' + start + '-' + (start + body.length - 1) + '/' + size;
      return new Response(body, { status: partial ? 206 : 200, headers });
    } catch { return notFound(); } finally { if (fd) await fd.close().catch(() => {}); }
  });
}

// The page a private video plays in (served from the same private address, so nothing else can read it)
function playerPage(entry) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(entry.title)}</title>
<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain;background:#000;outline:none}</style></head>
<body><video id="v" controls autoplay></video>
${entry.hls ? '<script src="player.js"></script>' : ''}
<script>
const v = document.getElementById('v');
${entry.hls
    ? "if (window.Hls && Hls.isSupported()) { const h = new Hls({ enableWorker: false }); h.loadSource('" + (entry.sound ? 'master' : 'index') + ".m3u8'); h.attachMedia(v); } else { v.src = 'index.m3u8'; }"
    : "v.src = 'data';"}
// Carry on where you stopped last time
const resumeAt = ${Number(entry.pos) || 0};
if (resumeAt > 0) v.addEventListener('loadedmetadata', () => { if (resumeAt < v.duration - 15) v.currentTime = resumeAt; }, { once: true });
</script></body></html>`;
}

function addPrivateVideo(entry) {
  deps.privateVideos.unshift(entry);
  deps.saveVault();
  if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('videos-changed', deps.privateVideos);
}

function trackDownload(item, onDone) {
  const id = ++deps.downloadSeq;
  deps.downloads.set(id, item);
  const started = Date.now();
  const report = (state) => {
    if (!deps.mainWin || deps.mainWin.isDestroyed() || deps.downloads.get(id) !== item) return;
    deps.mainWin.webContents.send('download', {
      id, started, name: item.getFilename(), state, paused: item.isPaused(), received: item.getReceivedBytes(), total: item.getTotalBytes(),
      path: item.getSavePath() ? deps.path.basename(item.getSavePath()) : 'Private videos', private: !item.getSavePath(),
    });
  };
  item.on(report);
  report('progressing');
  item.run().then((state) => {
    if (state === 'completed') { if (onDone) onDone(); deps.notify((item.getSavePath() ? 'Saved: ' : 'Saved to Private videos: ') + item.getFilename()); }
    else if (state === 'interrupted') deps.notify('Saving the video failed: ' + item.getFilename());
  });
  return id;
}

function installDownloadListener(ses) {
  // Download guard: block programs and scripts (the usual "update your player" malware)
  ses.on('will-download', (_e, item) => {
    const name = item.getFilename();
    if (deps.settings.downloadGuard && deps.RISKY_EXT.has(deps.path.extname(name).toLowerCase())) {
      item.cancel();
      deps.notify('Blocked risky download: ' + name);
      return;
    }
    // Saved with the video button: suggest the page's title as the file name
    let saveName = name;
    const title = deps.videoNames.get(item.getURL());
    if (title !== undefined) {
      deps.videoNames.delete(item.getURL());
      const ext = deps.path.extname(name).toLowerCase() || '.mp4';
      const clean = String(title).replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (clean) saveName = clean + ext;
      item.setSaveDialogOptions({ defaultPath: deps.path.join(deps.app.getPath('downloads'), saveName) });
    }
    // Tests set SULTAN_DOWNLOAD_DIR to skip the Save dialog (it can't be driven automatically)
    if (process.env.SULTAN_DOWNLOAD_DIR) item.setSavePath(deps.path.join(process.env.SULTAN_DOWNLOAD_DIR, saveName));
    else if (deps.mode === 'real' && deps.mainWin && !deps.bossActive) deps.downloadLocations.apply(deps.mainWin, item, saveName);
    const id = ++deps.downloadSeq;
    deps.downloads.set(id, item);
    const started = Date.now();
    const report = (state, result) => {
      if (!deps.mainWin || deps.mainWin.isDestroyed() || !deps.downloads.has(id)) return;
      deps.mainWin.webContents.send('download', {
        canOpenAfter: !result && deps.mode === 'real' && deps.downloadActions.eligibleImage(item),
        openAfter: !result && deps.downloadActions.requested(item),
        id, started, retryable: !!result?.retry, speed: item.getCurrentBytesPerSecond(),
        name: item.getFilename(), state: result ? state : 'progressing', paused: item.isPaused(),
        received: item.getReceivedBytes(), total: item.getTotalBytes(), path: item.getSavePath() ? deps.path.basename(item.getSavePath()) : '',
      });
    };
    report('progressing');
    item.on('updated', (_e, state) => report(state));
    item.once('done', (_e, state) => {
      if (deps.downloads.get(id) !== item) return;
      const result = deps.downloadActions.finished(item, state);
      deps.downloads.set(id, result);
      report(state, result);
      const owner = deps.mainWin;
      const current = () => !!owner && owner === deps.mainWin && !owner.isDestroyed() &&
        deps.mode === 'real' && !deps.bossActive && deps.downloads.get(id) === result;
      deps.downloadActions.openCompletedImage(item, state, current, file => deps.shell.openPath(file))
        .catch(() => { if (current()) deps.notify(deps.T('Not available.')); });
      if (state === 'completed') deps.notify('Saved: ' + name);
      else if (state === 'interrupted') deps.notify('Download failed: ' + name);
    });
  });
}

return { installDownloadListener, noteStream, parsePlaylist, fetchStreamPart, pickStream, readVideoRange, registerVideoProtocol, playerPage, addPrivateVideo, trackDownload };
};
