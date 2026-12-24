// node test/speed-feedback.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  // Use an independent Chrome/CDP connection for the guest fixture. Exposed
  // functions can otherwise re-enter a busy shell browser's CDP connection.
  console.log('speed-feedback stage: separate guest browser', lang);
  const guestBrowser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true, protocolTimeout:60000 });
  try {
    const guest = await guestBrowser.newPage();
    await guest.setContent('<video></video>');
    await page.exposeFunction('runFixture', async code => ({
      found:true, result:String(await guest.evaluate(code))
    }));
    await page.evaluate(() => { window.sultan.videoRun = (_, score, code) => runFixture(code); });
    console.log('speed-feedback stage: real video keyboard/button command', lang);
    await page.click('#btn-faster');
    await page.waitForFunction(() => toastEl.textContent.includes('×'));
    assert.equal(await guest.$eval('video', v => v.playbackRate), 1.25);
    assert(await page.evaluate(() => ['Slower (Alt+[)','Faster (Alt+])'].every(label => toastEl.textContent.includes(T(label)))));
    console.log('speed-feedback stage: bounds', lang);
    for (const [initial,delta] of [[4,0.25],[0.25,-0.25]]) {
      await guest.$eval('video', (v,n) => { v.playbackRate = n; }, initial);
      await page.evaluate(d => changeSpeed(d),delta);
      assert.equal(await guest.$eval('video',v => v.playbackRate),initial);
    }
    console.log('speed-feedback stage: stale result suppression', lang);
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
    assert.deepEqual(errors,[]);
  } finally { await guestBrowser.close(); }
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true, protocolTimeout:60000 });
  try { for (const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
