// Node: verify the actual dialog builder with a minimal DOM stand-in.
// Chromium: node test/print-accessibility.js <Chromium path>
// Simulated shell services only; no real pages, print jobs or files.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { options, margins } = require('../print-options');
const { makeTranslator, LANGUAGES, CODES } = require('../i18n-core');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'renderer-page-tools.js'), 'utf8');
const dict = lang => lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');

// This intentionally executes the real renderer function, not a copy of
// the validator/presentation logic. Keyboard and CSS need Chromium below.
function fixture(lang, url) {
  const T = makeTranslator(dict(lang));
  const body = node('div');
  let active;
  const calls = [];
  function node(tag, props = {}, ...children) {
    const attrs = new Map(), classes = new Set((props.className || '').split(/\s+/));
    return {
      tag, value: tag === 'select' ? 'default' : '', style:{}, disabled:false,
      isConnected:true, ...props, children,
      append(...items) { this.children.push(...items); },
      focus() { active = this; },
      setAttribute(name, val) { attrs.set(name, String(val)); },
      getAttribute(name) { return attrs.get(name) ?? null; },
      classList: { toggle(name, on) { on ? classes.add(name) : classes.delete(name); } },
    };
  }
  const view = {getWebContentsId:() => 1, addEventListener(){}, removeEventListener(){}};
  const tab = {view};
  const modalEl = {hidden:true};
  const sandbox = {
    T, bossOn:false, mode:'real', current:() => tab, safeUrl:() => url, modalEl,
    document:{querySelector:() => null}, el:node, SultanPrint:{options,margins},
    openModal(title, build) { modalEl.hidden = false; build(body); },
    closeModal() { modalEl.hidden = true; },
    window:{sultan:{print:async (...args) => { calls.push(['print', ...args]); return true; },
      exportPage:async (...args) => { calls.push(['export', ...args]); return null; }}},
    toast(){}, modalCleanup:null,
  };
  vm.runInNewContext(source.slice(source.indexOf('function printPage()'), source.indexOf('async function toggleReader()')) + '\nprintPage();', sandbox);
  const all = n => [n, ...n.children.flatMap(all)];
  const elements = all(body);
  return {T,calls,body,modalEl,active, find:id => elements.find(n => n.id === id),
    query:fn => elements.find(fn)};
}

async function nodeChecks() {
  for (const lang of CODES) {
    const f = fixture(lang, 'https://example.test/fixture');
    const pages = f.find('print-pages'), error = f.find('print-error');
    const submit = f.query(n => n.type === 'submit'), pdf = f.find('save-pdf'), html = f.find('save-html');
    assert.equal(f.active, pages);
    assert(error, 'Missing accessible page range error');
    assert.equal(error.getAttribute('role'), 'status');
    assert.equal(pages.getAttribute('aria-invalid'), 'false');
    assert(pages.getAttribute('aria-describedby').split(' ').includes(error.id));
    assert.equal(error.textContent, '');
    for (const value of ['2-1','٠','1,']) {
      pages.value = value; pages.oninput();
      assert.equal(pages.getAttribute('aria-invalid'), 'true');
      assert(error.textContent.includes(f.T('Try again')));
      assert.equal(submit.disabled, true);
      assert.equal(pdf.disabled, true);
      assert.equal(html.disabled, false);
    }
    await f.query(n => n.tag === 'form').onsubmit({preventDefault(){}});
    assert.equal(f.calls.length, 0, 'Invalid print must not submit');
    pages.value = '٣،۱-۲，４'; pages.oninput();
    assert.equal(error.textContent, '');
    assert.equal(pages.getAttribute('aria-invalid'), 'false');
    assert.equal(submit.disabled, false);
    assert.equal(pdf.disabled, false);
    const local = fixture(lang, 'file:///local/start.html');
    assert.equal(local.find('save-pdf'), undefined);
    assert.equal(local.find('save-html'), undefined);
  }
  console.log('PASS print dialog state (VM; ' + CODES.length + ' languages)');
}

// Puppeteer models modifier state with down/up, not combined key names.
async function keyWithModifier(keyboard, modifier, key) {
  await keyboard.down(modifier);
  try { await keyboard.press(key); }
  finally { await keyboard.up(modifier); }
}

async function keyboardContract() {
  const calls = [];
  const keyboard = Object.fromEntries(['down', 'press', 'up'].map(method => [method, async key => calls.push([method, key])]));
  await keyWithModifier(keyboard, 'Shift', 'Tab');
  await keyWithModifier(keyboard, 'Control', 'a');
  assert.deepEqual(calls, [['down','Shift'],['press','Tab'],['up','Shift'],['down','Control'],['press','a'],['up','Control']]);
  keyboard.press = async () => { throw Error('Synthetic key failure'); };
  await assert.rejects(() => keyWithModifier(keyboard, 'Shift', 'Tab'), /Synthetic key failure/);
  assert.deepEqual(calls.slice(-2), [['down','Shift'],['up','Shift']]);
  console.log('PASS print keyboard modifier contract');
}

