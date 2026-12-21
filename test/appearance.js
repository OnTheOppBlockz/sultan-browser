// Local UI regression check. Run with node test/appearance.js <path-to-Chrome-or-Chromium>.
// Append --all-languages to exercise every language instead of English, German and Arabic.
// Exercises real UI files with in-memory stand-ins for Electron. No sites or real profiles.
// The native app still needs test/smoke.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const root = path.join(__dirname, '..');
const pageURL = file => pathToFileURL(path.join(root, file)).href;
const dictionary = lang => lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');

function checkResources() {
  const keys = fs.readFileSync(path.join(root, 'i18n-src/en.txt'), 'utf8').trimEnd().split('\n').slice(785, 804);
  assert.equal(keys.length, 19);
  for (const lang of CODES.filter(code => code !== 'en-US')) {
    const dict = dictionary(lang);
    for (const key of keys) assert(dict[key]?.trim(), lang + ' missing ' + key);
  }
  const packaged = require('../package.json').build.files;
  for (const file of ['sounds.js', 'ui-access.js']) assert(packaged.includes(file), file);
}

// Executed only in the temporary Chromium test page.
function installUIStubs(lang, dict, languages) {
  let prefs = { startPage: 'sultan', uiSounds: false, uiSoundVolume: 35, volumeCap: 60, language: lang,
    animations: 'full', cornerStyle: 'sharp', uiDensity: 'normal', sidebarPosition: 'left', wallpaper: 'grid' };
  window.testEvents = {};
  window.sultan = new Proxy({
    init: async () => ({ mode: 'real', settings: prefs, favorites: [], skipTour: true, recoverySet: true }),
    i18n: () => ({ lang, dict }),
    languages: async () => ({ languages, system: lang }),
    setSettings: async patch => (prefs = { ...prefs, ...patch }),
    laterList: async () => [], videosList: async () => [], permList: async () => [],
    bookmarkSources: async () => [], autofillList: async () => ({ addresses: [], cards: [] }),
    authState: async () => ({ hasPassword: true }),
  }, {
    get(object, key) {
      if (key in object) return object[key];
      if (key.startsWith('on')) return listener => { testEvents[key] = listener; };
      return async () => null;
    },
  });
  const create = document.createElement.bind(document);
  document.createElement = (tag, ...args) => {
    const node = create(tag, ...args);
    if (tag === 'webview') Object.assign(node, {
      getURL: () => node.src, getWebContentsId: () => 1, setAudioMuted() {},
      canGoBack: () => false, canGoForward: () => false, executeJavaScript: async () => null,
    });
    return node;
  };
  window.testTones = 0;
  const oscillator = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { testTones++; return oscillator.call(this); };
}

