// Asks Microsoft Defender, which is part of Windows, whether a finished download is safe. Nothing is uploaded by Sultan.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LIMIT = 3 * 60 * 1000;

// The newest engine; Windows keeps a few versions side by side
function findDefender(env = process.env) {
  const base = path.join(env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform');
  let versions = []; try { versions = fs.readdirSync(base).filter((v) => /^\d/.test(v)); } catch { /* the one Windows came with */ }
  versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return [...versions.map((v) => path.join(base, v)), path.join(env.ProgramFiles || 'C:\\Program Files', 'Windows Defender')]
    .map((dir) => path.join(dir, 'MpCmdRun.exe')).find((f) => fs.existsSync(f)) || '';
}

// Microsoft documents that exit codes 0 and 2 have more than one meaning.
// Recognize only the complete, path-bound English success transcript. An
// unknown translation, silence, skip, additional warning or error is not proof
// of a scan. Do not infer detection merely from the general error exit code.
function verdict(code, said, file, stderr = '') {
  if (typeof file !== 'string' || !file || /[\r\n]/.test(file)) return 'unchecked';
  const lines = String(said || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  // Which letters outside plain English arrive whole depends on the PC (emoji never do), so any few signs may stand for them.
  // Only one file was asked about, and what Defender says about it still has to stand at the end of the line, word for word.
  const target = file.split(/([^\x20-\x7e]+)/).map((part, i) => (i % 2 ? '.{0,' + 4 * part.length + '}' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  const about = new RegExp('^scanning ("?)' + target + '\\1 found (.+)$', 'iu'), named = new RegExp(target, 'giu');
  const start = /^Scan starting\s*\.\.\.$/i;
  const finish = /^Scan finished\.$/i;
  const result = line => {
    const answer = (about.exec(line) || [])[2] || '';
    if (/^no threats\.$/i.test(answer)) return 'clean';
    if (/^[1-9]\d* threats?\.$/i.test(answer)) return 'threat';
    return '';
  };
  // Explicit detections remain a warning even if the command also reports an error.
  if (lines.some(line => result(line) === 'threat')) return 'threat';
  // In another language the words are unknown, but code 2 about this very file without an error number is a find: rather one
  // warning too many than a virus that only says "not checked"
  if (code === 2 && lines.some((line) => line.search(named) >= 0) && !lines.some((line) => result(line) === 'clean' || /0x[0-9a-f]{8}/i.test(line.replace(named, '')))) return 'threat';
  if (code !== 0 || String(stderr || '').trim() || lines.length !== 3 ||
      !start.test(lines[0]) || !finish.test(lines[1]) || result(lines[2]) !== 'clean') return 'unchecked';
  return 'clean';
}
function fileIdentity(file) {
  try {
    const s = fs.lstatSync(file, { bigint: true });
    return s.isFile() && s.ino !== 0n ? [s.dev, s.ino, s.birthtimeNs, s.size, s.mtimeNs, s.ctimeNs].join(':') : '';
  } catch { return ''; }
}

function scan(exe, file) {
  return new Promise((resolve) => {
    const before = fileIdentity(file);
    if (!before) return resolve('unchecked');
    let own = ''; // Defender notes the file's name in a log in the temporary folder: give it one that goes away again
    try { own = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-check-')); } catch { return resolve('unchecked'); }
    // -DisableRemediation: also looks where scans are switched off, and leaves the file for you to decide
    execFile(exe, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation'], { windowsHide: true, timeout: LIMIT, env: { ...process.env, TEMP: own, TMP: own } }, (err, out, stderr) => {
      try { fs.rmSync(own, { recursive: true, force: true }); } catch { /* still in use */ }
      resolve(fileIdentity(file) === before ? verdict(err ? err.code : 0, out, file, stderr) : 'unchecked');
    });
  });
}

let last = Promise.resolve();
// null when there is no Defender here, otherwise a promise of 'clean', 'threat' or 'unchecked'. One file at a time.
function check(file) {
  if (process.platform !== 'win32') return null;
  const exe = findDefender();
  if (!exe) return null;
  return (last = last.then(() => scan(exe, file)).catch(() => 'unchecked'));
}

module.exports = { check, verdict, findDefender, scan };
