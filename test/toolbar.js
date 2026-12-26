const assert = require('node:assert/strict');
const test = require('node:test');
const { ids, valid } = require('../toolbar');
const fs = require('node:fs');
const path = require('node:path');

test('only unique known toolbar IDs in an array are accepted', () => {
  for (const bad of [null, {}, false, 'btn-back', [1], ['btn-back', 'btn-back'], ['btn-settings'], Array(1)]) {
    assert.equal(valid(bad), false);
  }
  for (const good of [[], ids, [...ids].reverse(), ['btn-home']]) assert.equal(valid(good), true);
});

test('default order matches all toolbar buttons and packaging', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const bar = html.slice(html.indexOf('<div class="toolbar">'), html.indexOf('<div id="findbar"'));
  const buttons = [...bar.matchAll(/<button[^>]+id="([^"]+)"/g)].map(m => m[1]);
  // The site controls belong to the address field and must always remain available.
  assert.equal(buttons.filter(id => id === 'url-lock').length, 1);
  assert(!valid(['url-lock']));
  // Downloads always stays at the far right
  assert.equal(buttons.at(-1), 'btn-downloads');
  assert.deepEqual(buttons.filter(id => !['url-lock', 'btn-downloads'].includes(id)), ids);
  for (const name of ['toolbar.js', 'toolbar-ui.js']) assert(require('../package.json').build.files.includes(name));
});

test('sanitizeSettings rejects the entire layout, including valid prefixes', () => {
  const src = require('./source')('main.js');
  function block(name, end) {
    const start = src.indexOf('\n' + name);
    assert(start >= 0);
    return src.slice(start,src.indexOf(end,start) + end.length);
  }
  const clean = require('node:vm').runInNewContext([
    block('const BOOLEAN_SETTINGS =','\n];'),
    block('const PAGE_FILTERS =','\n};'), block('const SIDEBAR_ITEMS =','];'),
    block('function sanitizeSettings(', '\n}'), 'sanitizeSettings',
  ].join('\n'), { SultanSearch: require('../search-engines'), dnsLookup: require('../dns-lookup'), toolbar:require('../toolbar'), i18n:require('../i18n-core') });
  for (const bad of ['unknown', 1, null, ids[1]]) {
    assert(!Object.hasOwn(clean({ toolbarButtons:[ids[1],bad] }), 'toolbarButtons'));
  }
  for (const layout of [[],[ids[2],ids[0]]]) assert.deepEqual([...clean({ toolbarButtons:layout }).toolbarButtons],layout);
});

test('a layout saved by an older version stays, without the removed buttons', () => {
  const src = require('./source')('main.js');
  const start = src.indexOf('function loadSettings('), code = src.slice(start, src.indexOf('\n}', start) + 2);
  const load = saved => JSON.parse(require('node:vm').runInNewContext('let settings;' + code + 'loadSettings(); JSON.stringify(settings.toolbarButtons)', {
    fs: { readFileSync: () => JSON.stringify({ toolbarButtons: saved, langV: 1 }) }, userFile: n => n, DEFAULT_SETTINGS: { toolbarButtons: ids },
    toolbar: require('../toolbar'), dnsLookup: { valid: () => true }, saveSettings() {} }));
  assert.deepEqual(load(['btn-home', 'btn-mute', 'btn-loop', 'btn-pip', 'btn-savevideo', 'btn-back']), ['btn-home', 'btn-back']);
  assert.deepEqual(load(['btn-home', 'unknown']), [...ids]);
});

