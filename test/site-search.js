// node test/site-search.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const search = require('../search-engines');
const template = 'https://docs.test/find?q=%s&view=all';
const entry = { key: 'wiki', template };
const prefs = { siteSearch: [entry] };
for (const bad of [null, {}, [null], [{ ...entry, key: 'a b' }], [entry, { ...entry, key: 'ＷIKI' }],
  [{ ...entry, key: '@a' }], [{ ...entry, template: 'http://x.test?q=%s' }], Array(21).fill(entry)]) {
  assert.equal(search.shortcuts(bad), null);
}
assert.deepEqual(search.shortcuts([]), []);
assert.equal(search.shortcut(prefs, '@wiki  '), null);
assert.equal(search.shortcut(prefs, '@unknown text'), null);
assert.equal(search.shortcut(prefs, '@@name').query, '@name');
assert.equal(search.shortcut(prefs, 'mail@example.test'), undefined);
assert.equal(search.shortcut({ siteSearch: [{ ...entry, key: '本' }] }, '@本 文').query, '文');
// Two indistinguishable keys must never send terms to different hosts.
const other = { template: 'https://other.test/?query=%s' };
for (const key of ['wiki\uFE0F', 'wi\u034Fki', 'w\u{E0100}iki', '\u3164']) {
  assert.equal(search.validKey(search.keyOf(key)), false, JSON.stringify(key));
  assert.equal(search.shortcuts([entry, { ...other, key }]), null);
  assert.equal(search.shortcut(prefs, '@' + key + ' question'), null);
}
assert.equal(search.shortcuts([{ ...entry, key: 'Café' }, { ...other, key: 'CAFE\u0301' }]), null);
const multilingual = { siteSearch: [{ ...entry, key: 'Café' }, { ...other, key: 'किताब' }] };
assert.equal(search.shortcut(multilingual, '@cafe\u0301 query').provider.name, 'docs.test');
assert.equal(search.shortcut(multilingual, '@किताब query').provider.name, 'other.test');
const legacy = { siteSearch: [entry, { ...other, key: 'wiki\uFE0F' }] };
assert.equal(search.shortcut(legacy, '@wiki ordinary').provider.name, 'docs.test');
assert.equal(search.shortcut(legacy, '@wiki\uFE0F hidden'), null);

async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(1), async page => {
    const requests = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await page.evaluate(() => {
      window.loads = [];
      current().view.loadURL = dest => loads.push(dest);
    });
    const button = '#site-search > .row:first-child button';
    const save = '#site-search > .row:last-child button';
    await page.click('#btn-settings');
    await page.click('[data-category=tabs]');
    await page.click(button);
    await page.type('.site-key', 'WiKi');
    await page.type('.site-url', template);
    await page.click(button);
    await page.type('#site-search .site-key:focus', 'wiki');
    await page.type('#site-search > div:nth-child(2) > div:last-child .site-url', template);
    assert(await page.$eval(save, b => b.disabled));
    const second = '#site-search > div:nth-child(2) > div:last-child .site-key';
    await page.$eval(second, el => { el.focus(); el.select(); });
    await page.keyboard.sendCharacter('wiki\uFE0F');
    assert.equal(await page.$eval(second, el => el.getAttribute('aria-invalid')), 'true');
    assert(await page.$eval(save, b => b.disabled));
    await page.click('#site-search > div:nth-child(2) > div:last-child button');
    await page.click(save);
    assert.deepEqual(await page.evaluate(() => settings.siteSearch), [entry]);
    await page.keyboard.press('Escape');
    for (const value of ['@wiki ', '@unknown data', '@WIKI  café &?/#']) {
      await page.focus('#url');
      await page.$eval('#url', input => input.select());
      await page.keyboard.type(value);
      assert.deepEqual(await page.evaluate(() => loads), []);
      await page.keyboard.press('Enter');
    }
    const expected = 'https://docs.test/find?q=caf%C3%A9%20%26%3F%2F%23&view=all';
    assert.deepEqual(await page.evaluate(() => loads), [expected]);
    await page.evaluate(async () => {
      const view = current().view;
      view.src = START_PAGE;
      for (const value of ['@unknown data', '@wiki', '@wiki café &?/#']) {
        await handleGuestMessage(view, { channel: 'start-action', args: ['search', value] });
      }
    });
    assert.deepEqual(await page.evaluate(() => loads), [expected, expected]);
    await page.click('#btn-settings');
    await page.click('[data-category=tabs]');
    await page.$eval('.site-key', input => input.select());
    await page.keyboard.type('info');
    await page.click(save);
    assert.deepEqual(await page.evaluate(() => [toUrl('@wiki test'), toUrl('@info tea')]),
      [null, 'https://docs.test/find?q=tea&view=all']);
    await page.click('#site-search > div:nth-child(2) button');
    await page.click(save);
    assert.deepEqual(await page.evaluate(() => settings.siteSearch), []);
    // Older versions accepted invisible marks. Keep every row available for repair.
    await page.keyboard.press('Escape');
    await page.evaluate(prefs => testEvents.onSettings({ ...settings, ...prefs }), legacy);
    await page.click('#btn-settings');
    await page.click('[data-category=tabs]');
    assert.deepEqual(await page.$$eval('.site-key', fields => fields.map(f => f.value)), ['wiki', 'wiki\uFE0F']);
    assert(await page.$eval(save, b => b.disabled));
    await page.$eval(second, el => { el.focus(); el.select(); });
    await page.keyboard.type('info');
    await page.click(save);
    assert.deepEqual(await page.evaluate(() => settings.siteSearch), [entry, { ...other, key: 'info' }]);
    assert.deepEqual(requests, []);
  });
  console.log('PASS  shortcut save, rename, delete, duplicate and invalid rejection, empty queries, escaping and no typing requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
