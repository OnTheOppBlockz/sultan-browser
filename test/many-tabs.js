// Many tabs: 50 stay in sight and alive, without a counter, and a link opened behind the page never vanishes unseen.
const fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep } = require('./app');
let failed = 0;
const ok = (name, yes, seen) => { console.log((yes ? 'PASS  ' : 'FAIL  ') + name + (yes ? '' : ' ' + JSON.stringify(seen))); if (!yes) failed++; };
(async () => {
  // Pages of its own: 50 times Google at once is answered with a question for robots, which never finishes loading
  const server = require('http').createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Page ' + q.url + '</title>text'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'many-tabs-'));
  fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ idleMinutes: 0, windowBounds: { x: 0, y: 0, width: 1280, height: 720 } }));
  const s = await start(ud), m = await s.unlock('correct horse 1', true);
  const see = () => m.evaluate(() => {
    const b = tabsEl.getBoundingClientRect(), inside = (t) => { const r = t.tab.getBoundingClientRect(), x = (r.left + r.right) / 2; return x >= b.left && x <= b.right; };
    return { n: tabs.length, away: tabs.filter((t) => !inside(t)).length,
      front: inside(current()), frontId: current().id, last: inside(tabs.at(-1)), narrow: Math.min(...tabs.map((t) => t.tab.offsetWidth)) };
  });
  const few = await see();
  for (let i = 0; i < 50; i++) { await m.evaluate((u) => { newTab(u); }, site + i); await sleep(120); }
  await sleep(800);
  const many = await see();
  ok('every tab was opened', many.n === few.n + 50, many);
  // On a small screen the strip scrolls once the icons lie side by side
  const fit = await m.evaluate(() => Math.floor((tabsEl.clientWidth - 112) / 20));
  ok('all of them are in sight, or as many as there is room for, the front tab too', many.away <= Math.max(0, many.n - 1 - fit) + 1 && many.front && many.narrow >= 20, { ...many, fit });
const silent = await m.evaluate(async () => { const t0 = Date.now(), slow = []; await Promise.all(tabs.map(async (t, i) => { const a = await Promise.race([t.view.executeJavaScript('1').catch((e) => 'error ' + e.message), new Promise((r) => setTimeout(r, 40000, 'silent'))]); if (a !== 1) slow.push([i, a, t.title, t.view.getURL().slice(0, 60), t.tab.classList.contains('loading')]); window.lastAnswer = Date.now() - t0; })); return slow; });
  ok('each one still works', !silent.length, [silent.length, silent.slice(0, 4)]);
  console.log('      the last of them answered after ' + await m.evaluate(() => lastAnswer) + ' ms');
  await m.evaluate(() => { const t = current(); newTab('about:blank', { background: true, opener: t }); });
  await sleep(1000);
  const behind = await see();
  ok('a tab opened behind the page is there, in sight, and the front stays', behind.n === many.n + 1 && behind.last && behind.front && behind.frontId === many.frontId, behind);
  // Each question to the main process holds up the whole window: one per visit in the history once took most of a second
  const asked = await m.evaluate(async () => {
    const now = Date.now(); for (let i = 0; i < 2000; i++) history.push({ url: 'https://h' + i + '.test/', title: 'H' + i, at: now - i });
    const view = current().view, real = view.getURL; let n = 0, heard = 0; view.getURL = function () { n++; return real.call(this); };
    view.addEventListener('page-title-updated', () => heard++);
    for (let i = 0; i < 5; i++) { await view.executeJavaScript('document.title="(' + i + ') new"'); await new Promise((r) => setTimeout(r, 120)); }
    delete view.getURL; history.length = 0; return [heard, n];
  });
  ok('a page that keeps changing its title is no work, however long the history', asked[0] >= 5 && asked[1] < 60, asked);
  // Six clicks without moving the mouse close six tabs, and once it leaves the strip the others spread out
  await m.evaluate(() => activate(tabs[12].id)); await sleep(500);
  const cross = await m.evaluate(() => { const r = current().tab.querySelector('.close').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const open = await m.evaluate(() => tabs.length); await m.mouse.move(cross[0] - 2, cross[1]);
  for (let i = 0; i < 6; i++) { await m.mouse.click(...cross); await sleep(220); }
  const closed = open - await m.evaluate(() => tabs.length); await m.mouse.move(600, 60, { steps: 3 }); await sleep(400);
  const loose = await m.evaluate(() => tabs.every((t) => !t.tab.style.width));
  ok('clicking the cross again and again closes one tab after the other', closed === 6 && loose, [closed, loose]);
  await m.evaluate(() => { for (const t of tabs.slice(3)) closeTab(t.id); });
  await sleep(1200);
  const again = await see();
  ok('back to a few: the names are back', !again.away && again.narrow >= 110, again);
  ok('no errors', !s.errors.length, s.errors.slice(0, 3));
  await s.kill();
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
