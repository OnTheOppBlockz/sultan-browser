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

const { inspect, identity, same } = require('./unfinished');
const failure = (code) => Object.assign(new Error(code), { code });
const current = (opened) => !!opened && ctx.unlocked === opened && ctx.mode === 'real' && !!ctx.vaultKey;
const requireCurrent = (opened) => { if (!current(opened)) throw failure('SESSION_ENDED'); };
const owned = (file, id) => { const stat = inspect(file); return !!stat && same(id, identity(stat)); };
const snapshot = (file) => {
  const stat = inspect(file);
  if (!stat) return null;
  if (!stat.isFile() || !same(identity(stat), identity(stat))) throw failure('DESTINATION_UNAVAILABLE');
  return { id: identity(stat), size: stat.size, changed: stat.ctimeNs, modified: stat.mtimeNs };
};
const unchanged = (file, before) => {
  const now = snapshot(file);
  return before ? !!now && same(before.id, now.id) && before.size === now.size &&
    before.changed === now.changed && before.modified === now.modified : now === null;
};

// A stage is created exclusively on the destination volume. Retain the open handle
// and record its identity before writing any data. All writes happen in bounded
// synchronous chunks after the session check, with no pending plaintext write.
class FileSink {
  constructor(file) {
    this.file = file;
    this.tmp = path.join(path.dirname(file), '.sultan-part-' + crypto.randomBytes(16).toString('hex'));
    this.fd = fs.openSync(this.tmp, 'wx', 0o600);
    try {
      this.identity = identity(fs.fstatSync(this.fd, { bigint: true }));
      if (!same(this.identity, this.identity) || !owned(this.tmp, this.identity)) throw failure('DESTINATION_UNAVAILABLE');
      ctx.unfinished.begin(this.tmp);
    } catch (err) { this.abort(); throw err; }
  }
  append(data) { fs.writeFileSync(this.fd, data); }
  close() {
    try { fs.fsyncSync(this.fd); } finally { this.closeHandle(); }
  }
  closeHandle() {
    if (this.fd !== undefined) { const fd = this.fd; this.fd = undefined; fs.closeSync(fd); }
  }
  abort() {
    try { this.closeHandle(); } catch { /* still try cleanup */ }
    try {
      if (owned(this.tmp, this.identity)) fs.unlinkSync(this.tmp);
      if (!inspect(this.tmp)) ctx.unfinished.end(this.tmp);
    } catch { /* identity-tagged journal retries next start */ }
  }
}
class VaultSink extends FileSink {
  constructor(id) {
    fs.mkdirSync(videoDir(), { recursive: true });
    const key = videoKey(id);
    super(videoFile(id));
    this.id = id; this.key = key; this.buf = []; this.bufLen = 0; this.n = 0; this.size = 0;
  }
  writePiece(plain) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(pieceAad(this.id, this.n++));
    const enc = Buffer.concat([c.update(plain), c.final()]);
    super.append(Buffer.concat([iv, enc, c.getAuthTag()]));
  }
  append(data) {
    this.buf.push(data); this.bufLen += data.length; this.size += data.length;
    if (this.bufLen < PIECE) return;
    let all = Buffer.concat(this.buf);
    while (all.length >= PIECE) { this.writePiece(all.subarray(0, PIECE)); all = all.subarray(PIECE); }
    this.buf = all.length ? [Buffer.from(all)] : []; this.bufLen = all.length;
  }
  close() {
    if (this.bufLen) this.writePiece(Buffer.concat(this.buf));
    this.buf = []; this.bufLen = 0;
    try { super.close(); } finally { this.key.fill(0); }
  }
  abort() {
    if (this.key) this.key.fill(0);
    this.buf = []; this.bufLen = 0;
    super.abort();
  }
}