async function checkDownloadFocus(page, translate) {
  const send = async (id, received, patch = {}) => {
    await page.evaluate(async data => {
      testEvents.onDownload(data);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }, { id, received, total: 100, state: 'progressing', name: 'File ' + id, ...patch });
  };
  await send(1, 10);
  await page.focus('#btn-downloads');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dl .acts button');
  await page.focus('.dl .acts button');
  const control = await page.evaluateHandle(() => document.activeElement);
  await send(1, 55);
  assert(await page.evaluate(el => document.activeElement === el, control), 'progress must keep the actual focused button');
  assert.equal(await page.$eval('.dl [role=progressbar]', bar => bar.getAttribute('aria-valuenow')), '55');
  await send(2, 0, { total: 0 });
  assert(await page.evaluate(() => document.activeElement.closest('.dl')?.querySelector('.name').textContent === 'File 1'));
  assert(await page.$eval('.dl [role=progressbar]', bar => !bar.hasAttribute('aria-valuenow')));
  assert(await page.$$eval('.dl [role=progressbar]', bars => bars.length === 2 && bars.every(bar =>
    document.getElementById(bar.getAttribute('aria-labelledby')) === bar.closest('.dl').querySelector('.name'))));
  await send(1, 55, { paused: true });
  assert.equal(await page.evaluate(() => document.activeElement.textContent), translate('Resume'));
  await send(1, 100, { state: 'completed' });
  assert(await page.evaluate(() => document.activeElement.matches('.dl') && document.activeElement.querySelector('.name').textContent === 'File 1'));
  assert(await page.$eval('#drawer-body', body => body.scrollWidth === body.clientWidth));
  await page.keyboard.press('Escape');
  assert(await page.evaluate(() => document.activeElement.id === 'btn-downloads'));
  await control.dispose();
  await page.evaluate(() => {
    window.downloadCalls = [];
    window.sultan.downloadAction = async (id, action) => { downloadCalls.push([id, action]); return true; };
    testEvents.onHotkey('downloads');
  });
  await page.waitForSelector('.download-page input', { visible:true });
  assert(await page.evaluate(() => document.activeElement.matches('.download-page input')));
  await send(3, 80, { state: 'cancelled', retryable: true, name: 'Report', started: Date.now() - 172800000 });
  await send(4, 90, { state: 'completed', name: 'Report.pdf', path: 'Report.pdf' });
  await send(5, 15, { speed: 10, name: 'Music' });
  await page.type('.download-page input', 'report');
  assert.equal(await page.$$eval('.download-list .dl', nodes => nodes.length), 2);
  assert.equal(await page.$$eval('.download-list h3', nodes => nodes.length), 2);
  await page.click('[data-action=retry]');
  await page.$eval('.dl .name[draggable=true]', node => node.dispatchEvent(new DragEvent('dragstart')));
  assert.deepEqual(await page.evaluate(() => downloadCalls), [[3, 'retry'], [4, 'drag']]);
  await page.keyboard.press('Escape');
}

