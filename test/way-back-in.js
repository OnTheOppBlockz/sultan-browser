// Forgot your password: the recovery key, typed into the lock screen like a person would, lets you in with everything still there.
// A wrong key counts, a new key replaces the old one, and the last wrong try erases. Run: node test/way-back-in.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const OLD = 'old-password-12', NEW = 'new-password-34';
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-back-in-')));
  let m = await s.unlock(OLD, true);
  const first = await m.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Kept', url: 'https://kept.test/' }); return window.sultan.recoveryCreate(); });
  const second = await m.evaluate(() => window.sultan.recoveryCreate());
  const key = (r) => (typeof r === 'string' ? r : r.key || r.code);
  await step('Sultan gives you a key', async () => /^[A-Z2-7-]{32,}$/i.test(key(second) || '') || JSON.stringify(second));
  let l;
  const lock = async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500); l = await s.find('lock.html'); await sleep(900); };
  const said = () => l.evaluate(() => document.getElementById('error').textContent + ' ' + (document.getElementById('warn').hidden ? '' : document.getElementById('warn').textContent));
  const attempt = async (k, a, b = a) => {
    await l.evaluate((k, a, b) => { if (document.getElementById('recover').hidden) document.getElementById('forgot').click(); for (const [i, v] of [['rkey', k], ['rpw', a], ['rpw2', b]]) document.getElementById(i).value = v; document.getElementById('rgo').click(); }, k, a, b);
    await l.waitForFunction(() => !document.getElementById('rgo').disabled, { timeout: 20000 }); await sleep(200);
  };
  await lock();
  await step('the lock screen offers it', () => l.evaluate(() => !document.getElementById('forgot').hidden));
  await attempt(key(second), NEW, NEW + 'x');
  await step('two different new passwords are refused', async () => /match/.test(await said()) || said());
  await attempt(key(second).slice(0, 12), NEW);
  await step('half a key is refused without counting', async () => { const t = await said(); return (/32 letters/.test(t) && await l.evaluate(async () => (await window.sultan.authState()).remaining) === 5) || t; });
  await attempt(key(first), NEW);
  await step('the key it replaced no longer works, and counts', async () => { const t = await said(); return (/wrong/.test(t) && await l.evaluate(async () => (await window.sultan.authState()).remaining) === 4) || t; });
  l.evaluate((k, p) => { for (const [i, v] of [['rkey', k], ['rpw', p], ['rpw2', p]]) document.getElementById(i).value = v; document.getElementById('rgo').click(); }, key(second).toLowerCase().replace(/-/g, ' '), NEW).catch(() => {});
  m = await s.find('index.html'); await m.waitForFunction(() => typeof favorites !== 'undefined' && tabs.length > 0); await sleep(1200);
  await step('the right key opens Sultan, typed in small letters too, and your favorites are there', () => m.evaluate(() => favorites.some((f) => f.url === 'https://kept.test/')));
  await lock();
  await l.evaluate((p) => { document.getElementById('pw').value = p; document.getElementById('go').click(); }, OLD); await sleep(1500);
  await step('the forgotten password is gone', async () => /wrong/i.test(await said()) || said());
  m = await s.unlock(NEW);
  await step('the new password works', () => m.evaluate(() => favorites.some((f) => f.url === 'https://kept.test/')));
  await lock();
  for (let i = 0; i < 4; i++) await attempt('A'.repeat(32), NEW);
  await step('it says when only one try is left', async () => /Last attempt/.test(await said()) || said());
  await attempt('A'.repeat(32), NEW); await sleep(1500);
  await step('the fifth wrong key erases everything', async () => { l = await s.find('lock.html'); return l.evaluate(async () => !(await window.sultan.authState()).hasPassword); });
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
