// node test/watch-later-layout.js /path/to/chrome
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

async function main() {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    const page = await browser.newPage();
    const host = ['a'.repeat(60), 'b'.repeat(60), 'c'.repeat(60), 'example'].join('.');
    const l = [
      { title: 'A saved video with a long title', url: 'https://' + host + '/watch' },
      { title: 'Short', url: 'https://short.example/' }
    ];
    const url = pathToFileURL(path.resolve(__dirname, '../start.html'));
    url.hash = encodeURIComponent(JSON.stringify({ w: 'none', l }));
    await page.goto(url.href);
    for (const width of [320, 480, 1280]) {
      await page.setViewport({ width, height: 640 });
      await page.focus('#later a');
      const result = await page.evaluate(() => {
        const main = document.querySelector('main');
        const [long, short] = document.querySelectorAll('#later a');
        const domain = long.querySelector('small');
        return {
          overflow: main.scrollWidth - main.clientWidth,
          titleWidth: long.querySelector('span').getBoundingClientRect().width,
          domainFits: domain.scrollWidth <= domain.clientWidth && domain.scrollHeight <= domain.clientHeight,
          host: domain.textContent,
          focused: document.activeElement === long && long.href,
          shortHeight: short.getBoundingClientRect().height
        };
      });
      assert.equal(result.overflow, 0, 'horizontal overflow at ' + width);
      assert.ok(result.titleWidth > 60, 'title collapsed at ' + width);
      assert.ok(result.domainFits, 'hostname clipped at ' + width);
      assert.equal(result.host, host);
      assert.equal(result.focused, l[0].url);
      assert.ok(result.shortHeight < 45, 'ordinary row grew at ' + width);
    }
    console.log('Watch later layout passed at 320, 480 and 1280 CSS pixels');
  } finally { await browser.close(); }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
