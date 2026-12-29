// node test/bookmarks-ui.js <path-to-Chrome> [--all-languages]
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');
const model = require('../bookmarks');

async function run(browser, languages = ['en-US', 'de', 'ar']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    const click = selector => page.click(selector);
    await page.setViewport({ width: 860, height: 520 });
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.exposeFunction('testChange', (items, action) => {
      const result = model.change(items, action);
      return { ok: !!result, favorites: result };
    });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    assert(await page.$eval('#bookmark-bar', e => e.hidden));
    await page.evaluate(() => {
      favorites = [{ title: 'Save', url: 'https://one.test/' }, { title: 'Two', url: 'https://two.test/' }];
      window.orders = 0;
      window.imports = [];
      window.sultan.bookmarkSources = async () => ['Opera','Opera GX'];
      window.sultan.importBookmarks = async source => { window.imports.push(source); return { cancelled: true }; };
      window.sultan.changeBookmark = action => {
        if (action.op === 'order') window.orders++;
        return window.testChange(favorites, action);
      };
      window.sultan.exportBookmarks = async () => { window.exported = true; return { ok: true }; };
      current().view.loadURL = url => { window.openedBookmark = url; };
      refreshStartPage();
    });
    await click('#btn-settings');
    await click('[data-category=bookmarks]');
    const box = '[data-setting=bookmarksBar]';
    assert.equal(await page.$eval(box, e => e.getAttribute('aria-label')), t('Bookmarks bar'));
    await click(box);
    await page.waitForSelector('#bookmark-bar .bm-strip button');
    await page.keyboard.press('Escape');
    await click('#bookmark-bar .bm-home');
    await page.waitForSelector('.bm-manager');
    assert.equal(await page.$eval('.bm-transfer button', e => e.textContent), t('Import bookmarks'));
    assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Save');
    const sources = '.bm-transfer .bm-actions:last-child button';
    await page.waitForSelector(sources);
    assert.deepEqual(await page.$$eval(sources, buttons => buttons.map(b => b.textContent)),
      [t('Browser') + ' (O)', t('Browser') + ' (OG)']);
    await page.$$eval(sources, buttons => buttons.forEach(b => b.click()));
    assert.deepEqual(await page.evaluate(() => window.imports), ['Opera','Opera GX']);
    assert((await page.$eval('.bm-transfer button', e => e.title)).endsWith(' MiB'));
    // Only the read error gets a file size hint. Show each localized
    // format error unchanged in the existing notification.
    for (const key of ["That isn't a bookmarks file.", 'That file is damaged.']) {
      await page.evaluate(error => { window.sultan.importBookmarks = async () => ({ error }); }, t(key));
      await click('.bm-transfer button');
      assert.equal(await page.$eval('#toast', e => e.textContent), t(key), lang + ' ' + key);
    }
    await click('.bm-manager > .bm-actions button:nth-child(2)');
    assert.equal(await page.$eval('.bm-editor strong', e => e.textContent), t('New folder'));
    // Escape in an active input-method composition must not discard the editor.
    // Once composition ends, ordinary Escape should still restore the trigger.
    await page.$eval('.bm-editor input', input => {
      input.value = '研究';
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', isComposing: true, bubbles: true, cancelable: true,
      }));
    });
    assert(await page.$eval('.bm-editor input', input =>
      !input.closest('.bm-editor').hidden && input.value === '研究' && input === document.activeElement));
    await page.keyboard.press('Escape');
    assert(await page.$eval('.bm-editor', editor => editor.hidden));
    assert(await page.$eval('.bm-manager > .bm-actions button:nth-child(2)',
      button => button === document.activeElement));
    await click('.bm-manager > .bm-actions button:nth-child(2)');
    await page.type('.bm-editor input', 'Research');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => favorites.length === 3);
    assert(await page.evaluate(() => ['#drawer-body', '.bm-manager', '#bookmark-bar'].every(s => {
      const e = document.querySelector(s);
      return e.scrollWidth <= e.clientWidth + 1;
    })), lang + ' overflow');
    if (['en-US', 'de', 'ar'].includes(lang)) {
      const move = async key => {
        await page.keyboard.down('Control');
        await page.keyboard.down('Shift');
        try { await page.keyboard.press(key); }
        finally { await page.keyboard.up('Shift'); await page.keyboard.up('Control'); }
      };
      const search = '.bm-manager input[type=search]';
      const setSearch = text => page.$eval(search, (input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }, text);
      const focused = () => page.evaluate(() => document.activeElement.closest('.fav')?.dataset.url);
      const research = await page.evaluate(() => favorites[2].id);
      assert.equal(await focused(), research, 'focus created folder');
      await click('.bm-items .fav:last-child [data-action=edit]');
      await page.$eval('.bm-editor input', e => { e.value = 'دراسات · 東京 · Книги'; });
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => favorites[2].title.includes('東京'));
      assert.equal(await focused(), research, 'focus renamed folder');
      await setSearch('test');
      await page.focus('.bm-items .open');
      await move('ArrowDown');
      assert.deepEqual(await page.$$eval('.bm-items .fav', rows => rows.map(r => [r.dataset.url, r.draggable])),
        [['https://one.test/',false],['https://two.test/',false]]);
      assert.equal(await page.evaluate(() => window.orders), 0);
      await setSearch('');
      await page.focus('.bm-items .open');
      await move('ArrowDown');
      await page.waitForFunction(() => favorites[0].title === 'Two');
      await move('ArrowUp');
      await page.waitForFunction(() => favorites[0].title === 'Save');
      await move('ArrowDown');
      await page.waitForFunction(() => favorites[0].title === 'Two');
      assert.equal(await page.evaluate(() => window.orders), 3);
      await click('.bm-items .fav:nth-child(2) .nav-btn');
      await page.select('.bm-editor select', await page.evaluate(() => favorites[2].id));
      await page.$eval('.bm-editor input[dir=ltr]', e => { e.value = 'https://new.test'; });
      await click('.bm-editor .bm-actions button:last-child');
      await page.waitForFunction(() => favorites[1].url === 'https://new.test/');
      assert.equal(await focused(), 'https://new.test/', 'focus moved bookmark');
      assert.equal(await page.$eval('.bm-location select', el => el.selectedOptions[0].textContent), 'دراسات · 東京 · Книги');
      if (lang === 'ar') {
        // Check real hit targets in an Arabic folder, then drag through its list.
        await click('.bm-manager > .bm-actions button:nth-child(2)');
        await page.type('.bm-editor input', 'مجلد فرعي');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => favorites.length === 4);
        assert(await page.evaluate(() => {
          const picker = document.querySelector('.bm-location select');
          const rows = [...document.querySelectorAll('.bm-items .fav')];
          const hit = el => {
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return r.width > 0 && el.contains(top);
          };
          rows[0].scrollIntoView({ block: 'center' });
          return [...picker.options].some(o => o.textContent.endsWith(' / مجلد فرعي')) &&
            rows.every(row => {
              const edit = row.querySelector('[data-action=edit]'), open = row.querySelector('.open');
              return row.draggable && hit(edit) && hit(open) && open.hasAttribute('aria-keyshortcuts') &&
                open.getBoundingClientRect().right <= edit.getBoundingClientRect().left + 1;
            });
        }), 'Arabic hierarchy and edit targets');
        const [from,to] = await page.$$eval('.bm-items .fav', rows => rows.map(r => {
          const b = r.querySelector('.open').getBoundingClientRect();
          return [b.left + 12, b.top + b.height * .8];
        }));
        await page.mouse.move(...from);
        await page.mouse.down();
        await page.mouse.move(...to, { steps: 12 });
        await page.mouse.up();
        await page.waitForFunction(() => document.querySelector('.bm-items .fav').dataset.url === favorites.find(x => x.title === 'مجلد فرعي').id);
        await click('.bm-items .fav:first-child [data-action=remove]');
        await click('.bm-editor .bm-actions button:last-child');
        await page.waitForFunction(() => favorites.length === 3);
        assert.equal(await focused(), 'https://new.test/');
      }
      assert.equal(await page.$$eval('.bm-strip button', els => els.length), 2);
      await page.type('.bm-manager input[type=search]', 'two.test');
      assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Two');
      await click('.bm-transfer button:nth-child(2)');
      assert(await page.evaluate(() => window.exported));
      await click('.bm-strip button:last-child');
      assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Save');
      await click('.bm-location button');
      await click('.bm-items .fav:last-child button:last-child');
      await click('.bm-editor button:last-child');
      await page.waitForFunction(() => favorites.length === 2);
      assert(await page.evaluate(() => favorites.every(f => !f.folderId)));
      assert.equal(await focused(), 'https://new.test/', 'focus promoted bookmark after deletion');
      await click('.bm-strip button:last-child');
      assert.equal(await page.evaluate(() => window.openedBookmark), 'https://new.test/');
      for (const [density, size] of [['compact', 34], ['normal', 38], ['roomy', 42]]) {
        await page.evaluate(uiDensity => saveSetting({ uiDensity }), density);
        assert.equal(await page.$eval('#bookmark-bar', e => e.offsetHeight), size);
      }
      // Pass actual imported model rows through the manager and back out to HTML.
      const source = '<dl><dt><h3>研究 · كتب · Мир</h3><dl><dt><a href="https://round.test/">Привет · أهلاً · 東京</a></dl></dl>';
      const imported = model.merge([], model.read(source), t('Imported'));
      await page.evaluate(data => {
        window.sultan.importBookmarks = async () => ({ ok: true, added: data.added, summary: data.summary, root: data.root, favorites: data.items });
        window.sultan.exportBookmarks = async () => { window.savedRows = favorites; return { ok: true }; };
      }, imported);
      await click('.bm-home');
      await click('.bm-transfer button');
      await page.waitForFunction(() => document.querySelector('.bm-items .open .txt span')?.textContent === '研究 · كتب · Мир');
      await click('.bm-items .open');
      assert.equal(await page.$eval('.bm-items .open .txt span', el => el.textContent), 'Привет · أهلاً · 東京');
      await click('.bm-transfer button:nth-child(2)');
      const exported = model.html(await page.evaluate(() => window.savedRows), t('Bookmarks'));
      assert.deepEqual(model.tree(model.merge([], model.read(exported)).items), model.tree(imported.items)
        .map(root => ({ ...root, imported: undefined })));
      await page.evaluate(() => {
        window.sultan.importBookmarks = async () => ({ error: T('That file couldn’t be read.') });
      });
      await click('.bm-transfer button');
      assert.match(await page.$eval('#toast', e => e.textContent), /HTML \/ JSON ≤ .+ MiB/);

      // Older records may predate URL normalization. Both forms must be
      // caught before any edit reaches the main process.
      await page.evaluate(() => {
        favorites = [
          { title:'Editing', url:'https://edit.test/' },
          { title:'Old', url:'https://WWW.Example.test' },
          { title:'Saved', url:'https://other.test/' },
        ];
        current().view.getURL = () => 'https://www.example.test/';
        window.editRequests = [];
        window.sultan.changeBookmark = action => {
          window.editRequests.push(action);
          return window.testChange(favorites, action);
        };
        refreshStartPage();
      });
      await click('.bm-home');
      const add = '.bm-manager > .bm-actions button:first-child';
      assert(await page.$eval(add, b => b.disabled), 'Add this page must recognize a legacy duplicate');
      await click('.bm-items .fav:first-child [data-action=edit]');
      const saveAddress = async value => {
        await page.$eval('.bm-editor input[dir=ltr]', (el, url) => { el.value = url; }, value);
        await click('.bm-editor .bm-actions button:last-child');
      };
      for (const url of ['https://www.example.test/', 'https://WWW.EXAMPLE.TEST:443/', 'www.example.test', 'https://other.test']) {
        await saveAddress(url);
        assert.equal(await page.$eval('.bm-editor [role=alert]', e => e.textContent), t('This address is already saved.'));
        assert(await page.$eval('.bm-editor input[dir=ltr]', e => e === document.activeElement));
        assert.equal(await page.evaluate(() => window.editRequests.length), 0);
      }
      // A different hostname is a different address, even on the same domain.
      await saveAddress('https://example.test');
      await page.waitForFunction(() => favorites[0].url === 'https://example.test/');
      assert.equal(await page.evaluate(() => window.editRequests.length), 1);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS  bookmarks ' + lang);
  }
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
