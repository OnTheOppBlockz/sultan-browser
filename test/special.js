// Odd PCs: a user name with umlauts and spaces, large scaling, a small screen, a window that was on a screen that is gone. node test/special.js <Setup.exe>
const { execFileSync } = require('child_process'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>page</title><h1>hi</h1>'); }); await new Promise((r) => server.listen(0, r)); const site = 'http://localhost:' + server.address().port + '/';
  const root = path.join(os.tmpdir(), "Jörg Müller's PC (ü) 日本"), into = path.join(root, 'Programme & mehr', 'Sultan'); fs.mkdirSync(root, { recursive: true });
  let program = path.join(__dirname, '..');
  if (process.argv[2]) await step('it installs into a folder with umlauts, spaces and signs', async () => { execFileSync(path.resolve(process.argv[2]), ['/S', '/D=' + into], { timeout: 240000, windowsVerbatimArguments: true }); program = path.join(into, 'Sultan.exe'); for (let i = 0; i < 60 && !fs.existsSync(program); i++) await sleep(1000); await sleep(3000); return fs.existsSync(program); });
  for (const [name, args, settings] of [['normal', [], {}], ['125%', ['--force-device-scale-factor=1.25'], {}], ['150%', ['--force-device-scale-factor=1.5'], {}], ['200%', ['--force-device-scale-factor=2'], {}], ['screen that is gone', [], { windowBounds: { x: 5000, y: 3000, width: 1200, height: 700, maximized: false } }], ['a bigger screen before', [], { windowBounds: { x: 0, y: 0, width: 3400, height: 1400, maximized: false } }], ['half beside the screen', [], { windowBounds: { x: 900, y: 300, width: 1200, height: 700, maximized: false } }], ['nonsense settings', [], { windowBounds: 'x', language: 7, wallpaper: null, startPage: {}, downloadDir: 5, filterLists: 'x' }]]) {
    await step('works: ' + name, async () => {
      const ud = path.join(root, 'Daten ' + name.replace('%', ' Prozent')); fs.mkdirSync(ud, { recursive: true }); fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ idleMinutes: 0, ...settings }));
      let s = await start(ud, { program, args }); const l = await (await s.find('lock.html')).evaluate(() => [outerHeight <= screen.availHeight + 12, document.documentElement.scrollHeight <= innerHeight || getComputedStyle(document.documentElement).overflowY !== 'hidden']); let m = await s.unlock('special-pc-1234', true);
      await m.evaluate(async (u) => { favorites = await window.sultan.vaultAdd({ title: 'Schön', url: 'https://schön.test/' }); newTab(u); }, site); await sleep(2500);
      const w = await m.evaluate(() => ({ title: current().title, x: screenX, y: screenY, w: outerWidth, h: outerHeight, sw: screen.availWidth, sh: screen.availHeight, sx: screen.availLeft || 0, sy: screen.availTop || 0, r: devicePixelRatio, cut: document.documentElement.scrollWidth > innerWidth }));
      const closed = await s.quit(); s = await start(ud, { program, args }); m = await s.unlock('special-pc-1234'); const fav = await m.evaluate(() => favorites.length); const errors = s.errors; await s.quit();
      const fits = w.x >= w.sx - 12 && w.y >= w.sy - 12 && w.x + w.w <= w.sx + w.sw + 12 && w.y + w.h <= w.sy + w.sh + 12;
      console.log('   ' + JSON.stringify(w)); return (w.title === 'page' && fav === 1 && closed && fits && !w.cut && l.every(Boolean) && !errors.length) || { w, l, fav, closed, fits, errors: errors.slice(0, 2) };
    }, 120000);
  }
  server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
