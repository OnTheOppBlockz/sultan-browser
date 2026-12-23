// Node-only test of the actual Settings search controller with a minimal synthetic DOM.
// Real renderer/keyboard layout coverage is provided by settings-layout.js and settings-recovery.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { makeTranslator } = require('../i18n-core');
const source = fs.readFileSync(require.resolve('../settings-layout'), 'utf8');

class FixtureElement extends EventTarget {
  constructor(tag, props = {}, children = []) {
    super();
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = new Map();
    this.classes = new Set((props.className || '').split(/\s+/).filter(Boolean));
    this.classList = { add: value => this.classes.add(value), remove: value => this.classes.delete(value), contains: value => this.classes.has(value) };
    this.value = '';
    this.scrollTop = 0;
    this.offsetHeight = 0;
    this.hidden = false;
    this.ownText = '';
    Object.assign(this, props);
    this.append(...children);
  }
  append(...children) { this.children.push(...children); }
  get textContent() { return this.ownText + this.children.map(node => node.textContent).join(''); }
  set textContent(value) { this.ownText = value; this.children = []; }
  get firstElementChild() { return this.children[0]; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  querySelectorAll(selector) {
    const matches = node => {
      if (selector === '[aria-current]') return node.attributes.has('aria-current');
      if (selector === 'input[placeholder]') return node.tag === 'input' && node.placeholder;
      if (selector.startsWith('.')) return node.classes.has(selector.slice(1));
      throw Error('Unsupported fixture selector: ' + selector);
    };
    const all = [];
    const visit = node => { for (const child of node.children) { if (matches(child)) all.push(child); visit(child); } };
    visit(this);
    return all;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
function fixture(lang) {
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  const el = (tag, props, ...children) => new FixtureElement(tag, props, children);
  const root = el('div', {});
  const context = { el, T: makeTranslator(dict), settings: {}, SULTAN_LANG: lang, modalCleanup: null, requestAnimationFrame() {} };
  const layout = vm.runInNewContext(source + '\nsettingsLayout;', context)(root);
  for (const [id, page] of Object.entries(layout.pages)) {
    if (id === 'shortcuts') page.filterShortcuts = query => query ? 0 : 1;
    else page.append(el('div', { className: 'row', textContent: 'Fixture row' }));
  }
  layout.finish();
  const field = root.querySelector('.settings-filter');
  return {
    query(value, composing = false) {
      field.value = value;
      const event = new Event('input');
      Object.defineProperty(event, 'isComposing', { value: composing });
      field.dispatchEvent(event);
    },
    commit: () => field.dispatchEvent(new Event('compositionend')),
    start: () => field.dispatchEvent(new Event('compositionstart')),
    enterWhileComposing() {
      let prevented = false;
      field.onkeydown({ key: 'Enter', target: field, isComposing: false, preventDefault() { prevented = true; } });
      return prevented;
    },
    active: () => root.querySelector('[aria-current]')?.dataset.category || '',
    title: id => layout.pages[id].firstElementChild.textContent,
  };
}
for (const lang of ['en-US', 'de', 'tr', 'ar', 'he', 'ja']) {
  const ui = fixture(lang);
  const target = ui.title('downloads').toLocaleLowerCase(lang);
  ui.query(target);
  assert.equal(ui.active(), 'downloads', `${lang}: download category case-insensitive search: ${target}`);
  ui.query('zz-not-present');
  assert.equal(ui.active(), '');
  ui.query('');
  assert.equal(ui.active(), 'look');
  ui.start();
  ui.query(target, true);
  assert.equal(ui.active(), 'look', 'IME pre-edit does not filter');
  ui.query(target, false);
  assert.equal(ui.active(), 'look', 'an unflagged input during active composition is still pre-edit');
  assert.equal(ui.enterWhileComposing(), false, 'unflagged Enter must not steal focus during composition');
  ui.commit();
  assert.equal(ui.active(), 'downloads', 'committed text filters');
  console.log('PASS locale-aware Settings search and IME', lang);
}
