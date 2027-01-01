// The address bar and saved logins always belong to the page that is really open. Run: node test/page-identity.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const answer = (_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<title>page</title><form><input name="email" type="email"><input name="pass" type="password"></form>');
};
const server = http.createServer(answer), second = http.createServer(answer);
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await new Promise((r) => second.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port, other = 'http://localhost:' + second.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-identity-'))), m = await s.unlock('identity-test-1', true);
  const open = async (url) => { await m.evaluate((u) => { newTab(u); }, url); await sleep(1500); };
  const field = () => m.evaluate(() => current().view.executeJavaScript("document.querySelector('[type=password]').value"));

  // you move onto the form: only then does a login go in (test/login-fill.js)
  const point = async () => { const [x, y] = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; }); await m.mouse.move(x + 300, y + 200); await m.mouse.move(x + 60, y + 18, { steps: 5 }); await sleep(400); };

  await step('a website\'s own error.html and start.html keep their real address', async () => {
    for (const p of ['/error.html?u=https%3A%2F%2Fbank.example%2F&c=-105', '/start.html']) {
      await open(site + p);
      const x = await m.evaluate(() => ({ exact: urlEl.dataset.exact, host: hostOfTab(current()), tab: tabUrl(current()) }));
      if (x.exact !== site + p || x.host !== 'localhost' || x.tab !== site + p) return JSON.stringify(x);
    }
    return true;
  });
  await step('a name before the @ is not shown as the site', async () => {
    await open(site.replace('localhost', 'bank.example@localhost') + '/x');
    const x = await m.evaluate(() => urlEl.value); return x === site + '/x' || x;
  });
  await step('the end of a very long site name is in sight', async () => {
    const x = await m.evaluate(async () => {
      const t = current(), host = 'https://accounts.bank.example.' + 'sign-in-and-confirm.'.repeat(12) + 'other.example';
      urlEl.blur(); document.body.style.width = '900px'; showUrl(host + '/a/long/path?with=more'); await new Promise((r) => setTimeout(r, 300));
      const end = Math.ceil(urlRuler.measureText(host).width), style = getComputedStyle(urlEl), room = urlEl.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const seen = [end > room, urlEl.scrollLeft > 0, end - urlEl.scrollLeft <= room]; document.body.style.width = ''; showUrl(safeUrl(t.view)); await new Promise((r) => setTimeout(r, 200));
      return [...seen, urlEl.scrollLeft === 0]; });
    return x.every(Boolean) || x;
  });
  await step('Sultan\'s own error page still shows the address you wanted', async () => {
    await open('http://localhost:1/gone');
    const x = await m.evaluate(() => { renderSiteInfo(); return { exact: urlEl.dataset.exact, state: document.querySelector('#site-info .site-state').textContent, own: safeUrl(current().view).startsWith('file:') }; });
    return x.own && x.exact === 'http://localhost:1/gone' && /reach/.test(x.state) || JSON.stringify(x);
  });
  await m.evaluate((o) => window.sultan.loginsSave({ origin: o, username: 'jo@a.test', password: 'secret-1' }), site);
  await step('a saved login is filled in on its own site', async () => { await open(site + '/in'); await point(); return (await field()) === 'secret-1' || 'not filled'; });
  await step('a login that arrives after the tab moved on is dropped', async () => {
    const sent = await m.evaluate(async (a, b) => {
      let url = a; const sent = [];
      const view = { getURL: () => url, send: (...x) => sent.push(x) };
      const asked = handleGuestMessage(view, { channel: 'logins-request', args: [a] });
      url = b; await asked;
      return sent.length;
    }, site, other);
    return sent === 0 || 'sent to the next page';
  });
  await step('a page refuses a login meant for another site', async () => {
    await open(other + '/in');
    await m.evaluate((o) => current().view.send('logins-fill', [{ username: 'jo@a.test', password: 'secret-1' }], o), site); await point();
    if ((await field()) !== '') return 'filled in';
    await m.evaluate((o) => current().view.send('logins-fill', [{ username: 'jo@a.test', password: 'secret-1' }], o), other); await point();
    return (await field()) === 'secret-1' || 'its own login was not filled either';
  });
  await s.kill(); server.close(); second.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
