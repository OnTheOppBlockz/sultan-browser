// Saved logins: copying a password without showing it, and it leaves the clipboard again. Settings > About: asking for an update.
// Run: node test/copy-login.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-copy-'));
  const s = await start(ud, { env: { SULTAN_CLIP_MS: '2500' } }), m = await s.unlock('copy-login-123', true); await sleep(1000);
  await m.evaluate(() => window.sultan.loginsSave({ url: 'https://shop.test/', username: 'jo', password: 'Secret-77' }));
  const clip = () => m.evaluate(() => navigator.clipboard.readText().catch((e) => 'unreadable ' + e.message));
  const copy = async () => { await m.evaluate(() => { closePanel(); document.getElementById('btn-logins').click(); }); await sleep(900); await m.evaluate(() => [...document.querySelectorAll('.login-row .nav-btn')].find((b) => b.title === T('Copy')).click()); await sleep(500); };
  await step('copied, and never shown', async () => { await copy(); const x = [await clip(), await m.evaluate(() => document.body.innerText.includes('Secret-77')), await m.evaluate(() => document.getElementById('toast').textContent)]; return (x[0] === 'Secret-77' && !x[1] && x[2].includes('Copied')) || x; });
  await step('gone from the clipboard after its time', async () => { await sleep(3000); const x = await clip(); return !x.includes('Secret-77') || x; });
  await step('something newer stays', async () => { await copy(); await m.evaluate(() => navigator.clipboard.writeText('my own text')); await sleep(3000); const x = await clip(); return x === 'my own text' || x; });
  await step('a wrong account copies nothing', async () => (await m.evaluate(() => window.sultan.loginsCopy({ origin: 'https://shop.test', username: 'nobody' }))) === false);
  await step('asking for an update says how it went', async () => {
    await m.evaluate(() => { closePanel(); document.getElementById('btn-settings').click(); setTimeout(() => document.querySelector('[data-category=about]').click(), 250); }); await sleep(900);
    const b = 'Check for updates'; await m.evaluate((t) => [...document.querySelectorAll('#modal button')].find((x) => x.textContent === T(t)).click(), b); await sleep(500);
    return m.evaluate(() => document.querySelector('#modal').innerText.includes(T('Couldn\u2019t check for updates. Check the internet connection and try again.'))); });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
