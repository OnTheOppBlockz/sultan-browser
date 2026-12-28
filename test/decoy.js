// The decoy browser never gives itself away: no "Sultan" in any text, tooltip, title or picture. Run: node test/decoy.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PW = 'decoy-real-12', DECOY = 'decoy-pass-12';
(async () => {
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<title>Shop</title><p>A page to read. '.repeat(50)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-decoy-'))); let m = await s.unlock(PW, true);
  await m.evaluate((p) => window.sultan.setDuress(p), DECOY); await m.evaluate(() => window.sultan.savedTabsSave({ name: 'Private evening', tabs: [{ url: 'https://example.com/' }] })); m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500);
  m = s.main = await s.unlock(DECOY); const site = 'http://localhost:' + server.address().port;
  // everything you can see, hear with a screen reader or read in a tooltip
  const traces = () => m.evaluate(() => {
    const out = new Set(), seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 1 && b.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && b.bottom > 0 && b.right > 0; };
    if (/sultan/i.test(document.title)) out.add('title: ' + document.title);
    for (const e of document.querySelectorAll('body *')) {
      if (!seen(e)) continue;
      for (const a of ['title', 'aria-label', 'placeholder', 'alt', 'value']) { const v = e.getAttribute(a) || (a === 'value' && typeof e.value === 'string' ? e.value : ''); if (/sultan/i.test(v)) out.add(e.tagName + '#' + e.id + ' ' + a + ': ' + v.slice(0, 80)); }
      for (const n of e.childNodes) if (n.nodeType === 3 && /sultan/i.test(n.data)) out.add(e.tagName + '#' + e.id + ' text: ' + n.data.trim().slice(0, 80));
      if (/sultan/i.test(getComputedStyle(e).backgroundImage) || (e.tagName === 'IMG' && /sultan-logo/.test(e.src))) out.add(e.tagName + '.' + e.className + ' picture');
    }
    return [...out];
  });
  const clean = async () => { await sleep(500); const x = await traces(); return x.length === 0 || x; };
  const page = () => m.evaluate(() => current().view.executeJavaScript('(document.title + " " + document.body.innerText).match(/[^\\n]{0,30}sultan[^\\n]{0,30}/i)?.[0] || ""'));
  await step('the window itself', clean);
  await step('a new tab', async () => { await m.evaluate(() => newTab()); await sleep(900); const x = await clean(); return x !== true ? x : (await page()) === '' || await page(); });
  await step('settings can\u2019t be opened by any route', () => m.evaluate(() => { document.getElementById('btn-settings').click(); openQuick(); const x = [document.getElementById('modal').hidden, document.getElementById('quick').hidden]; return (x[0] && x[1]) || x; }));
  await step('its own start page really searches', async () => { await m.evaluate(() => { newTab(new URL('start-decoy.html', location.href).href); }); await sleep(900);
    await m.evaluate(() => current().view.executeJavaScript('document.querySelector("input").value = "cats"; document.querySelector("form").requestSubmit()', true).catch(() => {})); await sleep(1500);
    const at = await m.evaluate(() => safeUrl(current().view)); return /google\.com\/search\?q=cats/.test(decodeURIComponent(at)) || at; });
  await step('an ordinary page', async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(900); return clean(); });
  await step('an error page', async () => { await m.evaluate(() => { newTab('http://localhost:8/x'); }); await sleep(1300); const x = await clean(); return x !== true ? x : (await page()) === '' || await page(); });
  await step('every error page', async () => {
    const bad = [];
    for (const c of [-202, -105, -7, 0, 1001, 2001, 2002, 2003, 3001]) {
      await m.evaluate((c) => { const u = new URL('error.html', location.href); u.search = new URLSearchParams({ c, d: '', u: 'http://a.test/', ...errorTheme() }); newTab(u.href); }, c); await sleep(350);
      const x = await page(); if (x) bad.push([c, x]);
    }
    return bad.length === 0 || bad;
  });
  for (const p of ['favs', 'later', 'downloads', 'history']) await step('panel: ' + p, async () => { if (!(await m.evaluate((p) => { const b = document.querySelector('[data-panel=' + p + ']'); if (!b || b.hidden) return false; b.click(); return true; }, p))) return true; const x = await clean(); await m.evaluate(() => closePanel()); return x; });
  await step('tabs you saved are not there, and can\'t be asked for', () => m.evaluate(async () => { crestEl.click(); const shown = /saved tabs/i.test(gxMenu.textContent); closeGxMenu(); return !shown && !(await window.sultan.savedTabsList()).length && !(await window.sultan.savedTabsOpen('Private evening')) && (await window.sultan.savedTabsSave({ name: 'x', tabs: [{ url: 'https://example.com/' }] })) === 'failed'; }));
  await step('the menu', async () => { await m.evaluate(() => crestEl.click()); const x = await clean(); await m.evaluate(() => closeGxMenu()); return x; });
  await step('sidebar setup', async () => { const b = await m.evaluate(() => { const b = document.getElementById('btn-sidesetup'); if (b.hidden || getComputedStyle(b).display === 'none') return false; b.click(); return true; }); const x = b ? await clean() : true; if (b) await m.evaluate(() => document.getElementById('btn-sidesetup').click()); return x; });
  for (const k of ['palette', 'find', 'tab-search', 'bookmark', 'watch-later', 'print', 'snapshot', 'reader', 'translate', 'theater', 'reopen-tab', 'open-blocked']) await step('shortcut: ' + k, async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(600); await m.evaluate((k) => { HOTKEYS[k]?.(); }, k); const x = await clean(); await m.keyboard.press('Escape'); await m.evaluate(() => { closeModal(); document.querySelector('dialog[open]')?.close(); while (tabs.length > 1) closeTab(tabs.at(-1).id); }); return x; });
  await step('site information', async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(700); await m.evaluate(() => document.getElementById('url-lock').click()); return clean(); });
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
