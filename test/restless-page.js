// A sign-in form that appears later on a page that never stands still still gets your saved login. Run: node test/restless-page.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<title>Moving</title><style>body{margin:0}input{display:block;width:300px;height:40px}</style><div id="form"></div><div id="ticker"></div><script>
      setInterval(() => { const d = document.createElement('i'); d.textContent = Date.now(); ticker.replaceChildren(d); }, 100);
      setTimeout(() => { form.innerHTML = '<form><input name="user" autocomplete="username"><input name="pw" type="password"></form>'; }, 1500);</script>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-restless-'))), m = await s.unlock('restless-12345', true);
  await m.evaluate((o) => window.sultan.loginsSave({ url: o, username: 'jo', password: 'moving-secret-1' }), site);
  await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(4500);
  const at = await m.evaluate(() => { const b = current().view.getBoundingClientRect(); return [b.x, b.y]; });
  await m.mouse.move(at[0] + 200, at[1] + 90); await m.mouse.move(at[0] + 100, at[1] + 60); await sleep(900);
  await step('the login is filled in', async () => { const v = await m.evaluate(() => current().view.executeJavaScript('[...document.querySelectorAll("form input")].map((e) => e.value).join("|")')); return v === 'jo|moving-secret-1' || v; });
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
