// Open tabs saved under a name: saved, closed, opened again, never lost or shown to the wrong eyes. Run: node test/saved-tabs.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
function saveControls(disabled) {
  const b = [...document.querySelectorAll('#modal .saved-tabs-actions button')];
  return b.length === 2 && b[0].textContent === 'Save' &&
    b[1].textContent === 'Save and close tabs' && b.every(x => x.disabled === disabled);
}
function vaultFilesClear(dir) {
  const files = fs.readdirSync(dir).filter(f => /^vault|settings/.test(f));
  return files.includes('vault.bin') && fs.statSync(path.join(dir, 'vault.bin')).size > 0 &&
    !files.some(f => /movies|localhost/i.test(fs.readFileSync(path.join(dir, f), 'latin1')));
}
(async () => {
  const asked = [], server = http.createServer((q, r) => { asked.push(q.url); r.setHeader('Content-Type', 'text/html'); r.end('<title>Page ' + q.url.slice(1) + '</title>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-saved-')), PW = 'saved-test-12';
  const s = await start(dir); let m = await s.unlock(PW, true);
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) || a;
  const urls = () => m.evaluate(() => tabs.map((t) => tabUrl(t).replace(/^http:\/\/localhost:\d+\//, '')).filter((u) => !/start\.html|google/.test(u)).join());
  const press = async (text) => { await m.evaluate((text) => [...document.querySelectorAll('#modal button')].find((b) => b.textContent === text).click(), text); await sleep(500); };
  const name = async (text) => { await m.evaluate(() => { openSavedTabs(); }); await sleep(400); await m.type('#modal input', text); };
  const rows = () => m.evaluate(() => [...document.querySelectorAll('#saved-tabs .open')].map((n) => n.textContent.replace(/\s+·.*/, '')));

  await m.evaluate(async (site) => {
    for (const n of [1, 2, 2, 3]) { newTab(site + '/' + n); await new Promise((r) => setTimeout(r, 400)); }
    const [a, b] = tabs.filter((t) => tabUrl(t).endsWith('/2')); a.group = b.group = { id: 1, name: 'Film', color: 2, folded: false };
    newTab(START_PAGE + '?zx=1'); setPinned(newTab(site + '/pin'), true); activate(tabs.find((t) => tabUrl(t).endsWith('/3')).id);
  }, site);
  await sleep(700);
  await step('without a name nothing can be saved', async () => {
    await m.evaluate(() => openSavedTabs()); await sleep(400);
    const disabled = await m.evaluate(saveControls, true);
    await m.type('#modal .saved-tabs-actions input', 'Movies');
    return disabled && await m.evaluate(saveControls, false);
  });
  await step('save and close: only the saved tabs go, a pinned one stays', async () => { await name('Movies'); await press('Save and close tabs'); return is(await urls(), 'pin'); });
  await step('it is in the list with its number of tabs', async () => { await m.evaluate(() => openSavedTabs()); await sleep(400); return is(await rows(), ['MoviesTabs: 4']); });
  asked.length = 0;
  await step('opening brings them back in order, and only the last one used loads', async () => {
    await m.click('#saved-tabs .open'); await sleep(1200);
    return is([await urls(), await m.evaluate(() => tabUrl(current()).slice(-2)), asked.filter((u) => /^\/\d/.test(u))], ['pin,1,2,2,3', '/3', ['/3']]);
  });
  await step('the group is there too; opening twice gives a second group, not a mixed one', async () => {
    await m.evaluate(() => openSavedTabs()); await sleep(400); await m.click('#saved-tabs .open'); await sleep(500);
    return is(await m.evaluate(() => { const g = [...new Set(tabs.map((t) => t.group).filter(Boolean))]; return g.map((x) => x.name + tabs.filter((t) => t.group === x).length).concat(new Set(g.map((x) => x.id)).size); }), ['Film2', 'Film2', 2]);
  });
  await step('a name you already use is only replaced when you say so', async () => {
    await m.evaluate(() => { const one = tabs.find((t) => tabUrl(t).endsWith('/1')); for (const t of tabs.filter((t) => !t.pinned && t !== one)) closeTab(t.id); });
    await name('movies'); await press('Save'); const before = await rows(); await press('Replace'); return is([before, await rows()], [['MoviesTabs: 4'], ['moviesTabs: 1']]);
  });
  await step('a full disk: it says so, keeps the typed name, and what was saved before stays', async () => {
    await name('Lost'); fs.mkdirSync(path.join(dir, 'vault.bin.tmp')); await press('Save');
    const typed = await m.evaluate(() => document.querySelector('#modal input').value); fs.rmSync(path.join(dir, 'vault.bin.tmp'), { recursive: true });
    await m.evaluate(() => { closeModal(); openSavedTabs(); }); await sleep(400); return is([typed, await rows()], ['Lost', ['moviesTabs: 1']]);
  });
  await step('the window looks right', async () => { if (process.env.SHOT) await m.screenshot({ path: process.env.SHOT }); return m.evaluate(() => { const c = document.querySelector('#modal .card'); return c.scrollWidth <= c.clientWidth; }); });
  await step('no address or name lies readable on the disk', () => vaultFilesClear(dir));
  await step('they are still there after locking', async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); m = await s.unlock(PW); await m.evaluate(() => openSavedTabs()); await sleep(400); return is(await rows(), ['moviesTabs: 1']); });
  await step('deleting asks for a second click', async () => {
    await press('Delete'); const first = (await rows()).length; await press('Click again to delete'); return is([first, (await rows()).length], [1, 0]);
  });
  await step('addresses that are no web pages are refused, all or nothing', async () => is(await m.evaluate(async (site) => [await window.sultan.savedTabsSave({ name: 'x', tabs: [{ url: site }, { url: 'file:///C:/secret' }] }), await window.sultan.savedTabsSave({ name: ' ', tabs: [{ url: site }] }), (await window.sultan.savedTabsList()).length], site), ['failed', 'failed', 0]));
  await step('an empty search page is skipped, a search is kept', () => m.evaluate(() => isEmptyStart(START_PAGE) && isEmptyStart(START_PAGE + '?zx=1') && !isEmptyStart(START_PAGE + '?q=cats') && !isEmptyStart('https://www.google.com/search?q=cats')));
  await step('a damaged set from a backup is refused or put right, never half taken', () => {
    const { cleanSet } = require('../saved-tabs'), one = (x, at) => cleanSet({ name: 'n', at, tabs: [{ url: 'https://a.test/', ...x }] });
    return is([one({ url: 'https://' }), one({}, 1e300).at <= Date.now(), one({ title: { toString: 1 } }).tabs[0].title, one({ group: { id: -1 } }).tabs[0].group ?? 'none'], [null, true, '', 'none']);
  });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
