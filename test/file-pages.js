// A web page saved on this PC: its own pictures and scripts work, other files on the disk stay closed. node test/file-pages.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const { start, sleep, step, done } = require('./app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-file-')), at = (...p) => path.join(dir, ...p), href = (...p) => pathToFileURL(at(...p)).href;
  fs.mkdirSync(at('saved', 'page_files'), { recursive: true }); fs.mkdirSync(at('private'));
  fs.copyFileSync(path.join(__dirname, '..', 'assets', fs.readdirSync(path.join(__dirname, '..', 'assets')).find((n) => n.endsWith('.png'))), at('saved', 'page_files', 'a.png'));
  fs.copyFileSync(at('saved', 'page_files', 'a.png'), at('private', 'b.png'));
  fs.writeFileSync(at('saved', 'page_files', 'a.js'), 'window.own = true');
  fs.writeFileSync(at('saved', 'page_files', 'a.css'), 'body { color: rgb(1, 2, 3) }');
  fs.writeFileSync(at('private', 'diary.txt'), 'SECRET'); fs.writeFileSync(at('private', 'x.js'), 'window.stolen = true');
  fs.writeFileSync(at('saved', 'near.txt'), 'SECRET');
  fs.writeFileSync(at('saved', 'page.html'), `<title>Saved</title><link rel="stylesheet" href="page_files/a.css"><body><img id="own" src="page_files/a.png"><img id="far" src="${href('private', 'b.png')}">
<img id="sly" src="${href('saved')}/..%2Fprivate%2Fb.png"><iframe id="frame" src="${href('private', 'diary.txt')}"></iframe><script src="page_files/a.js"></script><script src="${href('private', 'x.js')}"></script><script>
window.got = {}; const read = (name, u) => { fetch(u).then((r) => r.text()).then((t) => got[name] = t, () => got[name] = 'closed'); const x = new XMLHttpRequest(); x.onload = () => got[name + ' xhr'] = x.responseText; x.onerror = () => got[name + ' xhr'] = 'closed'; x.open('GET', u); x.send(); };
read('far', ${JSON.stringify(href('private', 'diary.txt'))}); read('near', 'near.txt');
try { const w = window.open(${JSON.stringify(href('private', 'diary.txt'))}); setTimeout(() => { try { got.window = w ? w.document.body.innerText : 'closed'; } catch { got.window = 'closed'; } }, 900); } catch { got.window = 'closed'; }
setTimeout(() => { let f = 'closed'; try { f = document.getElementById('frame').contentDocument.body.innerText || 'closed'; } catch { /* closed */ } got.frame = f; }, 900);
</script>`);
  const s = await start(at('data')), m = await s.unlock('saved-page-12345', true);
  await sleep(1300); await m.evaluate((u) => { newTab(u); }, href('saved', 'page.html')); await sleep(2500);
  const page = (code) => m.evaluate((c) => current().view.executeJavaScript(c), code);
  await step('its own picture, script and style work', async () => { const r = await page('[document.getElementById("own").naturalWidth > 0, window.own, getComputedStyle(document.body).color].join()'); return r === 'true,true,rgb(1, 2, 3)' || r; });
  await step('pictures and scripts from other folders stay out', async () => { const r = await page('[document.getElementById("far").naturalWidth, document.getElementById("sly").naturalWidth, typeof window.stolen].join()'); return r === '0,0,undefined' || r; });
  await step('it can read no file at all', async () => { const r = await page('JSON.stringify(got)'); return Object.keys(JSON.parse(r)).length === 6 && Object.values(JSON.parse(r)).every((v) => v === 'closed') || r; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); fs.rmSync(dir, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL ', e); process.exit(1); });
