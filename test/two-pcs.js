// Two real Sultans that sync through a pretend cloud: each has its own folder, and files are only copied when we say so.
// Run:  xvfb-run -a node test/two-pcs.js        (Linux)   or   node test/two-pcs.js   (Windows)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, start, ok, step, done } = require('./app');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-two-'));
  const pc = (name) => { const p = { name, ud: path.join(root, name), folder: path.join(root, name + '-cloud'), pw: 'two-pcs-' + name + '-1' }; fs.mkdirSync(p.folder); return p; };
  const a = pc('a'), b = pc('b');
  const open = async (p, first) => { p.s = await start(p.ud, { env: { SULTAN_DIALOG_PATH: p.folder } }); p.m = await p.s.unlock(p.pw, first); };
  const files = (p) => fs.readdirSync(p.folder).filter((f) => f.endsWith('.sultansync'));
  const own = async (p) => { for (let i = 0; i < 40 && !p.file; i++) { p.file = files(p)[0]; await sleep(250); } return p.file; };
  const cloud = () => { for (const [x, y] of [[a, b], [b, a]]) if (x.file && fs.existsSync(path.join(x.folder, x.file))) fs.copyFileSync(path.join(x.folder, x.file), path.join(y.folder, x.file)); };
  const look = (p) => p.m.evaluate(async () => ({
    fav: favorites.filter((f) => f.type !== 'folder').map((f) => f.title).sort(), later: (await window.sultan.laterList()).map((w) => w.title).sort(),
    logins: (await Promise.all((await window.sultan.loginsList()).map(async (l) => l.username + '=' + ((r) => r && r.password || r)(await window.sultan.loginsReveal({ origin: l.origin, username: l.username }))))).sort() }));
  const add = (p, t) => p.m.evaluate(async (t) => { favorites = await window.sultan.vaultAdd({ title: t, url: 'https://' + t + '.test/' }); }, t);
  const remove = (p, t) => p.m.evaluate(async (t) => { favorites = await window.sultan.vaultRemove('https://' + t + '.test/'); }, t);
  const login = (p, u, pw) => p.m.evaluate((u, pw) => window.sultan.loginsSave({ origin: 'https://shop.test', username: u, password: pw }), u, pw);
  // the cloud copies every few seconds until both show the same
  const settle = async (good, secs = 150) => { let x, y; for (let i = 0; i < secs / 3; i++) { await sleep(3000); cloud(); [x, y] = [await look(a), await look(b)]; if (JSON.stringify(x) === JSON.stringify(y) && good(x)) return true; } return { a: x, b: y }; };

  await open(a, true); await open(b, true);
  await add(a, 'only-a'); await add(a, 'both'); await add(b, 'only-b'); await add(b, 'both'); await login(a, 'jo', 'first');
  await step('two PCs with different favorites join and end up with everything', async () => {
    const r = await a.m.evaluate(() => window.sultan.syncStart()); if (!r.ok) return r; await own(a);
    const code = await a.m.evaluate(() => window.sultan.syncCode()); cloud();
    const j = await b.m.evaluate((c) => window.sultan.syncStart(c), code); if (!j.ok) return j;
    b.file = files(b).find((f) => f !== a.file);
    return settle((x) => x.fav.join() === 'both,only-a,only-b' && x.logins.join() === 'jo=first');
  }, 200000);
  await step('both change things at the same moment, offline: nothing is lost', async () => {
    await Promise.all([add(a, 'a-new'), add(b, 'b-new'), a.m.evaluate(() => window.sultan.laterAdd({ url: 'https://va.test/', title: 'film a' })), b.m.evaluate(() => window.sultan.laterAdd({ url: 'https://vb.test/', title: 'film b' })), login(a, 'ann', 'x1'), login(b, 'bob', 'x2')]);
    return settle((x) => ['a-new', 'b-new', 'only-a', 'only-b', 'both'].every((t) => x.fav.includes(t)) && x.later.join() === 'film a,film b' && x.logins.length === 3);
  }, 200000);
  await step('the same password changed on both: the newer one wins on both', async () => { await login(a, 'jo', 'older'); await sleep(1200); await login(b, 'jo', 'newer'); return settle((x) => x.logins.includes('jo=newer')); }, 200000);
  await step('a favorite deleted on one PC disappears on the other and stays gone', async () => { await remove(a, 'both'); const r = await settle((x) => !x.fav.includes('both')); if (r !== true) return r; await add(b, 'later-on'); return settle((x) => x.fav.includes('later-on') && !x.fav.includes('both')); }, 300000);
  await step('a half-copied file and a cloud "conflict copy" do no harm', async () => {
    const f = fs.readFileSync(path.join(a.folder, a.file));
    fs.writeFileSync(path.join(b.folder, a.file), f.subarray(0, f.length >> 1)); fs.writeFileSync(path.join(b.folder, a.file.replace('.sultansync', ' (1).sultansync')), f);
    await add(b, 'during'); await sleep(8000); const x = await look(b); if (!x.fav.includes('only-a') || !x.fav.includes('during')) return x;
    await add(a, 'after'); return settle((y) => y.fav.includes('after') && y.fav.includes('during') && !y.fav.includes('both'));
  }, 200000);
  await step('one PC loses power right after a change: the change still arrives', async () => { await add(a, 'power'); await a.s.kill(); await add(b, 'meanwhile'); await sleep(5000); await open(a); return settle((x) => x.fav.includes('power') && x.fav.includes('meanwhile')); }, 240000);
  await step('the cloud folder is gone for a while: Sultan says so and catches up', async () => {
    const away = b.folder + '-away'; fs.renameSync(b.folder, away); await add(b, 'offline'); await sleep(6000);
    const st = await b.m.evaluate(() => window.sultan.syncStatus()); fs.renameSync(away, b.folder); if (!st.error) return st;
    return settle((x) => x.fav.includes('offline'));
  }, 200000);
  ok(!a.s.errors.length && !b.s.errors.length, 'no script errors in Sultan ' + [...a.s.errors, ...b.s.errors].slice(0, 3).join(' / '));
  await a.s.kill(); await b.s.kill(); try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.error('FAIL ', e && e.stack); process.exit(1); });
