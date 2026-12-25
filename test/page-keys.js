// Shortcuts: the page may use a key first, Sultan acts when it doesn't. Needs a real keyboard: xdotool here, SendKeys on Windows.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const win = process.platform === 'win32';
// "ctrl+k" the way each system types it
const press = (keys) => {
  if (!win) return execFileSync('xdotool', ['key', '--clearmodifiers', keys]);
  const send = keys.replace('ctrl+', '^').replace('alt+', '%').replace('F6', '{F6}');
  execFileSync('powershell', ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('" + send + "')"]);
};
const PAGE = '<title>App</title><textarea id="t" style="width:400px;height:200px"></textarea><script>window.used = [];' +
  'addEventListener("keydown", (e) => { if (location.hash === "#app" && e.ctrlKey && ["k", "s", "f"].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); used.push(e.key); } }, true)</script>';
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(PAGE); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-keys-'))), m = await s.unlock('keys-test-1234', true);
  await m.bringToFront();
  const open = async (hash) => { await m.evaluate((u) => { newTab(u); }, site + hash); await sleep(1800); await m.evaluate(() => { focusPage(); current().view.executeJavaScript('document.getElementById("t").focus()'); }); await sleep(400); };
  const state = () => m.evaluate(async () => ({ used: await current().view.executeJavaScript('used.join()'), palette: !!document.querySelector('dialog.palette[open]'), find: !document.getElementById('findbar').hidden, tabs: tabs.length }));
  await step('a web app gets its own keys', async () => { await open('#app'); press('ctrl+k'); await sleep(900); press('ctrl+f'); await sleep(900); const x = await state(); return (x.used === 'k,f' && !x.palette && !x.find) || x; });
  await step('... but new tab stays yours', async () => { const n = (await state()).tabs; press('ctrl+t'); await sleep(1200); const x = await m.evaluate(() => tabs.length); return x === n + 1 || [n, x]; });
  await step('other pages leave them to Sultan', async () => { await open('#plain'); press('ctrl+k'); await sleep(900); const x = await state(); await m.evaluate(() => commandPalette.close()); return (x.palette && x.used === '') || x; });
  await step('once, not twice', async () => { await m.evaluate(() => focusPage()); await sleep(300); await m.evaluate(() => { window.zooms = 0; const z = HOTKEYS['zoom-in']; HOTKEYS['zoom-in'] = () => { zooms++; z(); }; }); press(win ? 'ctrl+{+}' : 'ctrl+plus'); await sleep(1100); const n = await m.evaluate(() => zooms); return n === 1 || n; });
  await step('Ctrl+U shows the page as text', async () => { await open('#plain'); press('ctrl+u'); await sleep(2500); const x = await m.evaluate(() => [current().view.getURL(), current().title, document.getElementById('url').value]); return x[0].startsWith('view-source:' + site) || x; });
  await step('F12 opens and closes the developer tools', async () => { await open('#plain'); const on = () => m.evaluate(() => current().view.isDevToolsOpened()); press(win ? '{F12}' : 'F12'); await sleep(2500); const a = await on(); await m.evaluate(() => HOTKEYS.devtools()); await sleep(1200); const b = await on(); return (a && !b) || [a, b]; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
