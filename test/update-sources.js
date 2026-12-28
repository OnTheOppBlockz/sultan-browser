// Where Sultan looks for its updates, one place after the other. Run: node --test test/update-sources.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { EventEmitter } = require('node:events'), source = fs.readFileSync(path.join(__dirname, '../updates.js'), 'utf8');
function sultan(places) { // places: 'down', 'old', 'new', 'forged' (its download is refused) or 'slow'
  const calls = {}, asked = [], notices = [], u = new EventEmitter(); let at = -1, running = 0;
  u.setFeedURL = (o) => { assert.equal(running, 0, 'the place changes only between two searches'); at++; asked.push(o); };
  u.checkForUpdates = async () => {
    const kind = places[at % places.length]; if (kind === 'down') throw Error('no answer'); if (kind === 'old') return { isUpdateAvailable: false };
    running++; const downloadPromise = (async () => { await new Promise((r) => setTimeout(r, kind === 'slow' ? 60 : 1)); running--; if (kind === 'forged') throw Error('wrong signature'); u.emit('update-downloaded', { version: '9.0.0' }); })();
    downloadPromise.catch(() => {}); return { isUpdateAvailable: true, downloadPromise };
  };
  const ctx = { settings: { autoUpdate: true }, fromUI: () => true, mode: 'real', vaultKey: 'x', userFile: (n) => n, mainWin: { isDestroyed: () => false, webContents: { send: (...a) => notices.push(a) } } };
  const parts = { electron: { app: { isPackaged: true, getVersion: () => '1.0.0' }, ipcMain: { handle: (n, f) => { calls[n] = f; } } }, 'electron-updater': { autoUpdater: u }, './package.json': { updateKeys: ['k'] }, './update-check': { guard: () => async () => true }, fs: { rm() {} } };
  const module = { exports: {} }; vm.runInNewContext(source, { module, require: (n) => parts[n], process: { env: {}, versions: process.versions }, setTimeout: () => 0, setInterval: () => 0, setImmediate });
  module.exports(ctx).setupUpdater();
  return { asked, notices, check: () => calls['update:check']({}), rest: () => new Promise((r) => setTimeout(r, 90)) };
}
const N = sultan(['down']);
test('it has more than one place, all over https, GitHub last', async () => {
  assert.equal(await N.check(), 'failed'); assert(N.asked.length >= 2);
  assert(N.asked.every((o) => o.provider === 'github' || o.url.startsWith('https://'))); assert.equal(N.asked.at(-1).provider, 'github');
});
for (const [name, first, last, answer, ready] of [['the first place is gone', 'down', 'new', 'found', true], ['the first place has only an old version', 'old', 'new', 'found', true], ['the first place offers a forged one', 'forged', 'new', 'found', true],
  ['nothing newer anywhere', 'old', 'old', 'newest', false], ['one place down, the other has nothing newer', 'down', 'old', 'newest', false], ['only the forged one', 'forged', 'old', 'found', false]])
  test(name, async () => { const s = sultan([...Array(N.asked.length - 1).fill(first), last]); assert.equal(await s.check(), answer); await s.rest(); assert.equal(s.notices.length > 0, ready); });
test('asked twice while it downloads: one search', async () => { const s = sultan(['slow']); const [a, b] = await Promise.all([s.check(), s.check()]); assert.deepEqual([a, b, s.asked.length], ['found', 'found', 1]); await s.rest(); assert.equal(await s.check(), 'ready'); });
