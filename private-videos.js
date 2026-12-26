// Private videos: encrypted, and playable only in Sultan.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

module.exports = (ctx) => {
/* ====================== private videos (encrypted, only playable in Sultan) ====================== */
// Each video is stored in pieces of 1 MB, every piece encrypted on its own (AES-256-GCM, with a key
// made from your vault key and the video's id), so any part can be decrypted for seeking without the
// rest. Nothing is ever written to disk unencrypted. The list of videos lives in the encrypted vault.
const PIECE = 1024 * 1024;
const PIECE_STORED = PIECE + 28; // 12-byte IV + data + 16-byte tag
const videoDir = () => ctx.userFile('videos');
const videoFile = (id) => path.join(videoDir(), id + '.svid');
const videoKey = (id) => Buffer.from(crypto.hkdfSync('sha256', ctx.vaultKey, Buffer.from(id), Buffer.from('sultan-video'), 32));
const pieceAad = (id, n) => Buffer.from(id + ':' + n);

class VaultSink {
  constructor(id) { // id: the video's id, or id + '-a' for its separate sound
    this.id = id; this.key = videoKey(id); this.buf = []; this.bufLen = 0; this.n = 0; this.size = 0;
    fs.mkdirSync(videoDir(), { recursive: true });
    this.tmp = videoFile(id) + '.part';
    fs.writeFileSync(this.tmp, Buffer.alloc(0));
  }
  async writePiece(plain) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(pieceAad(this.id, this.n++));
    const enc = Buffer.concat([c.update(plain), c.final()]);
    await fs.promises.appendFile(this.tmp, Buffer.concat([iv, enc, c.getAuthTag()]));
  }
  async append(data) {
    this.buf.push(data); this.bufLen += data.length; this.size += data.length;
    if (this.bufLen < PIECE) return;
    let all = Buffer.concat(this.buf);
    while (all.length >= PIECE) { await this.writePiece(all.subarray(0, PIECE)); all = all.subarray(PIECE); }
    this.buf = all.length ? [Buffer.from(all)] : []; this.bufLen = all.length;
  }
  async close() {
    if (this.bufLen) await this.writePiece(Buffer.concat(this.buf));
    this.buf = []; this.bufLen = 0;
    fs.renameSync(this.tmp, videoFile(this.id));
  }
  abort() { try { fs.unlinkSync(this.tmp); } catch { /* not there */ } }
}
class FileSink {
  constructor(file) { this.file = file; this.tmp = file + '.sultan-part'; ctx.unfinished.begin(this.tmp); fs.writeFileSync(this.tmp, Buffer.alloc(0)); }
  async append(data) { await fs.promises.appendFile(this.tmp, data); }
  async close() { fs.renameSync(this.tmp, this.file); ctx.unfinished.end(this.tmp); }
  abort() { try { fs.rmSync(this.tmp, { force: true }); ctx.unfinished.end(this.tmp); } catch { /* in use: the next start removes it */ } }
}

// Reads bytes [start, end] of a private video, decrypting only the pieces needed
async function readVideoRange(entry, start, end, fd, key) { // entry: { id, size } of one stored file
  const out = [];
  for (let n = Math.floor(start / PIECE); n * PIECE <= end; n++) {
    const plainLen = Math.min(PIECE, entry.size - n * PIECE);
    const stored = Buffer.alloc(plainLen + 28);
    await fd.read(stored, 0, stored.length, n * PIECE_STORED);
    const d = crypto.createDecipheriv('aes-256-gcm', key, stored.subarray(0, 12));
    d.setAAD(pieceAad(entry.id, n));
    d.setAuthTag(stored.subarray(12 + plainLen));
    const plain = Buffer.concat([d.update(stored.subarray(12, 12 + plainLen)), d.final()]);
    const from = Math.max(0, start - n * PIECE);
    const to = Math.min(plainLen, end - n * PIECE + 1);
    out.push(plain.subarray(from, to));
  }
  return Buffer.concat(out);
}

