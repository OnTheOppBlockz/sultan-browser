// node test/media-sources.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.evaluate(() => {
    newTab();
    newTab();
    const others = tabs.filter(t => t.id !== activeId);
    others.forEach((t,i) => {
      t.title = 'Track ' + i;
      const v = t.view;
      v.audible = true;
      v.isCurrentlyAudible = () => v.audible;
      v.isAudioMuted = () => !!v.muted;
      v.executeJavaScript = async () => {
        if (v.reject) throw Error();
        v.audible = !v.audible;
        return v.audible ? 'playing' : 'paused';
      };
    });
    scanMini();
  });
  const state = () => page.evaluate(() => [miniSrc?.title, miniPlay.title, miniNext.hidden]);
  assert.deepEqual(await state(), ['Track 0','Pause',false]);
  await page.click('#mp-next');
  await page.click('#mp-play');
  assert.deepEqual(await state(), ['Track 1','Play',false]);
  await page.evaluate(() => { miniSrc.view.reject = true; });
  await page.click('#mp-play');
  assert.deepEqual(await state(), ['Track 1','Play',false]);
  await page.evaluate(() => { miniSrc.view.reject = false; });
  await page.click('#mp-play');
  assert.deepEqual(await state(), ['Track 1','Pause',false]);
  await page.evaluate(() => { miniSrc.view.muted = true; scanMini(); });
  assert.deepEqual(await state(), ['Track 0','Pause',true]);
  await page.evaluate(() => { miniSrc.view.audible = false; scanMini(); });
  assert(await page.$eval('#miniplayer', e => e.hidden));
  assert.deepEqual(errors,[]);

  const guest = await browser.newPage();
  await guest.setContent('<audio></audio>');
  await guest.evaluate(() => {
    const m = document.querySelector('audio');
    let paused = false;
    Object.defineProperty(m,'paused',{ get:() => paused });
    m.pause = () => { paused = true; };
    m.play = async () => { throw Error('Playback declined'); };
  });
  const code = await page.evaluate(() => MEDIA_TOGGLE);
  assert.equal(await guest.evaluate(code),'paused');
  assert.equal(await guest.evaluate(code),'none');
  console.log('PASS source selection, pause, failure, resume, mute and rejected guest playback');
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