async function checkUI(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const dict = dictionary(lang), translate = makeTranslator(dict);
  const press = key => page.keyboard.press(key);
  const focused = selector => page.evaluate(s => document.activeElement.matches(s), selector);
  await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
  await page.setViewport({ width: 860, height: 520 });
  await page.goto(pageURL('index.html'));
  await page.waitForSelector('#tabs .tab-select');
  assert.equal(await page.evaluate(() => testTones), 0);
  await page.click('#crest');
  assert.equal(await page.$eval('#gxmenu .gm-head span', e => e.textContent), translate('Private by default'));
  await press('Escape');
  await page.click('#btn-quick');
  assert.equal(await page.$eval('#quick-body .swatch.custom', e => e.textContent), translate('Pick any colour'));
  await press('Escape');
  await page.focus('#btn-settings');
  await press('Enter');
  assert(await focused('.settings-filter'));
  const shortcutHint = translate('Swaps to a harmless-looking document and mutes sound. Press it again to come back.');
  assert((await page.$$eval('#modal .hint', hints => hints.map(e => e.textContent))).includes(shortcutHint));
  assert.equal(await page.$eval('#ui-volume', e => e.labels[0].textContent), translate('Sound volume'));
  await page.focus('#modal [data-setting=uiSounds]');
  await press('Space');
  await page.waitForFunction(() => testTones > 0);
  await page.focus('#ui-volume');
  await press('Home');
  await page.waitForFunction(() => settings.uiSoundVolume === 0);
  await page.select('#look-animations', 'reduced');
  const animation = () => page.$eval('#modal .card', e => getComputedStyle(e).animationName);
  assert.equal(await animation(), 'fade-in');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  assert.equal(await animation(), 'none');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.select('#look-animations', 'off');
  assert.equal(await animation(), 'none');
  // Enabling motion should never replay the unlock or open animations on old tabs.
  await page.evaluate(() => newTab());
  await page.select('#look-animations', 'full');
  const entranceNames = () => page.$$eval('.crest .logo, #tabs .tab', nodes => nodes.map(n => getComputedStyle(n).animationName));
  assert.deepEqual(await entranceNames(), ['none', 'none', 'none']);
  const freshMotion = await page.evaluate(() => {
    newTab();
    return getComputedStyle(current().tab).animationName;
  });
  assert.equal(freshMotion, 'tab-in');
  await page.waitForFunction(() => !document.querySelector('.tab.arriving'));
  await page.select('#look-animations', 'reduced');
  assert((await entranceNames()).every(name => name === 'none'));
  await page.select('#look-animations', 'off');
  await page.evaluate(() => { closeTab(activeId); closeTab(activeId); });
  await page.select('#look-uiDensity', 'roomy');
  await page.select('#look-cornerStyle', 'round');
  await page.select('#look-sidebarPosition', 'right');
  await page.focus('#modal .wp-dunes');
  await press('Space');
  assert.equal(await page.$eval('#modal .wp-dunes', e => e.getAttribute('aria-pressed')), 'true');
  assert(await page.$eval('#modal .card', e => e.clientWidth === e.scrollWidth));
  assert.equal(await page.$eval('.sidebar', e => e.getBoundingClientRect().right), 860);
  await press('Escape');
  assert(await focused('#btn-settings'));
  await page.evaluate(() => {
    history.length = 0;
    for (const [i, offset] of [0, -1, -6, -7].entries()) {
      const now = new Date();
      history.push({ title: 'Title ' + i, url: 'https://example.test/entry-' + i,
        at: new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12).getTime() });
    }
    window.historyWrites = [];
    window.sultan.historyKeep = async entries => { historyWrites.push(entries.map(h => h.url)); return true; };
    testEvents.onHotkey('history');
  });
  await page.waitForSelector('.history-controls input', { visible:true });
  const historyCount = () => page.$$eval('.history-list .hist', rows => rows.length);
  assert(await focused('.history-controls input'));
  for (const [range, total] of [['today', 1], ['yesterday', 1], ['week', 3], ['all', 4]]) {
    await page.select('.history-controls select', range);
    assert.equal(await historyCount(), total);
  }
  await page.type('.history-controls input', 'ENTRY-2');
  assert.equal(await historyCount(), 1);
  await page.click('.history-list .btn');
  await press('Escape');
  assert(await focused('.history-list .btn'));
  assert.equal(await page.evaluate(() => historyWrites.length), 0);
  await page.click('.history-list .btn');
  await page.click('.history-question button:last-child');
  assert.equal(await historyCount(), 0);
  await press('Escape');
  await page.click('#btn-history');
  await page.select('.history-controls select', 'week');
  await page.click('.history-controls button');
  await page.click('.history-question button:last-child');
  assert.deepEqual(await page.evaluate(() => historyWrites.at(-1)), ['https://example.test/entry-3']);
  await press('Escape');
  await page.focus('#btn-favs');
  await press('Enter');
  assert(await focused('#drawer-close'));
  await press('Escape');
  assert(await focused('#btn-favs'));
  await page.click('#btn-settings');
  await page.click('#customise-toolbar');
  assert.equal(await page.$eval('#modal-title', node => node.textContent), translate('Customise toolbar'));
  await page.click('.toolbar-options [data-id="btn-home"] input');
  await page.focus('.toolbar-options [data-id="btn-forward"] button');
  await press('Enter');
  await page.evaluate(() => {
    const source = document.querySelector('.toolbar-options [data-id="btn-reload"]');
    const target = document.querySelector('.toolbar-options li');
    const dataTransfer = new DataTransfer();
    for (const [type, node] of [['dragstart', source], ['dragover', target], ['drop', target], ['dragend', source]]) {
      node.dispatchEvent(new DragEvent(type, { dataTransfer, clientY: target.getBoundingClientRect().top + 1, bubbles: true, cancelable: true }));
    }
  });
  await page.click('.toolbar-actions button:last-child');
  await page.waitForSelector('#modal', { hidden: true });
  assert.deepEqual(await page.evaluate(() => settings.toolbarButtons.slice(0, 3)), ['btn-reload', 'btn-forward', 'btn-back']);
  assert(await page.$eval('#btn-home', node => !node.getClientRects().length));
  assert.equal(await page.$eval('.toolbar button:not(.toolbar-off)', node => node.id), 'btn-reload');
  for (const side of ['left', 'right']) for (const density of ['compact', 'normal', 'roomy']) {
    assert(await page.evaluate(async (sidebarPosition, uiDensity) => {
      await saveSetting({ sidebarPosition, uiDensity });
      const bar = document.querySelector('.toolbar');
      const mini = document.getElementById('miniplayer');
      const translate = document.getElementById('btn-translate');
      mini.hidden = translate.hidden = false;
      document.querySelector('#mp-title span').textContent = 'Song '.repeat(60);
      const fits = bar.clientWidth >= bar.scrollWidth && document.getElementById('url').clientWidth > 0 &&
        document.getElementById('mp-play').getClientRects().length > 0;
      mini.hidden = translate.hidden = true;
      return fits && !document.getElementById('mp-play').getClientRects().length;
    }, side, density), side + ' ' + density);
  }
  await page.click('#btn-reload', { button: 'right' });
  assert.equal(await page.$eval('.toolbar-actions button', node => node.textContent), translate('Reset to default'));
  await page.click('.toolbar-actions button');
  await page.click('.toolbar-actions button:last-child');
  await page.waitForSelector('#modal', { hidden: true });
  assert(await page.evaluate(() => document.getElementById('btn-home').getClientRects().length > 0 &&
    document.querySelector('#url-form #btn-translate') !== null && document.querySelector('#miniplayer #mp-play') !== null &&
    settings.toolbarButtons.join() === SultanToolbar.ids.join()));
  await checkDownloadFocus(page, translate);
  await page.focus('#btn-newtab');
  await press('Enter');
  await page.focus('#tabs .tab-select');
  await press('Enter');
  assert(await page.evaluate(() => tabs.length === 2 && activeId === tabs[0].id));
  await page.focus('.tab.active .close');
  await press('Space');
  assert(await focused('.tab-select'));
  assert.equal(await page.$$eval('#views webview', views => views.length), 1);
  const { start, messages, accent } = await page.evaluate(async () => {
    const start = computeStartPage();
    const messages = [];
    const view = current().view;
    view.executeJavaScript = async script => {
      if (script.includes('sultan-appearance')) messages.push(script);
    };
    setAccent((accentIndex + 1) % 8);
    await saveSetting({ startClock: true });
    const accent = SultanTheme.ACCENTS[accentIndex].color;
    view.getURL = () => 'https://example.com/start.html';
    await saveSetting({ startClock: false });
    return { start, messages, accent };
  });
  assert.equal(messages.length, 2, 'only open Sultan pages receive colour and clock changes');
  assert(start.startsWith(pageURL('start.html') + '#'));
  await page.goto(start);
  assert(await page.evaluate(() => document.documentElement.dataset.pattern === 'dunes' && still));
  await page.type('form input', 'keep my search');
  for (const script of messages) await page.evaluate(script);
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')), accent);
  assert(await page.evaluate(() => document.querySelector('#clock').offsetHeight > 0));
  assert.equal(await page.$eval('form input', input => input.value), 'keep my search');
  await page.evaluate(() => {
    const update = w => dispatchEvent(new CustomEvent('sultan-appearance', { detail: { w, motion: 'off' } }));
    update('weave');
    update('mine');
  });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.pattern), 'weave',
    'keep the most recent built-in wallpaper until a new page can load the picture');
  assert.equal(await page.evaluate(() => typeof window.SultanSounds), 'undefined');
  await page.goto(pageURL('lock.html'));
  await page.focus('#pw');
  await press('Tab');
  assert(await focused('.eye'));
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS  ' + lang);
}

async function run(browser, languages = ['en-US', 'de', 'ar']) {
  checkResources();
  for (const lang of languages) await checkUI(browser, lang);
}
module.exports = run;
module.exports.installUIStubs = installUIStubs;
if (require.main === module) {
  (async () => {
    const executablePath = process.argv.slice(2).find(arg => arg !== '--all-languages') || process.env.CHROME_PATH;
    if (!executablePath) throw new Error('Provide the path to Chrome or Chromium.');
    const browser = await puppeteer.launch({ executablePath, headless: true, pipe: true });
    try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
