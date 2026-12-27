// The real updater, in the real engine, against a local "release page": only signed updates get through.
// Run: node node_modules/electron/cli.js --no-sandbox test/update-signed.cjs   (Linux: with xvfb-run -a)
const { app } = require('electron');
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process');
const { guard, sign } = require('../update-check');
const make = () => { const k = crypto.generateKeyPairSync('ed25519'); return { key: k.privateKey, secret: k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), open: k.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64') }; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-'));
let failures = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) failures++; };
app.setPath('userData', path.join(root, 'data'));
app.whenReady().then(async () => {
  const mine = make(), spare = make(), thief = make(), keys = [mine.open, spare.open];
  let exe, yml; const server = http.createServer((q, r) => { if (/\.yml/.test(q.url)) return r.end(yml); r.setHeader('Content-Length', exe.length); r.end(exe); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = 'http://127.0.0.1:' + server.address().port;
  const { NsisUpdater } = require('electron-updater');
  let n = 0;
  function updaterFor(url) {
    const u = new NsisUpdater({ provider: 'generic', url }); u.logger = null; u.forceDevUpdateConfig = true; u.disableDifferentialDownload = true; u.autoDownload = false;
    fs.writeFileSync(path.join(root, 'app-update.yml'), `provider: generic\nurl: ${url}\nupdaterCacheDirName: c${n++}\n`); u.updateConfigPath = path.join(root, 'app-update.yml'); u.on('error', () => {});
    return u;
  }
  async function offer({ version = '999.9.9', text = 'installer', signed, signedVersion = version, swap, use = keys }) {
    exe = Buffer.from(text); const file = path.join(root, 'x.exe'); fs.writeFileSync(file, exe);
    const signature = signed && await sign(file, signedVersion, signed.key);
    if (swap) exe = Buffer.from(swap); // the file is exchanged, and latest.yml says so: only the signature gives it away
    const sha512 = crypto.createHash('sha512').update(exe).digest('base64');
    yml = `version: ${version}\nfiles:\n  - url: S-${version}.exe\n    sha512: ${sha512}\n    size: ${exe.length}\npath: S-${version}.exe\nsha512: ${sha512}\nreleaseDate: '2026-12-26T00:00:00.000Z'\n` + (signature ? `sultanSignature: ${signature}\n` : '');
    const u = updaterFor(url);
    const genuine = guard(u, use); let ready = null; const seen = new Promise((r) => u.on('update-downloaded', async (i) => { ready = await genuine(i); r(); }));
    let error = ''; await u.checkForUpdates().then(() => u.downloadUpdate()).then(() => seen).catch((e) => { error = e.message; });
    return ready === true ? 'taken' : /not signed by|is not signed/.test(error) ? 'refused' : 'odd: ' + error;
  }
  const is = async (what, o, want) => { const got = await offer(o); ok(got === want, what + (got === want ? '' : ' -> ' + got)); };
  await is('a signed update is taken', { signed: mine }, 'taken');
  await is('so is one signed with the spare key', { signed: spare }, 'taken');
  await is('one without a signature is refused', {}, 'refused');
  await is('one signed by somebody else is refused', { signed: thief }, 'refused');
  await is('an exchanged installer is refused, even with a matching checksum', { signed: mine, swap: 'evil' }, 'refused');
  await is('an old installer sold as a new version is refused', { signed: mine, signedVersion: '2.8.0' }, 'refused');
  await is('before there is a key, updates work as they did', { use: [] }, 'taken');

  // A genuine installer is on offer, together with an extra package that nobody signed
  {
    exe = Buffer.from('installer'); const file = path.join(root, 'x.exe'); fs.writeFileSync(file, exe);
    const sum = (b) => crypto.createHash('sha512').update(b).digest('base64'), evil = 'evil package'; let fetched = false;
    server.on('request', (q) => { if (/evil/.test(q.url)) fetched = true; });
    yml = `version: 999.9.9\nfiles:\n  - url: S-999.9.9.exe\n    sha512: ${sum(exe)}\n    size: ${exe.length}\npath: S-999.9.9.exe\nsha512: ${sum(exe)}\nreleaseDate: '2026-12-26T00:00:00.000Z'\npackages:\n  x64:\n    path: ${url}/evil.7z\n    sha512: ${sum(evil)}\n    size: 12\n  ia32:\n    path: ${url}/evil.7z\n    sha512: ${sum(evil)}\n    size: 12\nsultanSignature: ${await sign(file, '999.9.9', mine.key)}\n`;
    const u = updaterFor(url); u.disableWebInstaller = undefined; guard(u, keys); await u.checkForUpdates().then(() => u.downloadUpdate()).catch(() => {});
    ok(!fetched, 'an extra package that nobody signed is not even fetched');
  }
  // An update that lies there already may not start before its signature was checked, however fast Sultan is closed
  for (const [what, by, want] of [['an unsigned one lying there never starts', thief, 0], ['a genuine one lying there starts once it was checked', mine, 1]]) {
    exe = Buffer.from('lying there ' + want); const file = path.join(root, 'x.exe'); fs.writeFileSync(file, exe); const sha512 = crypto.createHash('sha512').update(exe).digest('base64');
    yml = `version: 999.9.9\nfiles:\n  - url: S-999.9.9.exe\n    sha512: ${sha512}\n    size: ${exe.length}\npath: S-999.9.9.exe\nsha512: ${sha512}\nreleaseDate: '2026-12-26T00:00:00.000Z'\nsultanSignature: ${await sign(file, '999.9.9', by.key)}\n`;
    const u = updaterFor(url); let started = 0; u.doInstall = () => { started++; return true; };
    const helper = await u.getOrCreateDownloadHelper(), pending = helper.cacheDirForPendingUpdate; fs.mkdirSync(pending, { recursive: true });
    fs.writeFileSync(path.join(pending, 'S-999.9.9.exe'), exe); fs.writeFileSync(path.join(pending, 'update-info.json'), JSON.stringify({ fileName: 'S-999.9.9.exe', sha512, isAdminRightsRequired: false }));
    const genuine = guard(u, keys); let early = 0, checked; const seen = new Promise((r) => u.on('update-downloaded', (i) => { checked = genuine(i); u.install(true, false); early = started; u.quitAndInstallCalled = false; checked.then(r); }));
    await u.checkForUpdates().then(() => u.downloadUpdate()).then(() => seen); u.install(true, false);
    ok(early === 0 && started === want, what + ' -> ' + [early, started]);
  }

  // the signing tool of the release build
  const dir = path.join(root, 'rel'), dist = path.join(dir, 'dist'); fs.mkdirSync(path.join(dir, 'tools'), { recursive: true }); fs.mkdirSync(dist);
  for (const f of ['update-check.js', 'tools/sign-update.js']) fs.copyFileSync(path.join(__dirname, '..', f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '3.1.0', updateKeys: keys })); fs.writeFileSync(path.join(dist, 'S.exe'), 'real');
  const tool = (secret) => { fs.writeFileSync(path.join(dist, 'latest.yml'), "version: 3.1.0\npath: S.exe\nreleaseDate: '2026'\n"); try { execFileSync(process.execPath, ['tools/sign-update.js', 'dist'], { cwd: dir, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', SULTAN_UPDATE_KEY: secret }, stdio: 'pipe' }); return fs.readFileSync(path.join(dist, 'latest.yml'), 'utf8'); } catch { return 'stopped'; } };
  ok(/^sultanSignature: \S{80,}$/m.test(tool(mine.secret)), 'the release build signs the installer');
  ok(tool('') === 'stopped' && tool(thief.secret) === 'stopped', 'and stops when the key is missing or wrong');
  server.close(); console.log(failures ? failures + ' check(s) failed' : 'All checks passed'); app.exit(failures ? 1 : 0);
}).catch((e) => { console.log('FAIL  ' + e.stack); app.exit(1); });
