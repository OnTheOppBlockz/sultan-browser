// Shared shell fixtures. No network, real profile, or native Electron services.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function views(browser, lang, viewport, inspect, setup = () => {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    await page.setViewport(viewport);
    await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
    await setup(page);
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.evaluate(() => {
      current().view.getURL = () => 'https://example.org/';
      current().view.dispatchEvent(new Event('media-started-playing'));
      favorites.push({ title:'Example', url:'https://example.org/' });
      history.unshift({ title:'Example', url:'https://example.org/', at:Date.now() });
      testEvents.onDownload({ id: 1, total:100, received:40, name:'Example.pdf', state:'progressing' });
      window.sultan.snapshot = async () => document.createElement('canvas').toDataURL();
    });
    const check = async (name, selector) => {
      await page.waitForSelector(selector, { visible:true });
      await inspect(page, name, selector);
    };
    await check('audio','.tab .audio');
    for (const id of ['favs','history','downloads']) {
      await page.click('#btn-' + id);
      if (id !== 'favs') await page.waitForSelector(id === 'history' ? '.history-controls' : '.download-page input');
      await check(id,'#drawer');
      await page.evaluate(() => closePanel());
    }
    await page.click('#btn-settings');
    await check('settings','#modal');
    await page.evaluate(() => toolbarEditor.open());
    await check('toolbar','.toolbar-options');
    await page.evaluate(() => { closeModal(); testEvents.onHotkey('find'); });
    await check('find','#findbar');
    await page.keyboard.press('Escape');
    await page.evaluate(() => testEvents.onHotkey('palette'));
    await check('palette','.palette');
    await page.keyboard.press('Escape');
    await page.click('#btn-snapshot');
    await check('snapshot','.snapshot');
    await page.evaluate(() => { pageSnapshot.cancel(); pageSnapshot.open('', el('canvas')); });
    await check('annotation','.shot-stage canvas');
    if (errors.length) throw errors[0];
  } finally { await page.close(); }
}
module.exports = views;