async function capturePrintViews(browser, lang, viewport, inspect, setup = () => {}) {
  const { installUIStubs } = require('./appearance');
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const active = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
  const press = async (key, expected) => {
    if (key === 'Shift+Tab') await keyWithModifier(page.keyboard, 'Shift', 'Tab');
    else await page.keyboard.press(key);
    assert.equal(await active(), expected, lang + ': ' + key);
  };
  const bounds = async () => {
    assert(await page.$eval('#modal .card', card => card.scrollWidth <= card.clientWidth + 1), lang + ' print card horizontal overflow');
    assert(await page.$eval('#print-form', form => form.scrollWidth <= form.clientWidth + 1), lang + ' print form horizontal overflow');
  };
  const focusVisible = async () => {
    assert(await page.evaluate(() => {
      const node = document.activeElement, css = getComputedStyle(node);
      return node.matches(':focus-visible') && parseFloat(css.outlineWidth) >= 2 && css.outlineStyle !== 'none';
    }), lang + ' missing visible keyboard focus');
  };
  const open = async web => {
    await page.evaluate(web => {
      current().view.getURL = () => web ? 'https://example.test/fixture' : 'file:///local/start.html';
      document.querySelector('#url').focus();
      testEvents.onHotkey('print');
    }, web);
    await page.waitForSelector('#print-pages', { visible:true });
    assert.equal(await active(), 'print-pages');
    await bounds();
    assert.equal(Boolean(await page.$('#save-pdf')), web);
    assert.equal(Boolean(await page.$('#save-html')), web);
  };
  const T = makeTranslator(dict(lang));
  try {
    await page.setViewport(viewport);
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang, dict(lang), LANGUAGES);
    await setup(page);
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    for (const theme of ['dark','light']) {
      await page.click('#btn-settings');
      await page.select('#look-shellTheme', theme);
      await page.keyboard.press('Escape');
      await open(true);
      await press('Tab','print-margin');
      await focusVisible();
      await press('Tab','print-submit');
      await press('Tab','save-pdf');
      await press('Tab','save-html');
      await press('Tab','print-cancel');
      await press('Tab','modal-close');
      await press('Tab','print-pages');
      await press('Shift+Tab','modal-close');
      await press('Shift+Tab','print-cancel');
      await press('Escape','url');
      // Enter from the actual menu; Escape should return to its trigger.
      await page.focus('#crest');
      await page.keyboard.press('Enter');
      let foundPrint = false;
      const count = (await page.$$('#gxmenu button')).length;
      for (let i = 0; i < count; i++) {
        if (await page.evaluate(() => document.activeElement.querySelector('kbd')?.textContent === 'Ctrl+P')) {
          foundPrint = true;
          break;
        }
        await page.keyboard.press('ArrowDown');
      }
      assert(foundPrint, 'Print menu item not keyboard-reachable');
      await page.keyboard.press('Enter');
      assert.equal(await active(), 'print-pages');
      await press('Escape','crest');
      await open(true);
      await page.keyboard.type('2-1');
      assert.equal(await page.$eval('#print-pages', e => e.getAttribute('aria-invalid')), 'true');
      assert.equal(await page.$eval('#print-error', e => e.getAttribute('role')), 'status');
      assert((await page.$eval('#print-error', e => e.textContent)).includes(T('Try again')));
      await press('Tab','print-margin');
      await press('Tab','save-html');
      await focusVisible();
      await bounds();
      await inspect(page, 'print-invalid-' + theme);
      await page.focus('#print-pages');
      await keyWithModifier(page.keyboard, 'Control', 'a');
      await page.keyboard.press('Backspace');
      // Deliberately test Arabic-Indic, Persian, full-width and ASCII input.
      await page.type('#print-pages', '٣،۱-۲，４');
      assert.equal(await page.$eval('#print-pages', e => e.getAttribute('aria-invalid')), 'false');
      assert.equal(await page.$eval('#print-error', e => e.textContent), '');
      assert.equal(await page.$eval('#print-submit', b => b.disabled), false);
      assert.equal(await page.$eval('#save-pdf', b => b.disabled), false);
      assert.equal(await page.$eval('#print-pages', e => getComputedStyle(e).direction), 'ltr');
      await press('Tab','print-margin');
      await focusVisible();
      await inspect(page, 'print-web-' + theme);
      await press('Escape','url');
      await open(false);
      await press('Tab','print-margin');
      await press('Tab','print-submit');
      await press('Tab','print-cancel');
      await focusVisible();
      await inspect(page, 'print-local-' + theme);
      await press('Escape','url');
    }
    // A reduced CSS viewport with DPR 2 models 200% reflow, not native OS zoom.
    await page.setViewport({width:430,height:260,deviceScaleFactor:2});
    await open(true);
    await page.keyboard.type('5-2');
    const session = await page.createCDPSession();
    await session.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
    assert(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
    assert(await page.$eval('#print-submit', b => b.disabled && getComputedStyle(b).borderStyle === 'solid' && Number(getComputedStyle(b).opacity) === 1));
    assert(await page.$eval('#save-pdf', b => b.disabled && getComputedStyle(b).borderStyle === 'solid'));
    await press('Tab','print-margin');
    await press('Tab','save-html');
    await focusVisible();
    await bounds();
    await press('Escape','url');
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
}

module.exports = { capturePrintViews, nodeChecks };
if (require.main === module) (async () => {
  await nodeChecks();
  await keyboardContract();
  if (!process.argv[2]) return;
  const {setup,settle} = require('./visual-regression');
  const browser = await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
  try {
    for (const lang of ['en-US','de','ar']) {
      await capturePrintViews(browser,lang,{width:860,height:520},async page => settle(page),setup);
      console.log('PASS print accessibility Chromium',lang);
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
