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
      v.audible = true; t.heard = true; // the engine announced sound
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
  // A slow guest must not apply its pause to a different source or page.
  await page.evaluate(() => {
    const view = miniSrc.view;
    view.getURL = () => 'https://fixture.test/original';
    view.executeJavaScript = () => new Promise(resolve => {
      window.finishPause = () => {
        view.getURL = () => 'https://fixture.test/replacement';
        resolve('paused');
      };
    });
    scanMini();
  });
  await page.click('#mp-play');
  assert(await page.$eval('#mp-play', button => button.disabled));
  await page.click('#mp-next');
  assert.deepEqual(await state(), ['Track 1','Pause',false]);
  await page.evaluate(() => window.finishPause());
  await page.waitForSelector('#mp-play:enabled');
  assert.equal(await page.evaluate(() => miniPaused.has(miniSources.find(s => s.title === 'Track 0').view)), false);
  assert.deepEqual(await state(), ['Track 1','Pause',false]);
  await page.click('#mp-next');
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
  await page.evaluate(() => { tabs.find(t => t.view === miniSrc.view).tabMuted = true; scanMini(); });
  assert.deepEqual(await state(), ['Track 0','Pause',true]);
  await page.evaluate(() => { miniSrc.view.audible = false; scanMini(); });
  assert(await page.$eval('#miniplayer', e => e.hidden));
  const policy = await page.evaluate(async () => {
    const t = tabs.find(t => t.id !== activeId && !t.tabMuted);
    t.view.getURL = () => 'https://fixture.test/';
    t.view.isAudioMuted = () => true;
    t.view.dispatchEvent(new Event('media-started-playing'));
    scanMini();
    const available = miniSrc?.id === t.id && !tabSilent(t);
    mutedSites.add('fixture.test');
    scanMini();
    const hidden = miniEl.hidden;
    mutedSites.clear();
    t.view.getWebContentsId = () => 55;
    settings.cpuLimit = 25;
    settings.ramLimitMB = 1024;
    window.sultan.controlStats = async () => ({ memMB:2048, cpu:80, cores:1, tabs:[{id:55,cpu:80}] });
    t.view.audible = true;
    await ramCheck();
    await cpuCheck();
    await cpuCheck();
    const protectedWhileAudible = !t.sleeping;
    t.view.audible = false;
    // Silence can be a muted player. Confirm the guest has actually paused
    // before expecting automatic sleep. A second player may still be active.
    scanMini();
    if (!t.playing || miniSrc?.id !== t.id) throw Error('Silent playback lost its media controls');
    const pause = async stillPlaying => {
      t.view.executeJavaScript = async () => stillPlaying;
      t.view.dispatchEvent(new Event('media-paused'));
      await new Promise((r) => setTimeout(r, 20)); // the embedded players are asked too
      scanMini();
    };
    await pause(true);
    if (!t.playing || miniSrc?.id !== t.id) throw Error('A second player is still active');
    await pause(false);
    if (t.playing || !miniEl.hidden) throw Error('Controls remained after the final player paused');
    const candidate = sleepOrder(0)[0] === t;
    window.sultan.tabBusy = async () => '';
    await cpuCheck();
    await cpuCheck();
    scanMini();
    return [available,hidden,protectedWhileAudible,candidate,t.sleeping,miniEl.hidden];
  });
  assert.deepEqual(policy,[true,true,true,true,true,true]);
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
  const [pause, resume] = await page.evaluate(() => [MEDIA_TOGGLE(false), MEDIA_TOGGLE(true)]);
  assert.equal(await guest.evaluate(pause),'paused');
  assert.equal(await guest.evaluate(resume),'none');
  console.log('PASS source selection, pause, failure, resume, mute and rejected guest playback');
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
