// node test/tab-audio.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.evaluate(async () => {
    const check = (v, msg) => { if (!v) throw Error(msg); };
    const first = current();
    newTab();
    const second = current();
    const icon = t => t.tab.querySelector('.audio');
    for (const t of [first, second]) {
      t.view.getURL = () => 'https://media.example/video';
      t.view.setAudioMuted = v => { t.silent = v; };
      t.appliedMute = undefined;
      t.view.dispatchEvent(new Event('media-started-playing'));
    }
    applyAudio();
    check(!first.silent && !second.silent, 'a tab keeps its sound when you switch away');
    newTab('https://media.example/behind', { opener: second, background: true });
    const behind = tabs.find(t => !t.seen);
    check(behind && tabSilent(behind), 'a tab you never looked at stays quiet');
    closeTab(behind.id);
    let mediaCalls = 0;
    first.view.executeJavaScript = async () => { mediaCalls++; };
    icon(first).click();
    check(current() === second && first.playing && first.tabMuted, 'no pause or activation');
    icon(first).click();
    check(!first.tabMuted && !first.silent && mediaCalls === 0, 'speaker unmutes a background tab without pausing');
    activate(first.id);
    check(!first.silent && !second.silent, 'switching tabs mutes nothing');
    icon(first).click();
    activate(second.id);
    splitPair = [first.id, second.id]; applyAudio();
    check(first.silent && !second.silent, 'split');
    check(icon(first).ariaLabel === T('Unmute tab'), 'accessible action');
    testEvents.onHotkey('mute');
    icon(first).click();
    check(first.silent && second.silent, 'global mute wins');
    testEvents.onHotkey('mute');
    check(!first.silent && !second.silent, 'reset');
    const menu = async () => {
      window.sultan.tabMenu = async info => info.siteMuted ? 'unmute-site' : 'mute-site';
      second.tab.dispatchEvent(new MouseEvent('contextmenu'));
      await Promise.resolve();
    };
    await menu();
    check(first.silent && second.silent, 'exact site shared');
    first.view.getURL = () => 'https://other.media.example/';
    first.view.dispatchEvent(new Event('did-navigate'));
    check(!first.silent && second.silent, 'new hostname');
    first.view.getURL = () => 'https://media.example:8443/later';
    first.view.dispatchEvent(new Event('did-navigate'));
    check(first.silent && second.silent, 'later visit on same host');
    icon(second).click(); await menu();
    check(second.silent, 'tab mute survives site unmute');
    icon(second).click();
    check(!second.silent, 'explicit unmute');
    testEvents.onBoss(true);
    check(first.silent && second.silent, 'boss mode');
    testEvents.onBoss(false);
    settings.blurOnFocusLoss = true;
    for (let mask = 0; mask < 32; mask++) {
      muted = !!(mask & 1);
      focusLost = !!(mask & 2);
      bossOn = !!(mask & 4);
      splitPair = mask & 8 ? null : [first.id,second.id];
      if (mask & 16) mutedSites.add('media.example'); else mutedSites.clear();
      applyAudio();
      const byYou = Boolean(mask & (1 | 4 | 16)); // 2: another program in front, 8: another tab in front
      check(first.silent === byYou && second.silent === byYou, 'only you mute ' + mask);
    }
    muted = focusLost = bossOn = false;
    let pauses = 0;
    for (const t of [first, second]) t.view.executeJavaScript = async code => {
      if (code.includes('m.pause()')) pauses++;
      return 1;
    };
    await pauseAllMedia();
    check(pauses === 2, 'headphone pause path');
    await freshStart();
    current().view.getURL = () => 'https://media.example/';
    check(!tabSilent(current()), 'fresh start clears site mute');
    mutedSites.add('media.example');
    manualLock();
    check(!mutedSites.size, 'manual lock clears session');
    return MEDIA_TOGGLE;
  }).then(async code => {
    const media = [false,true].map(paused => ({
      paused, pause() { this.paused = true; }, play() { this.paused = false; },
    }));
    const context = require('node:vm').createContext({ document:{ querySelectorAll:() => media }, window:{} });
    const toggle = () => require('node:vm').runInContext(code,context);
    assert.equal(await toggle(),'paused');
    assert.deepEqual(media.map(m => m.paused),[true,true]);
    assert.equal(await toggle(),'playing');
    assert.deepEqual(media.map(m => m.paused),[false,true]);
  });
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try {
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US','de','ar']) await run(browser,lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
