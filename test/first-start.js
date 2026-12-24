// A brand-new Sultan fetches its real ad and scam lists itself (needs the internet), without an error window.
// Run:  node test/first-start.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, start, step, done } = require('./app');

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-first-'));
  const s = await start(ud, { env: { SULTAN_FILTER_LISTS: '', SULTAN_SITE_LISTS: '' } });
  await s.unlock('first-start-1', true);
  await step('the ad, scam and adult lists all arrive', async () => {
    const files = ['adblock-lists.json', 'sites-scam.bin', 'sites-adult.bin'], size = (f) => { try { return fs.statSync(path.join(ud, f)).size; } catch { return 0; } };
    for (let i = 0; i < 120 && !files.every(size); i++) await sleep(1000);
    console.log('      scam sites: ' + size(files[1]) / 8 + ', adult sites: ' + size(files[2]) / 8);
    return files.every(size) || { missing: files.filter((f) => !size(f)), log: s.log.match(/.*(could not be refreshed|Uncaught|Assertion).*/g) };
  }, 150000);
  await step('and nothing went wrong on the way', async () => !/Uncaught|AssertionError/.test(s.log) || s.log.slice(-500));
  await s.kill(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.error('FAIL ', e && e.stack); process.exit(1); });
