// Back, reload and restarts work on error pages and in tabs that were asleep. Run: node test/back.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let up = true, slow = false;
  const server = http.createServer((req, res) => {
    if (req.url === '/broken') { res.statusCode = 502; return res.end(); }
    if (req.url === '/slow' || slow) return; // never answers
    if (!up && req.url === '/three') return req.socket.destroy();
    res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>' + req.url + '</title><a id="dead" href="http://localhost:1/dead">dead</a><a id="next" href="/three">next</a>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-back-'));
  let s = await start(ud), m = await s.unlock('back-test-12', true);
  const title = () => m.evaluate(() => current().view.getTitle());
  const press = async (k) => { await m.evaluate((k) => HOTKEYS[k](), k); await sleep(1100); return title(); };
  const click = async (id) => { await m.evaluate((id) => current().view.executeJavaScript('document.getElementById("' + id + '").click()', true), id); await sleep(1400); return title(); };
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) || a;
  await m.evaluate((u) => { newTab(u + '/one'); }, site); await sleep(1000);
  await m.evaluate((u) => { go(current().view, u + '/two'); }, site); await sleep(1000);
  await step('Back leaves an error page with one press', async () => { const e = await click('dead'); return is([e !== '/two', await press('back'), await press('back'), await press('forward')], [true, '/two', '/one', '/two']); });
  await step('reload tries the site again, and Back still works', async () => { up = false; const a = await click('next'); up = true; return is([a !== '/three', await press('reload'), await press('back')], [true, '/three', '/two']); });
  await step('a tab that slept goes back to the right page', async () => { await m.evaluate(() => { const t = current(); newTab('about:blank'); sleepTab(t); setTimeout(() => activate(t.id), 700); }); await sleep(2200); return is([await title(), await press('back')], ['/two', '/one']); });
  await step('Back and Forward look faint when there is nowhere to go', async () => {
    const faint = () => m.evaluate(() => ['btn-back', 'btn-forward'].map((b) => document.getElementById(b).classList.contains('nowhere')));
    const here = await faint(); await m.evaluate((u) => { newTab(u + '/fresh'); }, site); await sleep(1000); const fresh = await faint();
    await m.evaluate(() => closeTab(activeId)); await m.evaluate((u) => activate(tabs.find((t) => tabUrl(t) === u + '/one').id), site); await sleep(300);
    return is([here, fresh, await faint()], [[true, false], [true, true], [true, false]]);
  });
  await step('middle-click on Forward opens that page in a new tab', async () => {
    const before = await m.evaluate(() => tabs.length);
    await m.evaluate(() => document.getElementById('btn-forward').dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true }))); await sleep(1200);
    const x = await m.evaluate(() => [tabs.length, tabUrl(tabs[tabs.indexOf(current()) + 1]), current().view.getTitle()]);
    await m.evaluate(() => closeTab(tabs[tabs.indexOf(current()) + 1].id));
    return is(x, [before + 1, site + '/two', '/one']);
  });
  await step('a server error without a page says so', async () => { await m.evaluate((u) => { newTab(u + '/broken'); }, site); await sleep(1500); const x = await m.evaluate(() => [failedPage(safeUrl(current().view))?.url, urlEl.value]); const text = await m.evaluate(() => current().view.executeJavaScript('document.getElementById("code").textContent')); await m.evaluate(() => closeTab(activeId)); await m.evaluate((u) => activate(tabs.find((t) => tabUrl(t) === u + '/one').id), site); return is([...x, text], [site + '/broken', site + '/broken', 'HTTP 502']); });
  await step('a page that closes itself takes its tab along', async () => {
    const n = await m.evaluate(() => tabs.length); await m.evaluate((u) => { newTab(u + '/closes'); }, site); await sleep(1000);
    await m.evaluate(() => current().view.executeJavaScript('window.close()').catch(() => {})); await sleep(900);
    const x = [await m.evaluate(() => tabs.length), await m.evaluate(() => current().view.executeJavaScript('1+1').catch(() => 'dead'))];
    await m.evaluate((u) => activate(tabs.find((t) => tabUrl(t) === u + '/one').id), site); return is(x, [n, 2]);
  });
  await step('after switching tabs the keyboard is on the page', async () => {
    await m.evaluate(() => { newTab('about:blank'); urlEl.focus(); }); const back = await m.evaluate((u) => { const b = tabs.find((t) => tabUrl(t) === u + '/one').tab.getBoundingClientRect(); return [b.x + 40, b.y + 14]; }, site);
    await m.mouse.click(...back); await sleep(400); const a = await m.evaluate(() => document.activeElement.tagName);
    await m.evaluate(() => { HOTKEYS['focus-url'](); urlEl.value = 'changed my mind'; hideSuggest(); }); await m.keyboard.press('Escape'); await sleep(300);
    const x = [a, ...await m.evaluate(() => [document.activeElement.tagName, urlEl.value])]; await m.evaluate(() => closeTab(tabs.at(-1).id)); return is(x, ['WEBVIEW', 'WEBVIEW', site + '/one']);
  });
  await step('F3 opens the find bar and goes on to the next match', async () => {
    await m.evaluate(() => HOTKEYS['find-next']()); await sleep(600);
    const open = await m.evaluate(() => !document.getElementById('findbar').hidden);
    await m.evaluate(() => { const i = document.getElementById('find-input'); i.value = 'e'; i.dispatchEvent(new Event('input')); }); await sleep(700);
    const count = () => m.evaluate(() => document.getElementById('find-count').textContent.match(/\d+/)?.[0]);
    const a = await count(); await m.evaluate(() => HOTKEYS['find-next']()); await sleep(400); const b = await count(); await m.evaluate(() => HOTKEYS['find-prev']()); await sleep(400);
    const x = [open, a, b, await count()]; await m.evaluate(() => pageFind.close()); return is(x, [true, '1', '2', '1']);
  });
  await step('the reload button stops a page that never loads', async () => {
    await m.evaluate((u) => { go(current().view, u + '/slow'); }, site); await sleep(700);
    const busy = await m.evaluate(() => getComputedStyle(document.querySelector('#btn-reload .ic-stop')).display === 'block');
    await m.evaluate(() => document.getElementById('btn-reload').click()); await sleep(700);
    const after = await m.evaluate(() => [current().tab.classList.contains('loading'), current().view.getTitle(), getComputedStyle(document.querySelector('#btn-reload .ic-reload')).display !== 'none']);
    return is([busy, ...after], [true, false, '/one', true]);
  });
  await step('a new tab stopped before it loaded can be reloaded', async () => {
    slow = true; await m.evaluate((u) => { newTab(u + '/later'); }, site); await sleep(500); await m.evaluate(() => document.getElementById('btn-reload').click()); await sleep(500); slow = false;
    const wanted = await m.evaluate(() => tabUrl(current())); await m.evaluate(() => HOTKEYS.reload()); await sleep(1200); const x = [wanted, await title()]; await m.evaluate(() => closeTab(activeId)); return is(x, [site + '/later', '/later']);
  });
  await step('pages that failed are still there after a restart', async () => {
    await m.evaluate(async (u) => { await saveSetting({ restoreTabs: true }); newTab('http://localhost:1/offline'); newTab(u + '/last'); }, site); await sleep(3500);
    await s.quit(); s = await start(ud); m = await s.unlock('back-test-12'); await sleep(800);
    const list = await m.evaluate(() => tabs.map((t) => tabUrl(t))); return (list.includes('http://localhost:1/offline') && list.includes(site + '/last')) || list;
  });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
