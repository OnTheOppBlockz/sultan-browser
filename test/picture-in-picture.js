// node test/picture-in-picture.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function checkBoss() {
  const source = require('node:fs').readFileSync(path.resolve(__dirname,'../main.js'),'utf8');
  const start = source.indexOf("ipcMain.handle('video:run'");
  let invoke;
  const calls = [];
  const child = { executeJavaScript:async (code,gesture) => {
    if (code === 'rank') return 42;
    calls.push([code,gesture]);
    host.bossActive = true;
    return 'on';
  }};
  const mainFrame = {executeJavaScript:async () => 1};
  mainFrame.framesInSubtree = [mainFrame,child];
  const host = {
    ipcMain:{handle:(_,fn) => { invoke = fn; }}, fromUI:() => true,
    webContents:{fromId:() => ({isDestroyed:() => false,getType:() => 'webview',mainFrame})},
    setTimeout:() => {}, bossActive:true,
  };
  require('node:vm').runInNewContext(source.slice(start,source.indexOf('\n});',start)+4),host);
  const request = () => invoke({},1,'rank','toggle',{pip:true});
  assert.equal(await request(),null);
  assert.deepEqual(calls,[]);
  host.bossActive = false;
  assert.equal(await request(),null);
  assert.deepEqual(calls,[['toggle',true],['document.pictureInPictureElement && document.exitPictureInPicture()',false]]);
}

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
  await guest.evaluate(() => {
    const v = document.querySelector('video');
    window.calls = 0;
    window.active = null;
    Object.defineProperty(document,'pictureInPictureElement',{get:() => active});
    Object.defineProperty(document,'pictureInPictureEnabled',{value:true});
    v.requestPictureInPicture = async () => {
      calls++;
      if (window.deny) throw new Error('denied');
      if (window.delay) await new Promise(resolve => { window.complete = resolve; });
      window.active = v;
    };
    document.exitPictureInPicture = async () => {
      if (window.deny) throw new Error('exit denied');
      window.active = null;
    };
  });
  await page.exposeFunction('runFixture',async (score,code) => {
    const value = await guest.evaluate(score);
    if (value < 0) return {found:false};
    return {found:true,result:await guest.evaluate(code)};
  });
  await page.evaluate(() => { window.sultan.videoRun = (_,score,code) => runFixture(score,code); });
  // The guest fixture opened last. A background page never settles real clicks.
  await page.bringToFront();
  const click = async label => {
    await page.evaluate(() => { toastEl.textContent = ''; });
    await page.click('#btn-pip');
    await page.waitForFunction(() => toastEl.textContent !== '');
    assert(await page.evaluate(k => toastEl.textContent === T(k),label),label);
  };
  await guest.evaluate(() => { window.deny = true; });
  await click('Not available.');
  await guest.evaluate(() => { window.deny = false; window.delay = true; });
  await page.evaluate(() => { window.pending = togglePip(); });
  await guest.waitForFunction(() => !!window.complete);
  await page.evaluate(() => togglePip());
  assert.equal(await guest.evaluate(() => calls),2);
  assert(await page.evaluate(() => toastEl.textContent !== T('Picture-in-picture on')));
  await guest.evaluate(() => complete());
  await page.evaluate(() => pending);
  assert(await page.evaluate(() => toastEl.textContent === T('Picture-in-picture on')));
  await guest.evaluate(() => { window.deny = true; });
  await click('Not available.');
  await guest.evaluate(() => { window.deny = false; });
  await click('Picture-in-picture off');
  await guest.evaluate(() => { window.complete = null; });
  await page.evaluate(() => { toastEl.textContent = ''; window.pending = togglePip(); });
  await guest.waitForFunction(() => !!window.complete);
  await page.evaluate(() => { bossOn = true; });
  await guest.evaluate(() => complete());
  await page.evaluate(() => pending);
  assert.equal(await page.evaluate(() => toastEl.textContent),'');
  await page.evaluate(() => { bossOn = false; });
  await guest.evaluate(() => { window.active = null; });
  await guest.evaluate(() => { document.querySelector('video').remove(); });
  await click('No video found');
  assert.deepEqual(errors,[]);
  await guest.close();
  await page.close();
  console.log('PASS',lang);
}
(async () => {
  await checkBoss();
  const browser = await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try { for (const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
