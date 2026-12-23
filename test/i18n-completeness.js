// node test/i18n-completeness.js after node tools/i18n-build.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CODES, makeTranslator } = require('../i18n-core');
const read = file => fs.readFileSync(path.resolve(__dirname, '../i18n-src', file + '.txt'), 'utf8');
const english = read('en').trimEnd().split('\n').map(s => s.replace(/\\n/g, '\n').replace(/\\\\/g, '\\'));
const additions = english.slice(785, 804);
const retired = new Set([63,100,138,139,140,330,331,333,423,464,465,523]);
const captions = ['Private by default', 'Pick any colour',
  'Swaps to a harmless-looking document and mutes sound. Press it again to come back.'];
const removed = ['Click the logo at the top left for everything in one place.',
  'Sharper panels, menus and cards, closer to Opera GX.', 'GX Control',
  'In Chrome, Edge, Opera GX or Brave: Settings > Passwords > Export passwords. Then pick that file here.'];
function run(languages = CODES) {
  assert.equal(new Set(CODES).size, 55);
  assert.equal(new Set(additions).size, 19);
  const root = path.resolve(__dirname, '..');
  const renderer = fs.readdirSync(root).filter(name => /^renderer(?:-.*)?\.js$/.test(name)).map(name => fs.readFileSync(path.join(root, name), 'utf8')).join('\n');
  for (const old of removed) {
    assert(!english.includes(old), old);
    for (const name of fs.readdirSync(root).filter(name => /\.(js|html)$/.test(name))) {
      const file = fs.readFileSync(path.join(root, name), 'utf8');
      for (const quote of ["'", '"', '`']) {
        assert(!file.includes(quote + old + quote), name + ' still uses ' + old);
      }
      assert(!file.includes('>' + old + '<'), name + ' still shows ' + old);
    }
  }
  for (const caption of captions) assert(renderer.includes("T('" + caption + "')"), caption);

  for (const lang of languages) {
    const source = lang === 'en-US';
    const dict = source ? Object.fromEntries(english.map(s => [s,s])) : require('../i18n/' + lang + '.json');
    const numbers = source ? english.map((_, i) => i + 1) :
      read(lang).split('\n').filter(line => /^\d+\|.*\S/.test(line)).map(line => Number(line.split('|')[0]));
    assert.deepEqual(numbers.filter(n => n >= 786 && n <= 804).sort((a,b) => a-b),
      Array.from({length:19}, (_, i) => 786 + i), lang);
    assert.deepEqual(new Set(Object.keys(dict)), new Set(numbers.map(n => english[n - 1])), lang);
    const translate = makeTranslator(dict);
    for (const [i, key] of english.entries()) {
      // UK English is an overlay. Retired entries were intentionally skipped in later locales.
      if (!retired.has(i + 1) && (lang !== 'en-GB' || additions.includes(key))) {
        assert(dict[key]?.trim(), lang + ' missing line ' + (i + 1));
      }
      const text = translate(key);
      for (const brand of ['Sultan','Google','Widevine','Netflix']) {
        if (key.includes(brand)) assert(text.includes(brand), lang + ' line ' + (i + 1) + ' lost ' + brand);
      }
    }
    for (const caption of captions) {
      assert(english.includes(caption));
      assert.equal(translate(caption), dict[caption] || caption, lang);
    }
    console.log(lang, Object.keys(dict).length, 'entries, 19 additions');
  }
}
module.exports = run;
if (require.main === module) run();
