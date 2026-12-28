// Damage and half an import never cost anything without a word (main.js, key-file.js, saved-logins.js). Run: node test/kept-safe.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app'), keyFile = require('../key-file');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-kept-')), csv = path.join(ud, 'export.csv'), at = (n) => path.join(ud, n), PW = 'kept-safe-1234';
  fs.writeFileSync(csv, 'url,username,password\nhttps://one.example/,anna,first\nhttps://two.example/,anna,' + 'x'.repeat(600) + '\n');
  let s = await start(ud, { env: { SULTAN_DIALOG_PATH: csv } }), m = await s.unlock(PW, true);
  const first = await m.evaluate(() => window.sultan.loginsImport());
  await step('a login that does not fit is counted, not cut', () => (first.added === 1 && first.left === 1) || first);
  await step('and then the file cannot be deleted from here', async () => (await m.evaluate(() => window.sultan.loginsDeleteCsv())) === false && fs.existsSync(csv));
  fs.writeFileSync(csv, 'url,username,password\nhttps://one.example/,anna,other\n');
  await step('another password for the same login is not passed over in silence', async () => { const r = await m.evaluate(() => window.sultan.loginsImport()); return (r.added === 0 && r.left === 1) || r; });
  fs.writeFileSync(csv, 'url,username,password\nhttps://one.example/,anna,first\nhttps://three.example/,anna,third\n'); // (a second save, so that there is an older copy)
  await step('a file that is all in Sultan may go', async () => { const r = await m.evaluate(() => window.sultan.loginsImport()); return r.left === 0 && (await m.evaluate(() => window.sultan.loginsDeleteCsv())) === true; });
  await sleep(500); await s.kill();
  const damaged = Buffer.from('not a vault any more, just some text that is long enough to be read'); fs.writeFileSync(at('vault.bin'), damaged); fs.rmSync(at('vault.bin.tmp'), { force: true });
  s = await start(ud); m = await s.unlock(PW); await sleep(1200);
  await step('the newest copy is damaged: the one before opens, and Sultan says so', () => m.evaluate(() => { const b = document.getElementById('nagbar'); return (!b.hidden && /earlier copy/.test(b.textContent)) || [b.hidden, b.textContent]; }));
  await step('the damaged one is kept', () => fs.readdirSync(ud).some((f) => /^vault\.damaged-/.test(f) && fs.readFileSync(at(f)).equals(damaged)));
  await s.kill();
  const auth = at('auth.json'); fs.rmSync(auth); fs.mkdirSync(auth); fs.rmSync(at('auth.copy.json')); // a folder in its place can't be read, as a file another program holds
  await step('a password file that cannot be read is not taken for a new start', () => keyFile.blocked(auth) === true && keyFile.blocked(at('nothing.json')) === false);
  s = await start(ud); const page = await s.find('lock.html'); await sleep(1500);
  await step('the lock screen says so and offers no new password', async () => { const v = await page.evaluate(() => ({ text: document.getElementById('error').textContent, field: document.getElementById('pw').offsetParent !== null })); return (/password file/.test(v.text) && !v.field) || v; });
  await s.kill(); done();
})().catch((e) => { console.error(e); process.exit(1); });
