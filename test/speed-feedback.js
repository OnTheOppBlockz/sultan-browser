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
  const guest = await browser.newPage();
  await guest.setContent('<video></video>');
  await page.exposeFunction('runFixture', async code => ({
    found:true, result:String(await guest.evaluate(code))
  }));
  await page.evaluate(() => { window.sultan.videoRun = (_, score, code) => runFixture(code); });
  // Creating the guest page activates it on some Chrome builds. The synthetic user
  // clicks the browser shell, so explicitly foreground it before Puppeteer's click.
  console.log('SPEED foreground before', lang, await page.evaluate(() => ({visibility:document.visibilityState,focus:document.hasFocus()})));
  await page.bringToFront();
  console.log('SPEED foreground after', lang, await page.evaluate(() => ({visibility:document.visibilityState,focus:document.hasFocus()})));
  await page.click('#btn-faster');
  console.log('SPEED shell click complete', lang);
  await page.waitForFunction(() => toastEl.textContent.includes('×'));
  assert.equal(await guest.$eval('video', v => v.playbackRate), 1.25);
  assert(await page.evaluate(() => ['Slower (Alt+[)','Faster (Alt+])'].every(label => toastEl.textContent.includes(T(label)))));
  for (const [initial,delta] of [[4,0.25],[0.25,-0.25]]) {
    await guest.$eval('video', (v,n) => { v.playbackRate = n; }, initial);
    await page.evaluate(d => changeSpeed(d),delta);
    assert.equal(await guest.$eval('video',v => v.playbackRate),initial);
  }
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
  await guest.close();
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { for (const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
