// Passkeys in the real app, with a simulated security chip instead of Windows Hello (which needs a person).
// Run:  xvfb-run -a node test/passkeys.js        (Linux)   or   node test/passkeys.js   (Windows)
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8796, DEBUG = 9346, SITE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>Passkeys</title><p>passkeys'); });
const create = (name) => navigator.credentials.create({ publicKey: { rp: { name: 'Test' }, user: { id: new TextEncoder().encode(name), name, displayName: name }, challenge: new Uint8Array(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
  authenticatorSelection: { residentKey: 'required', userVerification: 'required' } } }).then((c) => c.id, (e) => 'ERR ' + e.name + ' ' + e.message);
const get = () => navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), userVerification: 'required' } }).then((c) => new TextDecoder().decode(c.response.userHandle), (e) => 'ERR ' + e.name + ' ' + e.message);

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-passkeys-'));
  fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0}'); // nobody moves the mouse here, and Sultan would lock itself
  const app = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [ROOT, '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: SITE + '/list.txt', SULTAN_SITE_LISTS: '{}' }, stdio: 'ignore' });
  const finish = async (code) => { const gone = new Promise((r) => app.once('exit', r)); app.kill(); await Promise.race([gone, sleep(5000)]); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ } process.exit(code); };
  setTimeout(() => { console.log('FAIL  timed out'); finish(1); }, 90000);
  let browser = null;
  for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + DEBUG, defaultViewport: null }); } catch { /* not up yet */ } }
  const find = async (part) => { for (let i = 0; i < 80; i++) { const p = (await browser.pages()).find((x) => x.url().includes(part)); if (p) return p; await sleep(250); } };
  const lock = await find('lock.html'); await sleep(800);
  await lock.evaluate(() => { for (const id of ['pw', 'pw2']) document.getElementById(id).value = 'passkey-test'; });
  try { await lock.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
  const main = await find('index.html'); await sleep(2500);
  await main.evaluate((u) => tabs[0].view.loadURL(u).catch(() => {}), SITE + '/'); await sleep(2000);
  const page = await (await browser.targets()).find((t) => t.type() === 'webview' && t.url().startsWith(SITE)).page();
  ok(await page.evaluate(() => typeof PublicKeyCredential === 'function' && isSecureContext), 'websites can ask for passkeys');
  console.log('      Windows Hello or similar on this machine: ' + await page.evaluate(() => PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  const cdp = await page.createCDPSession();
  await cdp.send('WebAuthn.enable', { enableUI: false });
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const id = await page.evaluate(create, 'jacob');
  ok(!/^ERR/.test(id), 'a passkey can be created (' + id.slice(0, 60) + ')');
  const who = await page.evaluate(get);
  ok(who === 'jacob', 'and used to sign in (' + who + ')');
  await page.evaluate(create, 'second');
  const asked = page.evaluate(get);
  await sleep(1500);
  const choices = await main.evaluate(() => [...document.querySelectorAll('.passkey-choice')].map((b) => b.textContent));
  ok([...choices].sort().join() === 'jacob,second', 'with two accounts Sultan asks which one (' + choices + ')');
  if (choices.length) await main.evaluate(() => [...document.querySelectorAll('.passkey-choice')].find((b) => b.textContent === 'second').click());
  const second = await Promise.race([asked, sleep(5000).then(() => 'no answer')]);
  ok(second === 'second', 'and signs in with it (' + second + ')');
  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
