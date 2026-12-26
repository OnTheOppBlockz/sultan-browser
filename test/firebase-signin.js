// A site that signs you in with Google's Firebase (its own little database) still knows you after Sultan locked, and forgets you
// when you sign out. Run: node test/firebase-signin.js
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const PW = 'firebase-test-1';
// Opens the database the way Firebase's own code does, first thing on the page
const PAGE = `<title>wait</title><script>
  const open = () => new Promise((yes, no) => { const q = indexedDB.open('firebaseLocalStorageDb', 1); q.onupgradeneeded = () => q.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); q.onsuccess = () => yes(q.result); q.onerror = no; });
  const run = async (mode, f) => { const db = await open(); return new Promise((yes) => { const t = db.transaction('firebaseLocalStorage', mode), q = f(t.objectStore('firebaseLocalStorage')); t.oncomplete = () => { db.close(); yes(q.result); }; }); };
  (async () => {
    if (location.pathname === '/login') await run('readwrite', (s) => s.put({ fbase_key: 'firebase:authUser:KEY:[DEFAULT]', value: { uid: 'u1', email: 'jo@test', stsTokenManager: { refreshToken: 'r-1' } } }));
    if (location.pathname === '/logout') await run('readwrite', (s) => s.clear());
    const all = await run('readonly', (s) => s.getAll()); document.title = all.length === 1 && all[0].value.stsTokenManager.refreshToken === 'r-1' ? 'signed in' : 'signed out';
  })();</script>`;
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-fire-')), key = path.join(dir, 'k.pem'), cert = path.join(dir, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(PAGE); });
  await new Promise((r) => server.listen(0, 'localhost', r));
  const site = 'https://localhost:' + server.address().port, s = await start(path.join(dir, 'data'), { args: ['--ignore-certificate-errors'] });
  let m = await s.unlock(PW, true);
  const open = async (p, ms = 1500) => { await m.evaluate((u) => { newTab(u); }, site + p); await sleep(ms); return m.evaluate(() => current().view.getTitle()); };
  const again = async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500); m = await s.unlock(PW); };
  await step('you sign in', async () => { const t = await open('/login', 5500); return t === 'signed in' || t; });
  await again();
  await step('after locking you still are', async () => { const t = await open('/'); return t === 'signed in' || t; });
  await step('you sign out', async () => { const t = await open('/logout', 5500); return t === 'signed out' || t; });
  await again();
  await step('and stay signed out after locking', async () => { const t = await open('/'); return t === 'signed out' || t; });
  await step('with "Stay signed in" off nothing is kept', async () => { await open('/login', 5500); await m.evaluate(() => saveSetting({ keepSignedIn: false })); await sleep(300); await again(); const t = await open('/'); return t === 'signed out' || t; });
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