// The commit phase has no await: all stages are complete and flushed before
// any selected path changes. Old files are kept in exclusive recovery folders
// until every destination succeeds. Never clean those folders automatically.
function commitStages(items, opened) {
  const states = items.map(({ sink, before }) => ({ sink, before }));
  const restore = () => {
    const recovery = [];
    for (const state of [...states].reverse()) {
      const { sink, backup, dir, reserved, installed } = state;
      try {
        const stat = inspect(sink.file);
        if (stat && (installed || reserved) && !owned(sink.file, installed || reserved)) throw failure('DESTINATION_CHANGED');
        if (backup) {
          if (!owned(backup, state.before.id) || (stat && !(installed || reserved))) throw failure('DESTINATION_CHANGED');
          fs.renameSync(backup, sink.file);
        } else if (stat && (installed || reserved)) {
          fs.unlinkSync(sink.file);
        }
        if (dir) fs.rmdirSync(dir);
      } catch {
        if (backup) recovery.push(backup);
        else if (installed || reserved) recovery.push(sink.file);
      }
    }
    return recovery;
  };
  try {
    requireCurrent(opened);
    for (const { sink, before } of states) {
      if (!owned(sink.tmp, sink.identity) || !unchanged(sink.file, before)) throw failure('DESTINATION_CHANGED');
    }
    for (const state of states) {
      const { sink, before } = state;
      if (!unchanged(sink.file, before)) throw failure('DESTINATION_CHANGED');
      if (before) {
        state.dir = fs.mkdtempSync(path.join(path.dirname(sink.file), '.sultan-recovery-'));
        const backup = path.join(state.dir, path.basename(sink.file));
        fs.renameSync(sink.file, backup);
        state.backup = backup;
      }
      // Reserve a new destination exclusively; even on removable volumes
      // (where hard links may not work), an existing file is never truncated.
      const fd = fs.openSync(sink.file, 'wx', 0o600);
      try { state.reserved = identity(fs.fstatSync(fd, { bigint: true })); } finally { fs.closeSync(fd); }
      if (!owned(sink.file, state.reserved) || !owned(sink.tmp, sink.identity)) throw failure('DESTINATION_CHANGED');
      fs.renameSync(sink.tmp, sink.file);
      state.installed = sink.identity;
      ctx.unfinished.end(sink.tmp);
    }
  } catch (err) {
    const recovery = restore();
    if (recovery.length) err.recovery = recovery;
    throw err;
  }
  return {
    rollback() { return restore(); },
    finish() {
      // Failure to remove an old copy is not failure to save the new one.
      for (const state of states) {
        try {
          if (state.backup && owned(state.backup, state.before.id)) fs.unlinkSync(state.backup);
          if (state.dir) fs.rmdirSync(state.dir);
        } catch { /* retain the old copy for manual recovery */ }
      }
    },
  };
}

function fileError(err, exporting) {
  const messages = {
    SESSION_ENDED: 'Not available.',
    ENOSPC: 'There is not enough space to save the video.',
    EDQUOT: 'There is not enough space to save the video.',
    EACCES: 'Permission to save the video was denied.',
    EPERM: 'Permission to save the video was denied.',
    EROFS: 'Permission to save the video was denied.',
    DESTINATION_CHANGED: 'The chosen file changed. Choose a different name and try again.',
    EEXIST: 'The chosen file already exists. Choose a different name.',
    DESTINATION_UNAVAILABLE: 'The chosen location is not available.',
    ENOENT: 'The chosen file or folder is no longer available.',
    ENOTDIR: 'The chosen location is not available.',
    EIO: 'The video could not be read or saved.',
    VAULT_UNAVAILABLE: 'The vault could not be saved.',
    EMPTY_VIDEO: 'The selected video is empty.',
  };
  const error = messages[err.code] || (exporting ? 'The video couldn’t be exported.' : 'The video couldn’t be added.');
  return { error: err.recovery?.length ? error + ' ' + ctx.T('Recover the original from:') + ' ' + err.recovery.join('; ') : error };
}
const exporting = new Set();
const destination = (file) => path.join(fs.realpathSync(path.dirname(path.resolve(file))), path.basename(file));
const reservationKey = (file) => process.platform === 'win32' ? file.toLowerCase() : file;

