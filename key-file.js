'use strict';
// auth.json: the check for your password and the vault's key, locked with it. Without this file nothing you saved can ever be
// opened again, so it is kept twice, and each copy says whether it is whole: one flipped letter would otherwise make your right
// password count as a wrong one, and five of those can erase everything.
const fs = require('node:fs'), crypto = require('node:crypto');
const sumOf = (auth) => { const { sum, ...rest } = auth; return crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex').slice(0, 32); };
function readOne(file, other) {
  try {
    const auth = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!auth || typeof auth.salt !== 'string' || typeof auth.hash !== 'string') return null;
    if (!('sum' in auth)) return auth; // from Sultan 2.8.5 or older
    // Damage changes a letter or two. A whole new salt means an older Sultan, which knows nothing of the sum, changed the password.
    if (auth.sum !== sumOf(auth) && !(other && isNew(auth.salt, other.salt))) return null;
    delete auth.sum;
    return auth;
  } catch { return null; }
}
const isNew = (a, b) => /^[0-9a-f]{32}$/.test(a) && [...a].filter((c, i) => c !== b[i]).length > 16;
const copyOf = (file) => file.replace(/\.json$/, '.copy.json');
// It is there but can't be read (another program holds it): not the same as damaged or missing
exports.blocked = (file) => [file, copyOf(file)].some((f) => { try { fs.readFileSync(f); return false; } catch (e) { return e.code !== 'ENOENT'; } });
// Before a new password takes the place of one that can't be used any more
exports.setAside = (file) => { for (const f of [file, copyOf(file)]) try { fs.copyFileSync(f, f.replace(/\.json$/, '.damaged-' + Date.now() + '.json')); } catch { /* there is none */ } };
exports.read = (file) => { const copy = readOne(copyOf(file)); return readOne(file, copy) || copy; };
// write: puts a file safely in place. The copy comes second: a password change cut in between has already happened.
exports.write = (file, auth, write) => {
  const text = JSON.stringify({ ...auth, sum: sumOf(auth) });
  write(file, text);
  try { write(copyOf(file), text); } catch { /* made good at the next unlock */ }
};
// After an unlock: both are there and the same (an update from an older Sultan, a damaged one, a cut in between)
exports.repair = (file, write) => {
  const auth = exports.read(file);
  if (!auth) return;
  let same = false;
  try { const a = fs.readFileSync(file, 'utf8'); same = JSON.parse(a).sum === sumOf(auth) && a === fs.readFileSync(copyOf(file), 'utf8'); } catch { /* one is missing */ }
  if (!same) exports.write(file, auth, write);
};
