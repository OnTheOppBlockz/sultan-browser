// node test/strip-integration.js <Chrome executable>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, languages = ['en-US', 'ar', 'he']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
    await page.setViewport({ width: 860, height: 520 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    const result = await page.evaluate(async () => {
      const checks = {};
      const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await saveSetting({ animations: 'off', compactTabs: true });
      const title = 'Docs العربية עברית '.repeat(20);
      for (const n of [1, 10, 30, 100]) {
        while (tabs.length < n) newTab('https://example.test/' + tabs.length, { restored: { title }, quiet: true });
        updateStrip();
        await settle();
        const at = current().tab.getBoundingClientRect(), strip = tabsEl.getBoundingClientRect();
        checks['front in sight ' + n] = at.left >= strip.left - 1 && at.right <= strip.right + 1;
      }
      checks.crowded = tabsEl.scrollWidth > tabsEl.clientWidth;
      const [first, second, third] = tabs;
      const close = first.tab.querySelector('.close').getBoundingClientRect();
      checks.compact = close.width >= 24 && close.height >= 24;
      await showPreview(second, true);
      checks.sleeping = !tabPreview.hidden && tabPreview.querySelector('.tp-img').hidden &&
        previewSleep.hidden && previewMemory.textContent === T('Asleep');
      hidePreview();
      const last = tabs.at(-1);
      const left = first.tab.getBoundingClientRect().left;
      groupDrop(last, left + 2)?.apply();
      checks.left = tabs[0] === last;
      tabsEl.scrollLeft = tabsEl.scrollWidth;
      const end = tabs.at(-1);
      groupDrop(last, end.tab.getBoundingClientRect().right - 9)?.apply();
      checks.right = tabs.at(-1) === last;
      setPinned(first, true);
      const group = { id: 1, name: 'Docs العربية עברית', color: 2, folded: false };
      moveToGroup(first, group);
      moveToGroup(second, group);
      checks.boundary = !first.group && tabs[0] === first;
      checks.group = groupLabels.get(group)?.textContent === group.name;
      openTabSearch();
      const openOnes = () => tabSearchItems.filter(x => !x.closed).length;
      checks.duplicates = openOnes() === 100 && tabSearchList.querySelectorAll('.ts-title')[1].textContent === title;
      tabSearchSel = tabSearchItems.findIndex(x => x.t === third);
      drawTabSearch();
      closeTab(second.id);
      await settle();
      checks.preserve = tabSearchItems[tabSearchSel]?.t === third && openOnes() === tabs.length;
      closeTab(third.id);
      await settle();
      checks.selection = openOnes() === tabs.length && tabSearchItems[tabSearchSel]?.t !== third &&
        document.getElementById(tabSearchInput.getAttribute('aria-activedescendant'))?.getAttribute('aria-selected') === 'true';
      closeTabSearch();
      rememberClosed([{ id: -1, url: '', title: 'Archived', color: 2, ws: 0, selected: 1,
        members: [{ title: 'First', url: 'https://example.test/first' },
          { title: 'Notes بحث חיפוש', url: 'https://example.test/second' }] }]);
      openTabSearch();
      tabSearchInput.value = 'بحث חיפוש';
      tabSearchInput.dispatchEvent(new Event('input'));
      checks.mixed = tabSearchItems.length === 1 && tabSearchItems[0].closed?.id === -1;
      tabSearchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      checks.reopen = current().title === 'Notes بحث חיפוש' && current().tab.contains(document.activeElement);
      return checks;
    });
    console.log(lang, result);
    assert.deepEqual(errors, []);
    assert.deepEqual(Object.keys(result).filter(k => !result[k]), []);
    await page.close();
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
