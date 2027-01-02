// A tab that sleeps gives back its memory and comes back as it was; what you are in the middle of never sleeps.
// xvfb-run -a node test/tab-sleep.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
// Three minutes of silence, as long as a short film
const FILM = Buffer.alloc(44 + 180 * 8000, 128); FILM.write('RIFF', 0); FILM.writeUInt32LE(FILM.length - 8, 4); FILM.write('WAVEfmt ', 8);
FILM.writeUInt32LE(16, 16); FILM.writeUInt16LE(1, 20); FILM.writeUInt16LE(1, 22); FILM.writeUInt32LE(8000, 24); FILM.writeUInt32LE(8000, 28); FILM.writeUInt16LE(1, 32); FILM.writeUInt16LE(8, 34); FILM.write('data', 36); FILM.writeUInt32LE(FILM.length - 44, 40);
const LONG = '<div style="height:5000px">long page</div>';
const PAGES = { film: '<video id="v" src="/film.wav" muted preload="auto"></video>', bank: '<script>window.was=sessionStorage.login||""</script><iframe src="/inner"></iframe>', inner: '<script>window.was=sessionStorage.login||""</script>',
  form: '<form method="post" action="/posted"><button id="b">Send</button></form>' };
(async () => {
  let posts = 0, down = false; const hits = {};
  const server = http.createServer((q, r) => {
    hits[q.url] = (hits[q.url] || 0) + 1; if (q.method === 'POST') posts++;
    if (down) return q.socket.destroy();
    if (q.url === '/film.wav') { const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : FILM.length - 1; r.writeHead(m ? 206 : 200, { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${FILM.length}` } : {}) }); return r.end(FILM.subarray(a, b + 1)); }
    const k = q.url.slice(1); r.setHeader('Content-Type', 'text/html'); if (k === 'offline') r.setHeader('Cache-Control', 'no-store'); r.end('<!doctype html><title>' + k + '</title><textarea id="t"></textarea><input id="s" type="search"><p id="e" contenteditable></p>' + (PAGES[k] || '') + LONG);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const at = 'http://localhost:' + server.address().port + '/';
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sleep-')); fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ idleMinutes: 0, langV: 1, autoSleepMinutes: 0 })); // (an old install)
  const s = await start(ud), m = await s.unlock('tab-sleep-123', true);
  const open = async (k) => { const id = await m.evaluate((u) => newTab(u).id ?? current().id, at + k); await sleep(1100); return id; };
  const js = (code, id) => m.evaluate((c, i) => (i ? tabs.find((t) => t.id === i) : current()).view.executeJavaScript(c, true), code, id);
  const type = async (sel, text) => { await js(`document.querySelector('${sel}').focus();0`); await m.evaluate(() => current().view.focus()); await m.evaluate((x) => current().view.insertText(x), text); await sleep(200); };
  const away = () => m.evaluate(() => activate(tabs[0].id));
  const gently = (id, urgent) => m.evaluate(async (i, u) => { const t = tabs.find((x) => x.id === i), r = await sleepGently(t, u); return [r, t.sleeping, !!t.view]; }, id, urgent);
  const why = (id) => m.evaluate((i) => window.sultan.tabBusy(tabs.find((t) => t.id === i).view.getWebContentsId()), id);
  const guests = () => m.evaluate(() => document.querySelectorAll('#views webview').length);

  await step('an install with the old default sleeps by itself now', () => m.evaluate(() => settings.autoSleepMinutes === 30 || settings.autoSleepMinutes));
  await step('a sleeping tab is gone from memory, and comes back at its place, with its way back', async () => {
    const id = await open('one'); for (const k of ['two', 'three']) { await m.evaluate((u) => current().view.loadURL(u), at + k); await sleep(400); }
    await js('scrollTo(0,1500)'); await sleep(2500); await away(); await sleep(400); const n = await guests(), r = await gently(id);
    await sleep(400); const gone = n - await guests(), shown = await m.evaluate((i) => { const t = tabs.find((x) => x.id === i); return [t.tab.classList.contains('sleeping'), t.title, tabUrl(t)]; }, id);
    await m.evaluate((i) => activate(i), id); await sleep(1500); const y = await js('scrollY'), url = await m.evaluate(() => current().view.getURL());
    const back = await m.evaluate(() => [current().view.canGoBack(), document.getElementById('omnibox')?.value ?? urlEl.value]); await m.evaluate(() => current().view.goBack()); await sleep(900); const before = await m.evaluate(() => current().view.getURL());
    return r[0] && gone === 1 && shown[0] && shown[1] === 'three' && shown[2] === at + 'three' && Math.abs(y - 1500) < 3 && url === at + 'three' && back[0] && /three/.test(back[1]) && before === at + 'two' || { r, gone, shown, y, url, back, before };
  });
  await step('put to sleep by hand, even half-written text is back', async () => { const id = await open('hand'); await type('#t', 'half written'); await sleep(2500); await away(); await sleep(300); const ok = await m.evaluate((i) => sleepTab(tabs.find((t) => t.id === i)), id); await sleep(700); await m.evaluate((i) => activate(i), id); await sleep(1500); const v = await js('t.value'); return ok && v === 'half written' || v; });
  await step('a sign-in the site keeps for this tab only is there again before its own code runs, also in a frame', async () => {
    const id = await open('bank'); await js('sessionStorage.login="jo";sessionStorage.basket="3 things";0'); await away(); await sleep(200); const r = await gently(id); await sleep(500); await m.evaluate((i) => activate(i), id); await sleep(1500);
    const got = await js('[was,sessionStorage.basket,frames[0].was]'); await js('sessionStorage.clear();location.reload();0'); await sleep(900); const again = await js('was');
    return r[0] && got.join() === 'jo,3 things,jo' && again === '' || { r, got, again }; });
  await step('in a workspace with its own sign-ins it comes back with those, not with yours', async () => {
    await m.evaluate(async (u) => { document.cookie = ''; newTab(u); await new Promise((x) => setTimeout(x, 900)); await current().view.executeJavaScript('document.cookie="who=me;max-age=9999;path=/";0'); addWorkspace('Second'); await setOwnSignIns(workspaces.at(-1).id, true); currentWs = workspaces.at(-1).id; newTab(u + '?w'); }, at + 'space'); await sleep(1300);
    await js('document.cookie="who=other;max-age=9999;path=/";sessionStorage.x="in here";0'); const id = await m.evaluate(() => current().id); await m.evaluate(() => { currentWs = 0; activate(tabs[0].id); }); await sleep(200); const r = await gently(id); await sleep(500);
    await m.evaluate((i) => activate(i), id); await sleep(1500); const got = await js('[document.cookie,sessionStorage.x]'); await m.evaluate(() => { currentWs = 0; activate(tabs[0].id); applyWsVisibility(); }); return r[0] && /who=other/.test(got[0]) && got[1] === 'in here' || { r, got }; });
  await step('woken while it is falling asleep, it just stays', async () => { const id = await open('quick'); await js('window.mark=7;0'); await away(); const ok = await m.evaluate((i) => { const t = tabs.find((x) => x.id === i); sleepTab(t); activate(i); return !t.sleeping; }, id); await sleep(1900); return ok && await js('window.mark') === 7; });
  await step('without a connection it comes back from memory, if the site allows that', async () => { const id = await open('cached'); await away(); await sleep(200); await gently(id); await sleep(500); down = true; await m.evaluate((i) => activate(i), id); await sleep(1500); down = false; const u = await js('document.title'); return u === 'cached' || u; });
  await step('if not, it says so, and "Try again" brings the page back', async () => {
    const id = await open('offline'); await away(); await sleep(200); await gently(id); await sleep(500); down = true; await m.evaluate((i) => activate(i), id); await sleep(1800);
    const bad = await m.evaluate(() => [current().view.getURL().includes('error.html'), tabUrl(current()), urlEl.value]); down = false; await js('(document.querySelector("#retry,#again,button")).click();0'); await sleep(1800); const good = await m.evaluate(() => current().view.getURL());
    return bad[0] && /offline/.test(bad[1] + bad[2]) && good === at + 'offline' || { bad, good }; });
  for (const [k, sel] of [['text', '#t'], ['editor', '#e']]) await step('with half-written text it stays awake (' + k + ')', async () => { const id = await open(k); await type(sel, 'dear friend'); await away(); const w = await why(id), r = await gently(id, true); return w === 'text' && !r[0] && r[2] || { w, r }; });
  await step('words in a search box don\'t count, nor does text you took out again', async () => { const id = await open('search'); await type('#s', 'cats'); const w1 = await why(id); await type('#t', 'x'); const w2 = await why(id); await js('t.value="";0'); await sleep(200); const w3 = await why(id); await away(); return [w1, w2, w3].join() === ',text,' || [w1, w2, w3]; });
  await step('a film you began stays, unless the PC runs out of memory', async () => { const id = await open('film'); const w0 = await why(id); await js('v.currentTime=80;0'); await sleep(700); const w = await why(id); await away(); const r = await gently(id), u = await gently(id, true); return !w0 && w === 'film' && !r[0] && u[0] === true || { w0, w, r, u }; });
  await step('a page that answers a form stays, so nothing is sent twice', async () => { const id = await open('form'); await js('document.getElementById("b").click();0'); await sleep(900); const w = await why(id); await away(); const r = await gently(id, true); return w === 'form' && !r[0] && posts === 1 || { w, r, posts }; });
  await step('pinned tabs, the tab in front and the ten used last are never taken', async () => {
    const r = await m.evaluate(async (u) => { for (let i = 0; i < 16; i++) { newTab(u + 'n' + i, { background: true }); } await new Promise((x) => setTimeout(x, 2500)); const now = Date.now(); tabs.forEach((t, i) => { t.lastActive = now - (100 + i) * 60000; }); setPinned(tabs.at(-1), true); const pinned = tabs.find((t) => t.pinned), last = tabs.filter((t) => !t.sleeping).sort((a, b) => b.lastActive - a.lastActive).slice(0, 10), awake = tabs.filter((t) => !t.sleeping).length; await sleepCheck(); return { pinned: !pinned.sleeping, last: last.every((t) => !t.sleeping), front: !current().sleeping, before: awake, after: tabs.filter((t) => !t.sleeping).length }; }, at);
    return r.pinned && r.last && r.front && r.after < r.before && r.after >= 10 || r; });
  await step('with "Never" nothing sleeps', async () => { await m.evaluate(() => saveSetting({ autoSleepMinutes: 0 })); const r = await m.evaluate(async () => { const n = tabs.filter((t) => !t.sleeping).length; for (const t of tabs) t.lastActive = 0; await sleepCheck(); return n === tabs.filter((t) => !t.sleeping).length; }); return r; });
  await step('closing a sleeping tab and opening it again works', async () => { const id = await open('closed'); await away(); await sleep(300); await m.evaluate((i) => { sleepTab(tabs.find((t) => t.id === i)); closeTab(i); }, id); await sleep(300); await m.evaluate(() => { reopenClosed(closedTabs.at(-1).id); }); await sleep(1500); const u = await m.evaluate(() => current().view?.getURL()); return u === at + 'closed' || u; });
  await step('a closed tab comes back with its place and its way back, once; after clearing the list only its address is left', async () => {
    const shut = () => m.evaluate(() => { closeTab(current().id); return closedTabs.at(-1).id; }), again = async (i) => { await m.evaluate((x) => { reopenClosed(x); }, i); await sleep(1500); return [await js('scrollY'), await m.evaluate(() => current().view.canGoBack()), await m.evaluate(() => current().view.getURL()), await m.evaluate(() => current().tab.querySelector('.title').textContent)]; };
    await open('c1'); await m.evaluate((u) => current().view.loadURL(u), at + 'c2'); await sleep(500); await js('scrollTo(0,1200)'); await sleep(2500); const a = await again(await shut());
    await sleep(300); const i = await shut(); const gone = await m.evaluate((x, u) => { const e = closedTabs.find((c) => c.id === x); clearRecentlyClosed(); closedTabs.push(e); return !!e; }, i); const b = await again(i);
    return Math.abs(a[0] - 1200) < 3 && a[1] && a[2] === at + 'c2' && a[3] === 'c2' && gone && b[2] === at + 'c2' && !b[1] || { a, b }; });
  await step('a closed answer to a form is not sent again', async () => { const n = posts; await open('form'); await js('document.getElementById("b").click();0'); await sleep(900); const i = await m.evaluate(() => { closeTab(current().id); return closedTabs.at(-1).id; }); await m.evaluate((x) => { reopenClosed(x); }, i); await sleep(1300); return posts === n + 1 || [n, posts]; });
  await step('no errors', () => s.errors.length === 0 || s.errors.slice(0, 3));
  await s.kill(); server.close();
  // "Never", once chosen, stays
  const s2 = await start(ud), m2 = await s2.unlock('tab-sleep-123');
  await step('and your "Never" is kept', () => m2.evaluate(() => settings.autoSleepMinutes === 0 || settings.autoSleepMinutes));
  await s2.kill(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
