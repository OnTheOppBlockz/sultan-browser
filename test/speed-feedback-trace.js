// node test/speed-feedback.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const mark = (s) => console.log('TRACE', lang, s);
  mark('before newPage');
  const page = await browser.newPage();
  mark('page created');
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
  mark('before goto');
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  mark('before waitForSelector');
  await page.waitForSelector('#tabs .tab-select');
  mark('before guest');
  const guest = await browser.newPage();
  mark('before setContent');
  await guest.setContent('<video></video>');
  mark('before exposeFunction');
  await page.exposeFunction('runFixture', async code => ({
    found:true, result:String(await guest.evaluate(code))
  }));
  await page.evaluate(() => { window.sultan.videoRun = (_, score, code) => runFixture(code); });
  mark('before click');
  await page.click('#btn-faster');
  mark('before waitForFunction');
  await page.waitForFunction(() => toastEl.textContent.includes('×'));
  assert.equal(await guest.$eval('video', v => v.playbackRate), 1.25);
  assert(await page.evaluate(() => ['Slower (Alt+[)','Faster (Alt+])'].every(label => toastEl.textContent.includes(T(label)))));
  mark('before limits');
  for (const [initial,delta] of [[4,0.25],[0.25,-0.25]]) {
    await guest.$eval('video', (v,n) => { v.playbackRate = n; }, initial);
    await page.evaluate(d => changeSpeed(d),delta);
    assert.equal(await guest.$eval('video',v => v.playbackRate),initial);
  }
  mark('before stale response');
  assert(await page.evaluate(async () => {
    let finish;
    window.sultan.videoRun = () => new Promise(resolve => { finish = resolve; });
    const first = changeSpeed(0.25);
    window.sultan.videoRun = async () => ({ found:true, result:'2' });
    await changeSpeed(-0.25);
    const latest = toastEl.textContent;
    finish({ found:true, result:'3' });
    await first;
    return latest === toastEl.textContent;
  }));
  mark('before cleanup');
  assert.deepEqual(errors,[]);
  await guest.close();
  mark('guest closed');
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  console.log('TRACE before launch');
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  console.log('TRACE browser launched', await browser.version());
  try { for (const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally { console.log('TRACE before browser close'); await browser.close(); console.log('TRACE browser closed'); }
})().catch(err => { console.error(err); process.exitCode = 1; });
