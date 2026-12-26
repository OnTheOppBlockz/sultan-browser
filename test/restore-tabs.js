// Sultan loses power with many tabs open: everything is back afterwards, as it was. xvfb-run -a node test/restore-tabs.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let hits = new Set();
  const server = http.createServer((q, r) => { hits.add(q.url); r.setHeader('Content-Type', 'text/html'); r.end('<title>Page ' + q.url.slice(2) + '</title>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-')), open = () => start(ud, { env: { SULTAN_TAB_SAVE: '1500' } });
  let s = await open(), m = await s.unlock('restore-tabs-12', true);
  await m.evaluate(async (site) => {
    await saveSetting({ restoreTabs: true }); addWorkspace('Work'); const work = workspaces.at(-1).id;
    for (let i = 0; i < 300; i++) newTab(site + '/p' + i, { quiet: true, restored: { url: site + '/p' + i, title: 'Page ' + i }, ws: i % 10 === 9 ? work : 0 });
    const t = (i) => tabs.find((x) => (x.sleepUrl || '').endsWith('/p' + i) || knownTabUrl(x).endsWith('/p' + i));
    const g = { id: 7, name: 'Films', color: 3, folded: false }; for (const i of [20, 21, 22]) t(i).group = g;
    t(30).tabMuted = true; newTab(site + '/plive'); newTab(site + '/plast'); activate(t(150).id);
  }, site);
  const look = () => m.evaluate(() => tabs.filter((t) => /\/p(\d+|live|last)$/.test(knownTabUrl(t) || t.sleepUrl || '')).map((t) => [(knownTabUrl(t) || t.sleepUrl).split('/p').pop(), t.title, t.ws || 0, t.group ? t.group.name + t.group.color : '', !!t.tabMuted, t.id === activeId].join('|')));
  await sleep(6000); const before = await look();
  await step('300 tabs, an island, a workspace and a muted tab are open', async () => before.length === 302 && before.filter((x) => x.includes('Films3')).length === 3 && before.filter((x) => x.includes('|true|')).length === 1 || before.length);
  await s.kill(); hits = new Set(); s = await open(); m = await s.unlock('restore-tabs-12'); await sleep(2500);
  const after = await look();
  await step('after a power cut all of them are back, in order, as they were', async () => { const wrong = before.map((x, i) => [x, after[i]]).filter(([a, b]) => a !== b); return !wrong.length && after.length === before.length || [after.length, wrong.slice(0, 4)]; });
  await step('only the one you were on loads', async () => (hits.size <= 2 && hits.has('/p150')) || [...hits]);
  await step('locking and unlocking keeps them too', async () => { m.evaluate(() => window.sultan.lock()).catch(() => {}); await s.find('lock.html'); await sleep(800); m = await s.unlock('restore-tabs-12'); await sleep(1500); const now = await look(); return now.join() === after.join() || now.length; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
