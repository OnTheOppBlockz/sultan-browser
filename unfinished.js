// Copies being written to a folder the person chose. Record exactly the artifact we created,
// not just its name: a later occupant of that path is not ours to remove.
const fs = require('fs');
const path = require('path');
const replaceFile = require('./replace-file');
const crypto = require('crypto');

const OURS = /^(?:\.sultan-export-[A-Za-z0-9]{6}|\.sultan-part-[a-f0-9]{32})$/;
const recognized = (file) => typeof file === 'string' && path.isAbsolute(file) && OURS.test(path.basename(file));
const identity = (stat) => ({ dev: String(stat.dev), ino: String(stat.ino),
  born: String(stat.birthtimeNs), kind: stat.isFile() ? 'file' : stat.isDirectory() ? 'dir' : 'other' });
// Windows gives a file that takes a name used moments ago the old file's creation date, so that says nothing there. Its file
// number is enough: it is never used again. Elsewhere numbers do get used again, and the date tells such files apart.
const same = (a, b) => !!a && !!b && a.kind !== 'other' && a.ino !== '0' &&
  a.dev === b.dev && a.ino === b.ino && (process.platform === 'win32' || a.born === b.born) && a.kind === b.kind;
const inspect = (file) => {
  try { return fs.lstatSync(file, { bigint: true }); }
  catch (err) { if (err.code === 'ENOENT') return null; throw err; }
};

// The same mountpoint can name an empty directory on a different volume.
const parentIdentity = (file) => {
  try {
    const stat = fs.statSync(path.dirname(file), { bigint: true });
    return stat.isDirectory() ? identity(stat) : null;
  } catch { return null; }
};

module.exports = (note) => {
  let open;
  const load = () => {
    if (open) return;
    try {
      const records = JSON.parse(fs.readFileSync(note(), 'utf8'));
      if (!Array.isArray(records)) throw new Error('Invalid unfinished file list');
      open = records;
    } catch (err) { if (err.code !== 'ENOENT') throw err; open = []; }
  };
  const save = (records) => {
    const file = note();
    if (!records.length) { fs.rmSync(file, { force: true }); return; }
    const tmp = file + '.' + crypto.randomBytes(16).toString('hex') + '.tmp';
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      try { fs.writeFileSync(fd, JSON.stringify(records)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      replaceFile(tmp, file);
    } finally { try { fs.unlinkSync(tmp); } catch { /* moved or already absent */ } }
  };
  return {
    begin(file) {
      load();
      const stat = recognized(file) && inspect(file);
      if (!stat || !same(identity(stat), identity(stat))) throw new Error('Could not identify temporary file');
      const parent = parentIdentity(file);
      const record = { file, identity: identity(stat), parent };
      const next = open.filter((r) => !(r && r.file === file)).concat(record);
      save(next); open = next;
    },
    end(file) {
      // If the note cannot be updated, the old entry is still safe: clean() checks the identity.
      try { load(); const next = open.filter((r) => !(r && r.file === file)); save(next); open = next; } catch { /* retry next start */ }
    },
    clean() {
      try { load(); } catch { return; } // leave an unreadable journal untouched
      const next = open.filter((record) => {
        // Sultan 2.8.5 noted only names, all of them its own kind. What it left there can be read by anyone: it goes too.
        if (typeof record === 'string') {
          if (!path.isAbsolute(record) || !/^\.sultan-export-\w{6}$|\.sultan-part$/.test(path.basename(record))) return false;
          try { const stat = inspect(record); if (!stat) return !fs.existsSync(path.dirname(record)); fs.rmSync(record, { recursive: !record.endsWith('.sultan-part') }); return false; } catch { return true; }
        }
        if (!record || !recognized(record.file) || !record.identity) return true;
        const file = record.file;
        try {
          const stat = inspect(file);
          if (!stat) return Object.hasOwn(record, 'parent') ? !same(record.parent, parentIdentity(file)) : !fs.existsSync(path.dirname(file)); // absent on a different volume is not proof of removal
          if (!same(record.identity, identity(stat))) return true;
          if (stat.isDirectory()) fs.rmSync(file, { recursive: true }); // the very folder Sultan made: the readable page in it must go too
          else fs.unlinkSync(file);
          return false;
        } catch { return true; }
      });
      try { save(next); open = next; } catch { /* keep the original note */ }
    },
  };
};
module.exports.identity = identity;
module.exports.same = same;
module.exports.inspect = inspect;

