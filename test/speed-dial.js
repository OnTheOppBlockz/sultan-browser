// node test/speed-dial.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { change } = require('../bookmarks');
const { session, sample } = require('./performance');
const root = path.resolve(__dirname, '..');
async function run(browser) {
  const links = Array.from({ length: 14 }, (_, i) => ({ title: 'Page ' + i,
    url: 'https://site' + i + '.test/', folderId: i % 2 ? 'f' : '' }));
  const items = [links[0], { type: 'folder', id: 'f', title: 'Folder' }, ...links.slice(1)];
  const order = links.slice(0, 12).map(l => l.url).reverse();
  const apply = order => change(items, { op: 'dial-order', order });
  assert.deepEqual(apply(order), [links[11], items[1], ...links.slice(0, 11).reverse(), ...links.slice(12)]);
  for (const bad of [null, [], [...order, ''], order.slice(1), [order[1], ...order.slice(1)], ['f', ...order.slice(1)]]) {
    assert.equal(apply(bad), null);
  }

  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  try {
    await page.setViewport({ width: 860, height: 600 });
    const data = { d: [...links.slice(0, 3), { url: 'file:///etc/' }], w: 'none' };
    await page.goto(pathToFileURL(path.join(root, 'start.html')).href + '#' + encodeURIComponent(JSON.stringify(data)));
    await page.evaluate(() => {
      window.events = [];
      window.addEventListener('message', e => events.push(e.data));
      window.setList = detail => dispatchEvent(new CustomEvent('sultan-start-list', { detail }));
    });
    const expected = async (action, value) => {
      await page.waitForFunction(() => events.length > 0);
      assert.deepEqual(await page.evaluate(() => {
        const { sultanStart, value } = events.shift();
        return [sultanStart, value ?? null];
      }), [action, value ?? null]);
    };
    assert.equal(await page.$$eval('a.tile', a => a.length), 3);
    await page.click('.add');
    await expected('add-site');
    await page.click('a.tile', { button: 'right' });
    await page.click('[data-action=edit]');
    await expected('edit', links[0].url);
    await page.click('a.tile', { button: 'right' });
    await page.click('[data-action=remove]');
    await expected('remove', links[0].url);
    const [a, b, c] = links.map(l => l.url);
    const [from, to] = await page.$$eval('a.tile', els => els.map(el => {
      const r = el.getBoundingClientRect();
      return [r.x + 45, r.y + 45];
    }));
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 12 });
    await page.mouse.up();
    await expected('order', [b, a, c]);
    await page.focus('a.tile');
    await page.keyboard.down('Control');
    await page.keyboard.down('Shift');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.up('Shift');
    await page.keyboard.up('Control');
    await expected('order', [a, b, c]);
    await page.evaluate(() => setList({ closed: [{ id: 33, title: '<b>private</b>', host: 'hidden.test' }] }));
    assert.equal(await page.$eval('#recent span', n => n.textContent), '<b>private</b>');
    assert(!decodeURIComponent(page.url()).includes('hidden.test'));
    await page.click('#recent button');
    await expected('reopen', 33);
    await page.evaluate(dials => setList({ closed: [], dials }), links);
    assert(await page.$eval('#recent', n => n.hidden && !n.querySelector('button')));
    assert.equal(await page.$$eval('.tile', els => els.length), 12);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }

  await sample(browser, root, session(2), async page => {
    const result = await page.evaluate(async items => {
      const view = current().view;
      const messages = [];
      const act = (...args) => handleGuestMessage(view, { channel: 'start-action', args });
      view.send = (name, data) => messages.push(data);
      view.src = 'https://site.test/start.html';
      favorites = items;
      refreshStartPage();
      await act('edit', items[2].url);
      const ignored = [messages.length, panelName];
      view.src = START_PAGE;
      closeTab(tabs[1].id);
      const [entry] = messages.at(-1).closed;
      await act('edit', items[2].url);
      const title = document.querySelector('.bm-editor input').value;
      await act('remove', items[2].url);
      const confirm = document.querySelector('.bm-editor strong').textContent;
      await act('reopen', -1);
      const kept = closedTabs.length;
      await act('reopen', entry.id);
      return [ignored, title, confirm, kept, messages.at(-1).closed, closedTabs.length, safeUrl(current().view)];
    }, items);
    assert.deepEqual(result, [[0, ''], 'Page 1', 'Page 1', 1, [], 0, 'https://example.test/1']);
  });
  console.log('PASS  speed dial, nested links, pointer and keyboard moves, menu, closed tabs and local page checks');
}
module.exports = run;
if (require.main === module) require('puppeteer-core').launch({ executablePath: process.argv[2] })
  .then(async browser => { try { await run(browser); } finally { await browser.close(); } });
