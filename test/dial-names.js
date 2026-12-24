// node test/dial-names.js /path/to/chrome
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

async function main() {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    const page = await browser.newPage();
    const url = pathToFileURL(path.resolve(__dirname, '../start.html'));
    const d = [{ title: 'News', url: 'https://www.example.org/' }, { url: 'https://local.example/' }];
    url.hash = encodeURIComponent(JSON.stringify({ w: 'none', d }));
    await page.goto(url.href);
    const names = async () => {
      const tiles = await page.$$('#dials a');
      return Promise.all(tiles.map(async root => {
        const node = await page.accessibility.snapshot({ root });
        assert.equal(node.role, 'link');
        return node.name;
      }));
    };
    assert.equal(await page.$eval('#dials a b', el => el.innerText), 'N');
    const expected = ['News example.org', 'local.example'];
    assert.deepEqual(await names(), expected);
    await page.$$eval('#dials a', tiles => tiles.forEach(tile => tile.classList.add('pic')));
    assert.deepEqual(await names(), expected);
    await page.evaluate(dials => window.dispatchEvent(new CustomEvent('sultan-start-list', {
      detail: { dials }
    })), [{ ...d[0], title: 'Новости' }]);
    assert.deepEqual(await names(), ['Новости example.org']);
    console.log('Speed dial accessible names passed');
  } finally { await browser.close(); }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
