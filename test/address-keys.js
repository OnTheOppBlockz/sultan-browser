// The address bar in the real app: links pasted in a messy way, Alt+Enter and Ctrl+Enter. xvfb-run -a node test/address-keys.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>' + q.url + '</title>page'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const at = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'address-'))), m = await s.unlock('address-keys-1', true);
  await m.evaluate((u) => { newTab(u); }, at + '/first'); await sleep(1200);
  const fill = (text) => m.evaluate((x) => { urlEl.focus(); urlEl.value = ''; const data = new DataTransfer(); data.setData('text/plain', x); if (urlEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))) { urlEl.value = x; urlEl.dispatchEvent(new InputEvent('input', { bubbles: true })); } }, text);
  const now = () => m.evaluate(() => [tabs.length, knownTabUrl(current())]);
  const enter = async (key) => { if (key) await m.keyboard.down(key); await m.keyboard.press('Enter'); if (key) await m.keyboard.up(key); await sleep(900); };
  for (const [what, text] of [['in angle brackets', '<URL>'], ['in quotes', '\u201eURL\u201c'], ['with a sign nobody sees', '\u200bURL'], ['broken over two lines', 'URL'.replace('URL', at + '/li\r\n  nk')]])
    await step('a link ' + what + ' opens, and is not sent to the search engine', async () => { const url = at + '/li' + (/lines/.test(what) ? 'nk' : what.length); await fill(text.replace('URL', url)); await enter(); const [, u] = await now(); return u === url || u; });
  await step('Alt+Enter opens it in a new tab and leaves this one', async () => { const [n, before] = await now(), id = await m.evaluate(() => activeId); await fill(at + '/new'); await enter('Alt'); const [k, u] = await now(); return k === n + 1 && u === at + '/new' && await m.evaluate((i) => knownTabUrl(tabs.find((t) => t.id === i)), id) === before || [n, k, u]; });
  await step('Ctrl+Enter makes www.….com of a name, and nothing of anything else', async () => { await fill('example'); await enter('Control'); const a = await now(); await fill('two words'); await enter('Control'); const b = await now(); return a[1] === 'https://www.example.com/' && b[1] === a[1] || [a, b]; });
  await step('no errors', () => s.errors.length === 0 || s.errors.slice(0, 3));
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
