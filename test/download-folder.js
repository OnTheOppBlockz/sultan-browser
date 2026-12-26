// Downloads go straight to the Downloads folder, without a file window, and the folder can be changed for good. Run: node test/download-folder.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-folder-')), usual = path.join(dir, 'Downloads'), mine = path.join(dir, 'mine'), hook = path.join(dir, 'hook.js');
  fs.mkdirSync(usual); fs.mkdirSync(mine);
  // Loaded before Sultan: its own Downloads folder for this test, and a folder window that picks `mine`
  fs.writeFileSync(hook, "const M = require('module'), load = M._load; M._load = function (n, ...r) { const x = load.call(this, n, ...r); if (n === 'electron' && x.app && !x.app.tested) { x.app.tested = true; const get = x.app.getPath.bind(x.app); x.app.getPath = (k) => (k === 'downloads' ? process.env.USUAL : get(k)); x.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [process.env.MINE] }); } return x; };");
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + req.url.slice(1) + '"' }); res.end('hello'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const open = () => start(path.join(dir, 'data'), { env: { NODE_OPTIONS: '--require "' + hook.replace(/\\/g, '/') + '"', USUAL: usual, MINE: mine } });
  let s = await open(), m = await s.unlock('folder-test-12', true);
  const get = async (name) => { await m.evaluate((u) => { newTab(u); }, 'http://localhost:' + server.address().port + '/' + name); await sleep(2500); };
  const has = (d) => fs.readdirSync(d).sort().join();
  await step('a file lands in the Downloads folder by itself', async () => { await get('one.zip'); return has(usual) === 'one.zip' || has(usual); });
  await step('the same name again gets a number', async () => { await get('one.zip'); return has(usual) === 'one (1).zip,one.zip' || has(usual); });
  await step('the button is at the top right and opens the list there', async () => {
    await m.evaluate(() => { document.getElementById('btn-downloads').click(); }); await m.waitForSelector('.dl');
    const x = await m.evaluate(() => { const b = document.getElementById('btn-downloads').getBoundingClientRect(), d = drawer.getBoundingClientRect(); return [b.right > innerWidth - 40, b.top < 110, Math.round(innerWidth - d.right) === 0, d.width < innerWidth / 2, d.top >= b.bottom - 1, document.querySelectorAll('.dl').length]; });
    return x.join() === 'true,true,true,true,true,2' || x;
  });
  const settingsPage = () => m.evaluate(async () => { settings.settingsCategory = 'downloads'; openModal('Settings', renderSettings); await new Promise((r) => setTimeout(r, 600)); const g = document.querySelector('#modal .download-location'); return [g.querySelector('[role=status]').textContent, g.querySelector('input').checked, g.querySelectorAll('button')[1].disabled]; });
  await step('Settings show the folder', async () => { const x = await settingsPage(); return x.join() === [usual, false, true].join() || x; });
  await step('a new folder is used from then on', async () => { await m.evaluate(() => { document.querySelector('#modal .download-location button').click(); }); await sleep(500); await m.evaluate(() => closeModal()); await get('two.pdf'); return has(mine) === 'two.pdf' || has(mine); });
  await step('... also after a restart', async () => { await s.kill(); s = await open(); m = await s.unlock('folder-test-12'); const x = await settingsPage(); await m.evaluate(() => closeModal()); await get('three.txt'); return x[0] === mine && has(mine) === 'three.txt,two.pdf' || { x, now: has(mine) }; });
  await step('Reset goes back to the Downloads folder', async () => { await settingsPage(); await m.evaluate(() => { document.querySelectorAll('#modal .download-location button')[1].click(); }); await sleep(500); const x = await settingsPage(); return x[0] === usual || x; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
