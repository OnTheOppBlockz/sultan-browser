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

// Exit code 0 also comes with "skipped", and 2 also with a failure (another antivirus is in charge), so read what it says.
// The texts can be in another language; the error number and the code are not.
function verdict(code, said, file) {
  const text = String(said).replaceAll(file, '');
  if (/0x[89a-f][\da-f]{7}/i.test(text)) return 'unchecked';
  if (code === 2) return 'threat';
  return code === 0 && text.trim() && !/skipped/i.test(text) ? 'clean' : 'unchecked';
}

function scan(exe, file) {
  return new Promise((resolve) => {
    let own = ''; // Defender notes the file's name in a log in the temporary folder: give it one that goes away again
    try { own = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-check-')); } catch { return resolve('unchecked'); }
    // -DisableRemediation: also looks where scans are switched off, and leaves the file for you to decide
    execFile(exe, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation'], { windowsHide: true, timeout: LIMIT, env: { ...process.env, TEMP: own, TMP: own } }, (err, out) => {
      try { fs.rmSync(own, { recursive: true, force: true }); } catch { /* still in use */ }
      resolve(verdict(err ? err.code : 0, out, file));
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

module.exports = { check, verdict, findDefender };
