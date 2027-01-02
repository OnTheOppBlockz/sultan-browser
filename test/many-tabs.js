// Many tabs: the strip says how many are out of sight, and a link opened behind the page never vanishes unseen.
const fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep } = require('./app');
let failed = 0;
const ok = (name, yes, seen) => { console.log((yes ? 'PASS  ' : 'FAIL  ') + name + (yes ? '' : ' ' + JSON.stringify(seen))); if (!yes) failed++; };
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'many-tabs-'));
  fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ idleMinutes: 0, windowBounds: { x: 0, y: 0, width: 1280, height: 720 } }));
  const s = await start(ud), m = await s.unlock('correct horse 1', true);
  const see = () => m.evaluate(() => {
    const b = tabsEl.getBoundingClientRect(), inside = (t) => { const r = t.tab.getBoundingClientRect(), x = (r.left + r.right) / 2; return x >= b.left && x <= b.right; };
    return { n: tabs.length, away: tabs.filter((t) => !inside(t)).length, says: Number(document.getElementById('tabs-away').textContent), button: !overflowBtn.hidden,
      front: inside(current()), frontId: current().id, last: inside(tabs.at(-1)), narrow: Math.min(...tabs.map((t) => t.tab.offsetWidth)) };
  });
  const few = await see();
  ok('a few tabs: no counter', !few.button && !few.says, few);
  for (let i = 0; i < 24; i++) { await m.evaluate(() => { newTab(); }); await sleep(120); }
  await sleep(800);
  const many = await see();
  ok('every tab was opened', many.n === few.n + 24, many);
  ok('the strip says how many are out of sight', many.button && many.away > 0 && many.says === many.away, many);
  ok('the front tab is in sight and names keep their room', many.front && many.narrow >= 110, many);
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
  await m.evaluate(() => { for (const t of tabs.slice(3)) closeTab(t.id); });
  await sleep(1200);
  const again = await see();
  ok('back to a few: the counter goes', !again.button && !again.says && !again.away, again);
  ok('no errors', !s.errors.length, s.errors.slice(0, 3));
  await s.kill();
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
