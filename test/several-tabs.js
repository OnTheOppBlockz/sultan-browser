// Several tabs at once, links to selected text, and memory that tabs give back. Run: node test/several-tabs.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let asked = 0;
  const server = http.createServer((req, res) => { asked++; res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'max-age=999' }); res.end('<title>' + req.url + '</title><p id="p">One two three, with a dash - and an &amp; sign.</p>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-several-')), hook = path.join(dir, 'hook.js');
  // Loaded before Sultan: menus can't be clicked by a test, so the wanted entry is chosen when one opens; memory is given back after 3 seconds instead of 15
  fs.writeFileSync(hook, "const M = require('module'), load = M._load; M._load = function (n, ...r) { const x = load.call(this, n, ...r); if (n === 'electron' && x.Menu && !x.Menu.tested) { x.Menu.tested = true; const build = x.Menu.buildFromTemplate; x.Menu.buildFromTemplate = (t) => { const m = build.call(x.Menu, t), flat = (l) => l.flatMap((i) => [i, ...(i.submenu ? flat(i.submenu.items) : [])]); m.popup = (o) => { const want = require('fs').readFileSync(process.env.WANT, 'utf8'), all = flat(m.items); require('fs').writeFileSync(process.env.WANT + '.seen', all.map((i) => i.label).join('|')); const hit = all.find((i) => i.label === want || i.label.endsWith('. ' + want)); if (hit) hit.click(); setImmediate(() => o && o.callback && o.callback()); }; return m; }; } return x; };");
  const want = path.join(dir, 'want'); fs.writeFileSync(want, '');
  const s = await start(path.join(dir, 'data'), { env: { NODE_OPTIONS: '--require "' + hook.replace(/\\/g, '/') + '"', WANT: want } }), m = await s.unlock('several-test-12', true);
  await m.evaluate(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 3000 : ms, ...a); });
  await m.evaluate(async (u) => { for (const n of [1, 2, 3, 4, 5, 6]) { newTab(u + '/' + n); await new Promise((r) => setTimeout(r, 350)); } }, site);
  await sleep(900);
  const names = () => m.evaluate(() => tabs.filter(inWs).map((t) => t.title.replace('/', '')).slice(1).join(''));
  const picked = () => m.evaluate(() => [...document.querySelectorAll('.tab.picked')].map((n) => n.querySelector('.title').textContent.replace('/', '')).join(''));
  const click = (n, ...keys) => m.evaluate(async (n, keys) => { const t = tabs.find((x) => x.title === '/' + n); t.tab.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, ctrlKey: keys.includes('ctrl'), shiftKey: keys.includes('shift') })); }, n, keys);
  const menu = async (n, entry) => { fs.writeFileSync(want, entry); await m.evaluate((n) => { tabs.find((x) => x.title === '/' + n).tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); }, n); await sleep(700); return fs.readFileSync(want + '.seen', 'utf8'); };
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) || a;

  await step('Ctrl+click adds tabs to the one you are on, without leaving it', async () => { await click(6); await click(2, 'ctrl'); await click(4, 'ctrl'); return is([await picked(), await m.evaluate(() => current().title)], ['246', '/6']); });
  await step('Ctrl+click again takes one away; Escape and a normal click end it', async () => { await click(4, 'ctrl'); const a = await picked(); await m.evaluate(() => current().tab.querySelector('.tab-select').focus()); await m.keyboard.press('Escape'); const b = await picked(); await click(3, 'ctrl'); await click(5); return is([a, b, await picked(), await m.evaluate(() => current().title)], ['26', '', '', '/5']); });
  await step('Shift+click takes everything in between, in both directions', async () => { await click(4); await click(6, 'shift'); const a = await picked(); await click(2, 'shift'); return is([a, await picked()], ['456', '234']); });
  await step('Shift and the arrow keys do the same', async () => {
    await m.keyboard.press('Escape'); await click(2); await m.evaluate(() => current().tab.querySelector('.tab-select').focus());
    await m.keyboard.down('Shift'); await m.keyboard.press('ArrowRight'); await m.keyboard.press('ArrowRight'); await m.keyboard.up('Shift'); return is(await picked(), '234');
  });
  await step('the menu says how many, and mutes all of them', async () => { const seen = await menu(3, 'Mute tab'); return is([/^Selected tabs: 3\|/.test(seen), await m.evaluate(() => tabs.filter((t) => t.tabMuted).map((t) => t.title).join('')), await picked()], [true, '/2/3/4', '234']); });
  await step('a group of them, with one name', async () => {
    await menu(3, 'Add to new group'); await m.waitForSelector('.group-editor input'); await m.type('.group-editor input', 'Work'); await m.keyboard.press('Enter'); await sleep(400);
    return is(await m.evaluate(() => { const g = new Set(tabs.map((t) => t.group).filter(Boolean)); return [g.size, tabs.filter((t) => t.group).map((t) => t.title).join('')]; }), [1, '/2/3/4']);
  });
  await step('dragging one moves them all, in the same order', async () => {
    await menu(3, 'Remove from group'); const kept = await names(); await m.evaluate(() => clearPicked()); if (kept !== '123456') return kept; await click(2); await click(3, 'ctrl'); await click(5, 'ctrl');
    const at = (n, part) => m.evaluate((n, part) => { const r = tabs.find((x) => x.title === '/' + n).tab.getBoundingClientRect(); return [r.x + r.width * part, r.y + r.height / 2]; }, n, part);
    const from = await at(3, 0.4), to = await at(6, 0.8); await m.mouse.move(...from); await m.mouse.down(); await m.mouse.move(from[0] + 12, from[1], { steps: 3 }); await m.mouse.move(...to, { steps: 8 }); await m.mouse.up(); await sleep(400);
    return is(await names(), '146235');
  });
  await step('a workspace takes them, and you go along with the page you are on', async () => {
    await m.evaluate(() => { addWorkspace('Second'); switchWorkspace(0); clearPicked(); }); await sleep(300); await click(2); await click(3, 'ctrl'); await menu(3, 'Second');
    return is(await m.evaluate(() => [wsName(currentWs), current().title, tabs.filter((t) => t.ws === currentWs && !t.pinned && /^.[0-9]$/.test(t.title)).map((t) => t.title).join('')]), ['Second', '/2', '/2/3']);
  });
  await step('closing them keeps the rest, and Ctrl+Shift+T brings them back', async () => {
    await m.evaluate(() => switchWorkspace(0)); await sleep(300); await click(4); await click(6, 'ctrl'); await click(5, 'ctrl'); await menu(4, 'Close selected tabs'); const left = await m.evaluate(() => tabs.filter((t) => /^.[456]$/.test(t.title)).length);
    await m.evaluate(async () => { for (let i = 0; i < 3; i++) { HOTKEYS['reopen-tab'](); await new Promise((r) => setTimeout(r, 500)); } }); await sleep(900);
    return is([left, await m.evaluate(() => tabs.filter((t) => /^.[456]$/.test(t.title)).length)], [0, 3]);
  });
  await step('a link to the selected text opens the page there', async () => {
    await click(1); await sleep(500); fs.writeFileSync(want, 'Copy link to selected text');
    await m.evaluate(() => current().view.executeJavaScript("getSelection().selectAllChildren(document.getElementById('p'))", true)); await sleep(200);
    await m.evaluate(() => { const v = current().view, r = v.getBoundingClientRect(); v.sendInputEvent({ type: 'mouseDown', button: 'right', x: 60, y: 24, clickCount: 1 }); v.sendInputEvent({ type: 'mouseUp', button: 'right', x: 60, y: 24, clickCount: 1 }); return r.x; }); await sleep(900);
    const link = await m.evaluate(async () => { window.focus(); urlEl.focus(); await new Promise((r) => setTimeout(r, 200)); return navigator.clipboard.readText(); }); return link === site + '/1#:~:text=One%20two%20three%2C%20with%20a%20dash%20%2D%20and%20an%20%26%20sign.' || link;
  });
  await step('a tab you left gives memory back without loading its page again', async () => {
    await m.evaluate((u) => { newTab(u + '/rest'); }, site); await sleep(900); await m.evaluate(() => current().view.executeJavaScript('window.mark = 7; 0')); const before = asked;
    const calls = await m.evaluate(async () => { const t = current(); activate(tabs.find((x) => x.title === '/1').id); const timer = !!t.restTimer; await new Promise((r) => setTimeout(r, 4500)); activate(t.id); await new Promise((r) => setTimeout(r, 300)); return [timer, t.sleeping, await t.view.executeJavaScript('window.mark')]; });
    return is([...calls, asked - before], [true, false, 7, 0]);
  });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
