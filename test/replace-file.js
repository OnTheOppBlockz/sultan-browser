// A file somebody holds for a moment is still replaced: node test/replace-file.js
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const replaceFile = require('../replace-file');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replace-')), a = path.join(dir, 'a'), b = path.join(dir, 'b');
const fail = (code, times) => { let n = 0; return Object.assign((x, y) => { if (n++ < times) throw Object.assign(new Error(code), { code }); fs.renameSync(x, y); }, { count: () => n }); };
fs.writeFileSync(a, 'new'); fs.writeFileSync(b, 'old');
let r = fail('EPERM', 4); replaceFile(a, b, { rename: r });
assert.equal(fs.readFileSync(b, 'utf8'), 'new'); assert.equal(r.count(), 5);
fs.writeFileSync(a, 'newer'); r = fail('EBUSY', 99);
assert.throws(() => replaceFile(a, b, { rename: r, tries: 3 }), { code: 'EBUSY' }); assert.equal(r.count(), 3);
assert.equal(fs.readFileSync(b, 'utf8'), 'new', 'the old file stays'); assert.equal(fs.readFileSync(a, 'utf8'), 'newer', 'and so does the new one');
r = fail('ENOSPC', 99); assert.throws(() => replaceFile(a, b, { rename: r }), { code: 'ENOSPC' }); assert.equal(r.count(), 1, 'a full disk is no reason to wait');
if (process.platform === 'win32') { // for real: another program has it open without sharing
  const { spawn } = require('node:child_process');
  const hold = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${b}','Open','Read','None'); 'held'; Start-Sleep -Milliseconds 350; $f.Close()`]);
  hold.stdout.once('data', () => { replaceFile(a, b); assert.equal(fs.readFileSync(b, 'utf8'), 'newer'); console.log('PASS a held file on Windows'); });
}
console.log('PASS replacing files that are busy');
