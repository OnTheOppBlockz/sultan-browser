// node test/local-math.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { solve } = require('../local-math');
const expected = {
  '1+2*3': '7', '(-2 + 5) × 4': '12', '10 ÷ -2': '-5', '2*-3': '-6',
  '.2 + 0.1': '0.3', '0.3 - 0.1 - 0.2': '0', '1/3': '0.333333333333',
  '10 km to mi': '6.21371192237 mi', '1 in to cm': '2.54 cm', '1h in min': '60 min',
  '60 mph to km/h': '96.56064 km/h', '32°F in °C': '0 °C', '-40 C to F': '-40 °F',
  '1 lb to g': '453.59237 g', '1 L to ml': '1000 mL', '= 1/2/4': '0.125',
  '=9007199254740991-1': '9007199254740990', '=(9007199254740991-1)/2': '4503599627370495',
};
for (const [input, result] of Object.entries(expected)) assert.equal(solve(input), result, input);
for (const value of ['1/0', '3/(1-1)', '2 kg to km', '1 °km to m', '-1 K to C', '=2(3)',
  '=process.exit()', '=1+2;alert(1)', '=2e20', '=1 +', '=3//2', '=9'.padEnd(180, '0'),
  '=9007199254740991+2-9007199254740991', '=9007199254740991*2/2',
  '=-9007199254740991-2+9007199254740991', '=1/0.00000000000000001*0',
  '1+'.repeat(36) + '1', '1+'.repeat(100) + '1', '=' + '('.repeat(15) + '1' + ')'.repeat(15)]) {
  assert.equal(solve(value), null, value);
}
for (const value of ['https://a.test/1+2', 'localhost:3000/1+2', '127.0.0.1/2', 'example.com/1+2',
  '@wiki 2+2', '2026-12-22', '10/11/2025', '123', '1,234', '3 m', 'a + b', '']) {
  assert.equal(solve(value), undefined, value);
}
assert(require('../package.json').build.files.includes('local-math.js'));

async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(1), async page => {
    const requests = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await page.evaluate(() => {
      window.loads = [];
      current().view.loadURL = dest => loads.push(dest);
      urlEl.focus();
    });
    for (const [text, result] of [['1 + 2 * 3', '7'], ['1 km to m', '1000 m'], ['1/0', '1/0'],
      ['=9007199254740991+2-9007199254740991', '=9007199254740991+2-9007199254740991']]) {
      await page.keyboard.type(text);
      assert.equal(await page.evaluate(() => suggestions[0].kind), 'math');
      if (text === '1 km to m') await page.click('#sg-option-0');
      else await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(() => [urlEl.value, loads, document.activeElement === urlEl]), [result, [], true]);
      await page.$eval('#url', field => field.select());
    }
    await page.keyboard.type('example.test/1+2');
    assert.equal(await page.evaluate(() => suggestions[0].kind), 'go');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => loads), ['https://example.test/1+2']);
    assert.deepEqual(requests, []);
  });
  console.log('PASS  offline arithmetic and conversions, rounding, input bounds, ambiguity, no guest requests and URL precedence');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