test('live toolbar, saved layouts, conditional controls and editor', { skip:!process.argv[2] }, async () => {
  const browser = await require('puppeteer-core').launch({ executablePath:process.argv[2], pipe:true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width:860, height:520 });
    await page.evaluateOnNewDocument(require('./appearance').installUIStubs,'en-US',{},require('../i18n-core').LANGUAGES);
    await page.evaluateOnNewDocument(() => {
      const init = sultan.init;
      sultan.init = async () => {
        const state = await init();
        if (sessionStorage.layout) state.settings.toolbarButtons = JSON.parse(sessionStorage.layout);
        return state;
      };
      const save = sultan.setSettings;
      sultan.setSettings = patch => {
        if (patch.toolbarButtons) sessionStorage.layout = JSON.stringify(patch.toolbarButtons);
        return save(patch);
      };
    });
    const ready = () => page.waitForSelector('.toolbar[data-layout-ready]');
    await page.goto(require('node:url').pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await ready();
    const order = () => page.$$eval('.toolbar button:not(#url-lock, #btn-downloads):not(.toolbar-off)', nodes => nodes.map(n => n.id));
    assert.deepEqual(await order(),ids);
    const custom = ['mp-title','btn-back','btn-translate','mp-play','btn-theater','btn-home'];
    for (const layout of [['btn-home','unknown'],['btn-home',1],['btn-home','btn-home'],[],custom]) {
      await page.evaluate(value => { sessionStorage.layout = JSON.stringify(value); },layout);
      await page.reload(); await ready();
      assert.deepEqual(await order(),valid(layout) ? layout : ids);
      if (!layout.length) assert(await page.evaluate(() => {
        const bar = document.querySelector('.toolbar');
        const rect = document.querySelector('#url').getBoundingClientRect();
        return rect.width > 100 && rect.right <= innerWidth && rect.left >= 0 && bar.scrollWidth <= bar.clientWidth &&
          [...bar.querySelectorAll('button:not(#url-lock, #btn-downloads)')].every(b => !b.getClientRects().length);
      }));
    }
    await page.evaluate(() => {
      const visible = id => !!document.getElementById(id).getClientRects().length;
      const source = current();
      source.view.getURL = () => 'https://example.org/';
      source.pageLang = 'en'; updateTranslateBtn();
      if (visible('btn-translate') || visible('mp-play')) throw Error('unexpected controls');
      source.pageLang = 'de'; updateTranslateBtn();
      if (!visible('btn-translate')) throw Error('translation missing');
      newTab();
      source.playing = true; scanMini();
      if (!visible('mp-title') || !visible('mp-play')) throw Error('missing media controls');
      const span = document.querySelector('#mp-title span');
      const size = () => document.querySelector('#url').getBoundingClientRect().width;
      const width = size();
      const title = 'Long title '.repeat(100);
      source.view.dispatchEvent(Object.assign(new Event('page-title-updated'), { title }));
      if (span.textContent !== title || span.scrollWidth <= span.clientWidth ||
          getComputedStyle(span).textOverflow !== 'ellipsis' || size() !== width) throw Error('title shift');
      source.playing = false; scanMini();
      if (visible('mp-play') || visible('mp-title')) throw Error('stale media');
    });
    assert.deepEqual(await order(),custom);
    const open = () => page.evaluate(() => toolbarEditor.open());
    const action = n => page.click('.toolbar-actions button:nth-child(' + n + ')');
    const drag = drop => page.evaluate(drop => {
      const [a,b,c] = document.querySelectorAll('.toolbar-options li');
      b.querySelector('button').click();
      const dataTransfer = new DataTransfer();
      const send = (node,type) => node.dispatchEvent(new DragEvent(type,{ dataTransfer, clientY:b.getBoundingClientRect().top + 1 }));
      send(c,'dragstart'); send(b,'dragover');
      if (drop) send(b,'drop');
      send(c,'dragend');
    },drop);
    await open(); await drag(false); await action(2);
    assert.deepEqual(await order(),custom);
    await open(); await drag(true); await action(3);
    await page.waitForSelector('#modal',{ hidden:true });
    await page.reload(); await ready();
    assert.deepEqual(await order(),[custom[2],custom[1],custom[0],...custom.slice(3)]);
    await open(); await action(1); await action(3);
    await page.waitForSelector('#modal',{ hidden:true });
    assert.deepEqual(await order(),ids);
    assert(await page.$('#miniplayer #mp-title'));
    assert(await page.$('#url-form #btn-translate'));
    // A pending write must keep keyboard navigation inside the dialog.
    const saveButton = '.toolbar-actions button:last-child';
    const focused = selector => page.$eval(selector, button => button === document.activeElement);
    await page.focus('#btn-home');
    await open();
    await page.evaluate(() => {
      const original = sultan.setSettings;
      window.attempts = 0;
      sultan.setSettings = () => new Promise((resolve, reject) => {
        window.attempts++;
        window.failWrite = () => {
          sultan.setSettings = original;
          reject(new Error('test write failed'));
        };
      });
    });
    await page.focus(saveButton);
    await page.keyboard.press('Enter');
    assert(await focused(saveButton), 'pending save keeps focus');
    assert.equal(await page.$eval(saveButton, b => b.getAttribute('aria-disabled')), 'true');
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => window.attempts), 1);
    await page.evaluate(() => window.failWrite());
    await page.waitForFunction(() => document.querySelector('.toolbar-options + .hint').textContent === 'Not available.');
    assert(await focused(saveButton), 'failed save leaves retry focused');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal', { hidden:true });
    assert(await focused('#btn-home'), 'unchanged opener receives focus');

    // Removing the menu opener must leave a reachable keyboard target.
    await page.evaluate(() => document.activeElement.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true })));
    await page.click('.toolbar-options [data-id="btn-home"] input');
    await page.focus(saveButton);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal', { hidden:true });
    assert(!(await order()).includes('btn-home'));
    assert(await focused('#url'), 'removed opener returns focus to the address field');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});