// Reads bytes [start, end] of a private video, decrypting only the pieces needed
async function readVideoRange(entry, start, end, fd, key) { // entry: { id, size } of one stored file
  const out = [];
  for (let n = Math.floor(start / PIECE); n * PIECE <= end; n++) {
    const plainLen = Math.min(PIECE, entry.size - n * PIECE);
    const stored = Buffer.alloc(plainLen + 28);
    let done = 0;
    while (done < stored.length) {
      const { bytesRead } = await fd.read(stored, done, stored.length - done, n * PIECE_STORED + done);
      if (!bytesRead) throw failure('EIO');
      done += bytesRead;
    }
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
  // The unfinished journal cleans verified staging artifacts at startup.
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

function addPrivateVideos(entries, opened) {
  requireCurrent(opened);
  if (ctx.vaultBroken) throw failure('VAULT_UNAVAILABLE');
  const previous = ctx.privateVideos;
  ctx.privateVideos = [...entries].reverse().concat(previous);
  try { ctx.saveVault(); } catch (err) { ctx.privateVideos = previous; throw err; }
}
function notifyVideos() {
  try {
    if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('videos-changed', ctx.privateVideos);
  } catch { /* a closing window does not undo a saved video */ }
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
  const stages = [], entries = [];
  let tx;
  try {
    requireCurrent(opened);
    if (ctx.vaultBroken) throw failure('VAULT_UNAVAILABLE');
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (!IMPORTABLE.includes(ext)) continue;
      requireCurrent(opened);
      const id = crypto.randomBytes(12).toString('hex');
      const sink = new VaultSink(id);
      stages.push(sink);
      for await (const chunk of fs.createReadStream(file, { highWaterMark: PIECE })) {
        requireCurrent(opened); sink.append(chunk);
      }
      requireCurrent(opened);
      if (!sink.size) throw failure('EMPTY_VIDEO');
      sink.close();
      entries.push({ id, title: cleanTitle(path.basename(file, ext)), ext, mime: VIDEO_TYPES[ext] || 'video/mp4', size: sink.size, added: Date.now() });
    }
    if (!entries.length) return { error: 'Only MP4, M4V, WebM and MOV videos can be added (those are the ones Sultan can play).' };
    requireCurrent(opened);
    tx = commitStages(stages.map((sink) => ({ sink, before: null })), opened);
    addPrivateVideos(entries, opened);
    tx.finish();
    notifyVideos();
    return { ok: true, added: entries.length };
  } catch (err) {
    if (tx) {
      const recovery = tx.rollback();
      if (recovery.length) err.recovery = recovery;
    }
    return fileError(err, false);
  } finally { for (const sink of stages) sink.abort(); }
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
  const stages = [], reservations = [];
  try {
    requireCurrent(opened);
    file = destination(file);
    const soundFile = v.sound ? file.replace(/\.[^.\\/]+$/, '') + ' (sound).m4a' : null;
    const targets = soundFile ? [file, soundFile] : [file];
    const storedDir = fs.realpathSync(videoDir());
    for (const out of targets) {
      // The chooser is for a normal copy, not a way to replace a stored video.
      const relative = path.relative(storedDir, out);
      if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
        throw failure('DESTINATION_UNAVAILABLE');
      }
      const key = reservationKey(out);
      if (exporting.has(key)) throw failure('DESTINATION_CHANGED');
      exporting.add(key); reservations.push(key);
    }
    const before = targets.map(snapshot);
    if (process.env.SULTAN_DOWNLOAD_DIR && before[0]) throw failure('EEXIST');
    if (soundFile && before[1]) {
      const answer = await dialog.showMessageBox(ctx.mainWin, { type: 'question',
        message: ctx.T('Replace the separate sound file?'), detail: soundFile,
        buttons: [ctx.T('Replace'), ctx.T('Cancel')], defaultId: 1, cancelId: 1, noLink: true });
      requireCurrent(opened);
      if (answer.response !== 0) return { cancelled: true };
    }
    for (let i = 0; i < targets.length; i++) {
      const stored = i ? { id: v.id + '-a', size: v.sound.size } : { id: v.id, size: v.size };
      let fd, key;
      try {
        requireCurrent(opened);
        fd = await fs.promises.open(videoFile(stored.id), 'r');
        requireCurrent(opened);
        key = videoKey(stored.id);
        const sink = new FileSink(targets[i]);
        stages.push({ sink, before: before[i] });
        for (let pos = 0; pos < stored.size; pos += PIECE) {
          requireCurrent(opened);
          const data = await readVideoRange(stored, pos, Math.min(stored.size, pos + PIECE) - 1, fd, key);
          try { requireCurrent(opened); sink.append(data); } finally { data.fill(0); }
        }
        requireCurrent(opened);
        sink.close();
      } finally {
        if (key) key.fill(0);
        if (fd) await fd.close().catch(() => {});
      }
    }
    requireCurrent(opened);
    const tx = commitStages(stages, opened);
    tx.finish();
    return { ok: true, name: targets.map((out) => path.basename(out)).join(' + ') };
  } catch (err) { return fileError(err, true); }
  finally {
    for (const { sink } of stages) sink.abort();
    for (const key of reservations) exporting.delete(key);
  }
});

return { registerVideoProtocol };
};
