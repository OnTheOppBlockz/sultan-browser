// How a private video is written: encrypted piece by piece, and never over another file by accident.
// main.js shares its state and helpers through ctx.
const path = require('path');
const replaceFile = require('./replace-file');
const fs = require('fs');
const crypto = require('crypto');

module.exports = (ctx) => {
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
  // (not fsyncSync: a slow USB stick can take minutes for a big video, and Sultan would freeze meanwhile)
  async close() {
    try { await new Promise((resolve, reject) => { fs.fsync(this.fd, (err) => (err ? reject(err) : resolve())); }); } finally { this.closeHandle(); }
  }
  closeHandle() {
    if (this.fd !== undefined) { const fd = this.fd; this.fd = undefined; fs.closeSync(fd); }
  }
  abort() {
    try { this.closeHandle(); } catch { /* still try cleanup */ }
    try {
      if (owned(this.tmp, this.identity)) {
        fs.unlinkSync(this.tmp);
        ctx.unfinished.end(this.tmp);
      } // Leave uncertain absence to the identity-aware journal on next start.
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
  async close() {
    if (this.bufLen) this.writePiece(Buffer.concat(this.buf));
    this.buf = []; this.bufLen = 0;
    try { await super.close(); } finally { this.key.fill(0); }
  }
  abort() {
    if (this.key) this.key.fill(0);
    this.buf = []; this.bufLen = 0;
    super.abort();
  }
}

// Keep the previous destination in place until the new, flushed stage is
// committed. A recovery hard link is cheap; a removable volume without links
// gets an asynchronous exclusive copy instead. No selected name is removed
// while preparing recovery.
const noLinks = new Set(['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EPERM', 'EACCES']);
const stillOld = (file, before) => {
  const now = snapshot(file);
  return !!now && same(before.id, now.id) && before.size === now.size && before.modified === now.modified;
};
async function prepareRecovery(state, opened) {
  const { sink, before } = state;
  if (!before) return;
  if (!unchanged(sink.file, before)) throw failure('DESTINATION_CHANGED');
  state.dir = fs.mkdtempSync(path.join(path.dirname(sink.file), '.sultan-recovery-'));
  const backup = path.join(state.dir, path.basename(sink.file));
  try {
    try {
      fs.linkSync(sink.file, backup);
      state.backup = backup;
      state.backupId = snapshot(backup).id;
      // The hard link changes ctime by itself.
      if (!stillOld(sink.file, before) || !same(before.id, state.backupId)) throw failure('DESTINATION_CHANGED');
    } catch (err) {
      if (state.backup || !noLinks.has(err.code)) throw err;
      if (!unchanged(sink.file, before)) throw failure('DESTINATION_CHANGED');
      await fs.promises.copyFile(sink.file, backup, fs.constants.COPYFILE_EXCL);
      state.backup = backup;
      state.backupId = snapshot(backup).id;
      const fd = await fs.promises.open(backup, 'r+');
      try { await fd.sync(); } finally { await fd.close(); }
      if (!unchanged(sink.file, before) || snapshot(backup).size !== before.size) throw failure('DESTINATION_CHANGED');
    }
    requireCurrent(opened);
    state.currentBefore = snapshot(sink.file);
    replaceFile.flushDirectory(state.dir);
    replaceFile.flushDirectory(path.dirname(state.dir));
  } catch (err) {
    // Only delete a recovery artifact we identified. The destination itself
    // has not changed yet. On an uncertain copy keep it in the recovery dir.
    throw err;
  }
}

// All stages and recovery files are complete before publication. Publication
// itself has no await. A new name is installed via an exclusive hard link
// where supported; preserve the existing no-clobber reservation fallback.
async function commitStages(items, opened) {
  const states = items.map(({ sink, before }) => ({ sink, before }));
  const restore = () => {
    const recovery = [];
    for (const state of [...states].reverse()) {
      const { sink, backup, backupId, dir, reserved, installed } = state;
      try {
        const stat = inspect(sink.file);
        if (stat && (installed || reserved) && !owned(sink.file, installed || reserved)) throw failure('DESTINATION_CHANGED');
        if (backup) {
          if (!owned(backup, backupId)) throw failure('DESTINATION_CHANGED');
          if (installed || reserved) replaceFile(backup, sink.file);
          else if (stat && owned(sink.file, state.before.id)) fs.unlinkSync(backup);
          else throw failure('DESTINATION_CHANGED');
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
    for (const state of states) await prepareRecovery(state, opened);
    requireCurrent(opened);
    for (const state of states) {
      const { sink, before } = state;
      if (!unchanged(sink.file, state.currentBefore || before) || !owned(sink.tmp, sink.identity)) throw failure('DESTINATION_CHANGED');
      if (before) {
        replaceFile(sink.tmp, sink.file);
        state.installed = sink.identity;
      } else {
        try {
          fs.linkSync(sink.tmp, sink.file);
          state.installed = sink.identity;
          replaceFile.flushDirectory(path.dirname(sink.file));
          fs.unlinkSync(sink.tmp);
        } catch (err) {
          if (state.installed || !noLinks.has(err.code)) throw err;
          const fd = fs.openSync(sink.file, 'wx', 0o600);
          try { state.reserved = identity(fs.fstatSync(fd, { bigint: true })); } finally { fs.closeSync(fd); }
          if (!owned(sink.file, state.reserved) || !owned(sink.tmp, sink.identity)) throw failure('DESTINATION_CHANGED');
          replaceFile(sink.tmp, sink.file);
          state.installed = sink.identity;
        }
      }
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
          if (state.backup && owned(state.backup, state.backupId)) fs.unlinkSync(state.backup);
          if (state.dir) fs.rmdirSync(state.dir);
        } catch { /* retain the old copy for manual recovery */ }
      }
    },
  };
}

function fileError(err, exporting) {
  const full = ['ENOSPC', 'EDQUOT'], place = ['EACCES', 'EPERM', 'EROFS', 'ENOTDIR', 'EEXIST', 'DESTINATION_CHANGED', 'DESTINATION_UNAVAILABLE'];
  const error = err.code === 'SESSION_ENDED' ? 'Not available.' : full.includes(err.code) ? 'There isn\u2019t enough free space.'
    : exporting && place.includes(err.code) ? 'Sultan can\u2019t save there. Choose another folder or name.' : exporting ? 'The video couldn\u2019t be exported.' : 'Could not save';
  return { error: err.recovery?.length ? ctx.T(error) + ' ' + ctx.T('The original file is here:') + ' ' + err.recovery.join('; ') : error };
}

return { PIECE, PIECE_STORED, videoDir, videoFile, videoKey, pieceAad, failure, requireCurrent, snapshot, FileSink, VaultSink, commitStages, fileError, same };
};

