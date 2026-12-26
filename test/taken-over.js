// A website has taken over its own page process and speaks to Sultan directly: what it can get. xvfb-run -a node test/taken-over.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>x</title><form><input autocomplete="cc-number"><input autocomplete="cc-name"></form>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  // stands for the taken-over process: a copy of Sultan whose page script lets the page ask for anything it wants
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taken-')), root = path.join(__dirname, '..'), copy = path.join(dir, 'sultan'); fs.mkdirSync(copy);
  for (const f of fs.readdirSync(root)) if (/\.(js|html|css|json|txt)$/.test(f)) fs.copyFileSync(path.join(root, f), path.join(copy, f));
  for (const d of ['i18n', 'assets', 'node_modules']) fs.symlinkSync(path.join(root, d), path.join(copy, d), 'junction');
  fs.appendFileSync(path.join(copy, 'guest-preload.js'), "\n;contextBridge.exposeInMainWorld('evil', { ask: (c, ...a) => ipcRenderer.invoke(c, ...a), sync: (c, ...a) => ipcRenderer.sendSync(c, ...a) });\n");
  const s = await start(path.join(dir, 'data'), { program: copy }), m = await s.unlock('taken-over-12', true);
  await m.evaluate(async (o) => { await window.sultan.autofillSave('card', { name: 'Jo', number: '4111111111111111', expMonth: 1, expYear: 2030 }); await window.sultan.loginsSave({ origin: 'https://bank.test', username: 'jo', password: 'secret-1' }); favorites = await window.sultan.vaultAdd({ title: 'Mine', url: 'https://mine.test/' }); }, site);
  await m.evaluate((u) => { newTab(u); }, site); await sleep(1500);
  const page = await s.browser.targets().find((t) => t.url() === site).page();
  await step('it can speak to Sultan (or this test shows nothing)', async () => (await page.evaluate(() => typeof window.evil)) === 'object');
  await step('it gets no card number while you do nothing', async () => page.evaluate(async () => { const l = await evil.ask('sultan:autofill-list', 'card'); return (l.length === 1 && !JSON.stringify(l).includes('41111') && (await evil.ask('sultan:autofill-get', 'card', l[0].id)) === null) || l; }));
  const v = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; });
  await step('you still pick a card with a click and the keyboard', async () => { await m.mouse.click(v[0] + 60, v[1] + 18); await sleep(700); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(600); const got = await page.evaluate(() => [...document.querySelectorAll('input')].map((i) => i.value).join('|')); return got === '4111111111111111|Jo' || got; });
  await step('nothing of yours answers to it', async () => {
    const names = ['logins:for', 'logins:list', 'logins:reveal', 'vault:list', 'vault:get', 'bookmarks:change', 'autofill:list', 'backup:export', 'sync:code', 'settings:get', 'settings:set', 'filters:get', 'videos:list', 'download:action', 'update:install', 'wipe:now', 'recovery:create', 'auth:verify', 'page:snapshot', 'ext:install', 'history:keep', 'workspaces:set'];
    const got = await page.evaluate(async (names) => { const out = []; for (const n of names) { const r = await evil.ask(n, 'https://bank.test', 'x').catch(() => null); if (r) out.push([n, JSON.stringify(r).slice(0, 80)]); } return out; }, names);
    const loud = got.filter(([, r]) => /secret-1|mine\.test|bank\.test|41111/.test(r)); return !got.length || (!loud.length && got) || loud; });
  await step('and nothing was changed or lost', async () => m.evaluate(async () => (await window.sultan.loginsList()).length === 1 && (await window.sultan.vaultAdd({ title: 'Two', url: 'https://two.test/' })).length === 2));
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
