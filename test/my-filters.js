// Your own ad-block lists and rules, and the lists for your languages. Run: node test/my-filters.js
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app'), F = require('../filter-lists');
(async () => {
  await step('languages bring their lists, and only theirs', async () => {
    assert.deepEqual(F.regional(['en-US']), []);
    assert.deepEqual(F.regional(['de-AT', 'de']), ['https://easylist.to/easylistgermany/easylistgermany.txt']);
    assert.equal(F.regional(['pt-BR']).length, 1); assert.equal(F.regional(['zh-CN', 'zh-TW']).length, 1);
    assert.deepEqual(F.addresses('http://a.test/l.txt\nhttps://a.test/l.txt\nhttps://a.test/l.txt\nfile:///c:/x\nnonsense'), ['https://a.test/l.txt']);
    assert.deepEqual(F.rules('a.test##+js(trusted-click-element, x)\na.test##+js(rpnt, script, a, b)\n\n ||b.test^ '), ['||b.test^']);
    assert.equal(F.clean('x##+js(trusted-set-cookie, a, b)', F.CORE[2]), 'x##+js(trusted-set-cookie, a, b)');
    assert.equal(F.clean('/^https:\\/\\/[a-z]+\\.com$/$script,3p,ipaddress=/^64\\.1$/\n||c.test^$script,3p'), '||c.test^$script,3p');
    assert.equal(F.regional(['fa']).length, 2);
    return !F.looksLikeList('<!DOCTYPE html><p>404') && F.looksLikeList('[Adblock Plus 2.0]\n||a^');
  });
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-filters-')), key = path.join(ud, 'k.pem'), cert = path.join(ud, 'c.pem'), res = path.join(ud, 'resources.json');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  fs.writeFileSync(res, JSON.stringify({ scriptlets: [], redirects: [] }));
  let hits = [];
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => {
    if (q.url === '/base.txt') return r.end('! base\n/base-ad.js\n');
    if (q.url === '/mine.txt') return r.end('! mine\n/list-ad.js\n');
    if (q.url.endsWith('.js')) { hits.push(q.url.slice(1)); return r.end(''); }
    r.setHeader('Content-Type', 'text/html'); if (q.url === '/page.html') return r.end('<!doctype html><title>not a list</title>');
    r.end('<title>News</title><script src="/base-ad.js"></script><script src="/list-ad.js"></script><script src="/rule-ad.js"></script><script src="/good.js"></script><p class="promo">promo</p>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'https://localhost:' + server.address().port;
  const opts = { args: ['--ignore-certificate-errors'], env: { SULTAN_FILTER_LISTS: site + '/base.txt', SULTAN_RESOURCES: res, SULTAN_DIALOG_PATH: path.join(ud, 'x.sultanbackup') } }, PW = 'filters-test-12';
  let s = await start(ud, opts), m = await s.unlock(PW, true);
  const visit = async () => { hits = []; await m.evaluate((u) => { newTab(u); }, site + '/?' + Date.now()); await sleep(2000); return [hits.sort().join(), await m.evaluate(() => current().view.executeJavaScript('getComputedStyle(document.querySelector(".promo")).display'))].join(' '); };
  await step('before: only Sultan\u2019s own list blocks', async () => { const v = await visit(); return v === 'good.js,list-ad.js,rule-ad.js block' || v; });
  await step('a list and rules typed in Settings are saved, a wrong address is named', async () => {
    await m.evaluate(async () => { await saveSetting({ settingsCategory: 'privacy' }); document.getElementById('btn-settings').click(); }); await m.waitForSelector('#filter-lists', { timeout: 15000 });
    await m.evaluate((l) => { document.querySelector('#filter-lists').value = l; document.querySelector('#filter-rules').value = '/rule-ad.js\nlocalhost##.promo'; document.querySelector('#my-filters .btn').click(); }, site + '/mine.txt\n' + site + '/page.html\nhttp://plain.test/x.txt');
    await sleep(4000); const t = await m.evaluate(() => document.querySelector('#my-filters [role=status]').textContent);
    if (process.env.SHOT) { await m.evaluate(() => document.querySelector('#my-filters').scrollIntoView({ block: 'center' })); await sleep(500); await m.screenshot({ path: process.env.SHOT }); }
    return (t.includes('/page.html') && t.includes('http://plain.test/x.txt') && !t.includes('mine.txt')) || t;
  });
  await step('... and block at once', async () => { const v = await visit(); return v === 'good.js none' || v; });
  await step('rules are not written down in the open', async () => {
    const open = fs.readdirSync(ud).filter((f) => { try { return fs.readFileSync(path.join(ud, f)).includes('rule-ad'); } catch { return false; } }); return !open.length || open; });
  await step('after locking and unlocking they still work', async () => {
    m.evaluate(() => window.sultan.lock()).catch(() => {}); m = await s.unlock(PW); const v = await visit(); return v === 'good.js none' || v; });
  await s.quit(); s = await start(ud, opts); m = await s.unlock(PW);
  await step('after a restart too', async () => { const v = await visit(); return v === 'good.js none' || v; });
  await step('a backup brings them back after they are gone', async () => {
    const saved = await m.evaluate((pw) => window.sultan.backupExport(pw), PW); await m.evaluate(() => window.sultan.saveFilters({ lists: '', rules: '' }));
    const back = await m.evaluate((pw) => window.sultan.backupImport(pw), PW); await sleep(3000); const v = await visit();
    return (saved.ok && back.added.rules === 3 && v === 'good.js none') || JSON.stringify([saved, back.added, v]); });
  await step('taking them out ends it', async () => { await m.evaluate(() => window.sultan.saveFilters({ lists: '', rules: '' })); await sleep(3000); const v = await visit(); return v === 'good.js,list-ad.js,rule-ad.js block' || v; });
  await step('the lists were prepared in the helper process, not in the browser itself', async () => !s.log.includes('List helper') || s.log);
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
