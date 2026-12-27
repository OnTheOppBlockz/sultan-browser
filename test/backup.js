// A backup brings everything you set up to a new PC, and never doubles or overwrites anything. Run: node test/backup.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const dir = (n) => fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-backup-' + n + '-')), file = path.join(dir('file'), 'x.sultanbackup');
  const opts = { env: { SULTAN_DIALOG_PATH: file } }, PW = 'backup-test-12', first = dir('a'), second = dir('b');
  const site = 'http://localhost:9/';
  const look = (m) => m.evaluate(async () => { const a = await window.sultan.autofillList(); return JSON.stringify({ a: a.addresses.map((x) => x.name + x.street), c: a.cards.map((x) => x.last4), p: panelSites.map((x) => x.url), w: workspaces.map((x) => x.name), t: tabs.filter((x) => x.pinned).map(tabUrl), s: (await window.sultan.savedTabsList()).map((x) => x.name + x.count) }); });
  const restore = async (m) => {
    await m.evaluate(async (pw) => { openModal('Settings', renderSettings); const b = [...document.querySelectorAll('#modal button')].find((x) => x.textContent === 'Restore from backup\u2026'), f = b.closest('.add-login').querySelector('input'); f.value = pw; b.click(); }, PW);
    await sleep(1800); const note = await m.evaluate(() => [...document.querySelectorAll('#modal .hint')].map((x) => x.textContent).find((x) => /restore[d:]|Restored|already have/.test(x))); await m.evaluate(() => closeModal()); return note;
  };
  let s = await start(first, opts), m = await s.unlock(PW, true);
  await m.evaluate(async (u) => {
    await window.sultan.autofillSave('address', { name: 'Test Person', street: 'Main Street 1', city: 'Town' });
    await window.sultan.autofillSave('card', { name: 'Test Person', number: '4111 1111 1111 1111', expMonth: 4, expYear: 2031 });
    await window.sultan.savedTabsSave({ name: 'Evening', tabs: [{ url: u + 'film', title: 'Film' }] });
    addWorkspace('Work'); panelSites.push({ url: u + 'chat', title: 'Chat' }); savePanelSites(); drawPanelButtons();
    setPinned(newTab(u + 'mail', { quiet: true }), true); await new Promise((r) => setTimeout(r, 800));
  }, site);
  const was = await look(m);
  await step('the backup is written', async () => (await m.evaluate((pw) => window.sultan.backupExport(pw), PW)).ok);
  await step('nothing in it can be read without the password', () => { const raw = fs.readFileSync(file).toString('latin1'); return !/4111|Main Street|localhost|Work|Evening/.test(raw); });
  await step('restoring it here adds nothing twice', async () => { const note = await restore(m); const now = await look(m); return (now === was && /^Restored: 0\. Already there: [1-9]\d*\. Kept your version: 0\. Did not fit: 0\. Invalid items: 0\.$/.test(note)) || { note, was, now }; });
  await s.kill();
  s = await start(second, opts); m = await s.unlock('other-test-34', true);
  await step('on a new PC everything is there at once', async () => { const note = await restore(m); const now = await look(m); return (now === was && /^Restored: [1-9]\d*\. Already there: \d+\. Kept your version: 0\. Did not fit: 0\. Invalid items: 0\.$/.test(note)) || { note, was, now }; });
  await step('the restored pinned tab loads only when you open it', () => m.evaluate(() => tabs.find((t) => t.pinned).sleeping === true));
  await step('... and it is still there after locking', async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); m = await s.unlock('other-test-34'); const now = await look(m); return now === was || { was, now }; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