const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ts': 'video/mp2t', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' };
function registerVideoProtocol() {
  const ses = session.fromPartition(ctx.PARTITION);
  // pieces of a video that was being added when Sultan was cut off
  try { for (const f of fs.readdirSync(videoDir())) if (f.endsWith('.part')) fs.rmSync(path.join(videoDir(), f), { force: true }); } catch { /* no videos yet */ }
  ses.protocol.handle('sultan-video', async (req) => {
    const notFound = () => new Response('Not available', { status: 404 });
    if (ctx.mode !== 'real' || !ctx.vaultKey) return notFound(); // locked or decoy: nothing plays
    if (/^https?:/i.test(req.referrer || '')) return notFound(); // a web page can't embed your videos
    let id; let what;
    try { [, id, what] = new URL(req.url).pathname.split('/'); } catch { return notFound(); }
    const entry = ctx.privateVideos.find((v) => v.id === id);
    if (!entry) return notFound();
    const page = (body, type) => new Response(body, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
    if (what === 'play') {
      const nonce = crypto.randomBytes(12).toString('base64');
      return new Response(playerPage(entry, nonce), { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` } });
    }
    if (what === 'player.js') {
      try { return page(await fs.promises.readFile(require.resolve('hls.js/dist/hls.min.js')), 'text/javascript'); } catch { return notFound(); }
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
    if (what !== 'data' && !(what === 'adata' && entry.sound)) return notFound();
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
      end = Math.min(end, start + 8 * PIECE - 1); // answer in pieces of up to 8 MB; the player asks for more
    }
    let fd;
    try {
      fd = await fs.promises.open(videoFile(file.id), 'r');
      const body = await readVideoRange(file, start, end, fd, videoKey(file.id));
      const headers = { 'Content-Type': what === 'adata' ? 'audio/mp4' : entry.mime || 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(body.length), 'Cache-Control': 'no-store' };
      if (partial) headers['Content-Range'] = 'bytes ' + start + '-' + (start + body.length - 1) + '/' + size;
      return new Response(body, { status: partial ? 206 : 200, headers });
    } catch { return notFound(); } finally { if (fd) await fd.close().catch(() => {}); }
  });
}

// The page a private video plays in (served from the same private address, so nothing else can read it)
function playerPage(entry, nonce) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(entry.title)}</title>
<style nonce="${nonce}">html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain;background:#000;outline:none}</style></head>
<body><video id="v" controls autoplay></video>
${entry.hls ? '<script src="player.js"></script>' : ''}
<script nonce="${nonce}">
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
  ctx.privateVideos.unshift(entry);
  ctx.saveVault();
  if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('videos-changed', ctx.privateVideos);
}
const cleanTitle = (t) => String(t || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'video';

ipcMain.handle('videos:list', (e) => (ctx.fromUI(e) && ctx.mode === 'real' ? ctx.privateVideos : []));
// Where you stopped watching (saved a few seconds after it changes, encrypted with the list)
ipcMain.handle('videos:position', (e, p) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !p) return;
  const v = ctx.privateVideos.find((x) => x.id === p.id);
  const t = Number(p.t);
  if (!v || !Number.isFinite(t) || t < 0) return;
  v.pos = t;
  clearTimeout(ctx.positionTimer);
  ctx.positionTimer = setTimeout(ctx.saveVault, 3000);
});
// Add a video file from your PC (it's copied in encrypted; the original stays where it is)
const IMPORTABLE = ['.mp4', '.m4v', '.webm', '.mov'];
ipcMain.handle('videos:import', async (e) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { error: 'Not available.' };
  const opened = ctx.unlocked;
  let files;
  if (process.env.SULTAN_DIALOG_PATH) files = [process.env.SULTAN_DIALOG_PATH];
  else {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Add videos to Private videos'), properties: ['openFile', 'multiSelections'], filters: [{ name: ctx.T('Videos that play in Sultan'), extensions: IMPORTABLE.map((x) => x.slice(1)) }] });
    if (r.canceled || !r.filePaths.length) return { cancelled: true };
    files = r.filePaths;
  }
  let added = 0;
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!IMPORTABLE.includes(ext)) continue;
    const id = crypto.randomBytes(12).toString('hex');
    if (!opened || ctx.unlocked !== opened) return { error: 'Not available.' }; // locked meanwhile
    const sink = new VaultSink(id);
    try {
      for await (const chunk of fs.createReadStream(file, { highWaterMark: PIECE })) { if (ctx.unlocked !== opened) throw new Error('locked'); await sink.append(chunk); }
      if (ctx.unlocked !== opened) throw new Error('locked');
      await sink.close();
      addPrivateVideo({ id, title: cleanTitle(path.basename(file, ext)), ext, mime: VIDEO_TYPES[ext] || 'video/mp4', size: sink.size, added: Date.now() });
      added++;
    } catch { sink.abort(); }
  }
  return added ? { ok: true, added } : { error: 'Only MP4, M4V, WebM and MOV videos can be added (those are the ones Sultan can play).' };
});
ipcMain.handle('videos:remove', (e, id) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real') return ctx.privateVideos;
  if (!ctx.privateVideos.some((v) => v.id === id)) return ctx.privateVideos;
  ctx.privateVideos = ctx.privateVideos.filter((v) => v.id !== id);
  const clean = String(id).replace(/[^a-f0-9]/g, '');
  try { fs.unlinkSync(videoFile(clean)); } catch { /* already gone */ }
  try { fs.unlinkSync(videoFile(clean + '-a')); } catch { /* had no separate sound */ }
  ctx.saveVault();
  return ctx.privateVideos;
});
ipcMain.handle('videos:rename', (e, id, title) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real') return ctx.privateVideos;
  const v = ctx.privateVideos.find((x) => x.id === id);
  const clean = cleanTitle(title);
  if (v && clean) { v.title = clean; ctx.saveVault(); }
  return ctx.privateVideos;
});
// Export: decrypt a copy to a normal file you choose (for example to keep on a USB stick)
ipcMain.handle('videos:export', async (e, id) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { error: 'Not available.' };
  const v = ctx.privateVideos.find((x) => x.id === id);
  if (!v) return { error: 'That video is gone.' };
  const opened = ctx.unlocked;
  let file;
  if (process.env.SULTAN_DOWNLOAD_DIR) file = path.join(process.env.SULTAN_DOWNLOAD_DIR, v.title + v.ext);
  else {
    const r = await dialog.showSaveDialog(ctx.mainWin, { title: ctx.T('Export video'), defaultPath: path.join(app.getPath('downloads'), v.title + v.ext) });
    if (r.canceled || !r.filePath) return { cancelled: true };
    file = r.filePath;
  }
  const copyOut = async (stored, out) => {
    let fd, sink;
    try {
      fd = await fs.promises.open(videoFile(stored.id), 'r');
      const key = videoKey(stored.id);
      sink = new FileSink(out);
      for (let pos = 0; pos < stored.size; pos += 8 * PIECE) {
        if (!opened || ctx.unlocked !== opened) throw new Error('locked'); // nothing readable is written once Sultan is locked
        await sink.append(await readVideoRange(stored, pos, Math.min(stored.size, pos + 8 * PIECE) - 1, fd, key));
      }
      if (ctx.unlocked !== opened) throw new Error('locked');
      await sink.close();
    } catch (err) { if (sink) sink.abort(); throw err; } finally { if (fd) await fd.close().catch(() => {}); }
  };
  try {
    await copyOut({ id: v.id, size: v.size }, file);
    if (v.sound) {
      // Separate sound goes next to it (open both in a player like VLC, or join them with a tool like ffmpeg)
      const soundFile = file.replace(/\.[^.\\/]+$/, '') + ' (sound).m4a';
      await copyOut({ id: v.id + '-a', size: v.sound.size }, soundFile);
      return { ok: true, name: path.basename(file) + ' + ' + path.basename(soundFile) };
    }
    return { ok: true, name: path.basename(file) };
  } catch { return { error: 'The video couldn\u2019t be exported.' }; }
});

return { registerVideoProtocol };
};
