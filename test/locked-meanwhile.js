// Sultan locks while a file window is open, or stops halfway: nothing is lost and nothing private is left behind. Run: node test/locked-meanwhile.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PW = 'locked-test-12';
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-locked-')), ud = path.join(dir, 'data'), file = path.join(dir, 'pick');
  // Loaded before Sultan: file windows take a while and then pick `file`; with SLOW_COPY every copy stops at its first piece
  const hook = path.join(dir, 'hook.js'); fs.writeFileSync(hook, `
    const M = require('module'), fs = require('fs'), load = M._load, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pick = async () => { await wait(2500); return { canceled: false, filePath: process.env.PICK, filePaths: [process.env.PICK] }; };
    M._load = function (name, ...rest) { const x = load.call(this, name, ...rest); if (name === 'electron' && x.dialog) { x.dialog.showSaveDialog = pick; x.dialog.showOpenDialog = pick; } return x; };
    if (process.env.SLOW_COPY) { const open = fs.promises.open; fs.promises.open = async (f, ...rest) => { const h = await open(f, ...rest); if (String(f).includes('svid')) { h.read = () => wait(60000); } return h; }; }`);
  const open = (env = {}) => start(ud, { env: { NODE_OPTIONS: '--require "' + hook.replace(/\\/g, '/') + '"', PICK: file, SULTAN_DOWNLOAD_DIR: dir, ...env } });
  let s = await open(), m = await s.unlock(PW, true);
  // Calls something that opens a file window, locks while it is open, and waits until it is through
  const lockDuring = async (call) => { m.evaluate(call, PW).catch(() => {}); await sleep(600); m.evaluate(() => window.sultan.lock()).catch(() => {}); await s.find('lock.html'); await sleep(3500); };
  await m.evaluate(() => window.sultan.loginsSave({ origin: 'https://a.test', username: 'jo', password: 'secret-1' }));

  await step('a good backup is not replaced by an empty one', async () => {
    fs.writeFileSync(file, 'the backup from last week');
    await lockDuring((pw) => window.sultan.backupExport(pw)); m = await s.unlock(PW);
    return fs.readFileSync(file, 'utf8') === 'the backup from last week' || 'replaced, ' + fs.statSync(file).size + ' bytes';
  });
  await step('passwords from a file do not reach a browser that locked meanwhile', async () => {
    fs.writeFileSync(file, 'url,username,password\nhttps://b.test,jo,secret-2\n');
    await m.evaluate(() => window.sultan.setDuress('decoy-password-1'));
    await lockDuring(() => window.sultan.loginsImport()); m = await s.unlock(PW);
    const n = await m.evaluate(async () => (await window.sultan.loginsList()).length); return n === 1 || n + ' logins';
  });
  await step('Sultan stopped in the middle of an export: the next start removes the half-finished file', async () => {
    const from = path.join(dir, 'in', 'clip.webm'); fs.mkdirSync(path.dirname(from)); fs.copyFileSync(path.join(__dirname, 'clip.webm'), from); // (an export never replaces a file it wasn't told to)
    await s.kill();
    s = await open({ PICK: from, SLOW_COPY: '1' }); m = await s.unlock(PW);
    if (!(await m.evaluate(() => window.sultan.videosImport())).ok) return 'not imported';
    m.evaluate(async () => { const [v] = await window.sultan.videosList(); window.sultan.videosExport(v.id); }).catch(() => {}); await sleep(1500);
    const parts = () => fs.readdirSync(dir).filter((f) => /part/.test(f)), before = parts().length;
    fs.writeFileSync(path.join(dir, 'yours.part'), 'x'); // somebody else's
    await s.kill(); s = await open(); await s.find('lock.html'); await sleep(1000);
    return before === 1 && parts().join() === 'yours.part' || { before, after: parts() };
  });
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
