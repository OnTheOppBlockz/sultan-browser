// The license list opens inside Sultan, from Settings > About: xvfb-run -a node test/notices.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const { sleep, start } = require('./app');
(async () => {
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'notices-'))), m = await s.unlock('notices-test-123', true);
  await m.evaluate(() => { settings.settingsCategory = 'about'; openModal('Settings', renderSettings); });
  await m.evaluate(() => [...document.querySelectorAll('#modal-body button')].find((b) => b.textContent === 'Open-source licenses').click());
  await sleep(1200);
  const inside = m.frames().find((f) => f.url().endsWith('/notices.html'));
  assert(inside, 'the list opened');
  assert(await inside.evaluate(() => document.querySelectorAll('details').length) > 30, 'and has its parts');
  assert.match(await inside.evaluate(() => document.body.textContent), /Mozilla Public License Version 2\.0/i);
  if (process.argv[2]) await m.screenshot({ path: process.argv[2] });
  console.log('PASS the open-source licenses open from Settings');
  await s.kill(); process.exit();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
