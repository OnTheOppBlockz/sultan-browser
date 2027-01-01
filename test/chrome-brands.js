// The list of names a Chrome of this version sends: the same in every request, in pages and in sign-in windows. Run: node --test test/chrome-brands.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), test = require('node:test');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const header = new Function('CHROME_MAJOR', read('web-session.js').match(/function chromeBrandHeader[\s\S]*?\n}\n/)[0] + 'return chromeBrandHeader')('0');
const inPage = (file) => { const code = read(file).match(/const n = Number\(major\)[\s\S]*?const full = [^\n]*\n/)[0]; return new Function('major', code + 'return { brands, full }'); };
const text = (list) => list.map((b) => `"${b.brand}";v="${b.version}"`).join(', ');
test('what real Chrome versions sent', () => {
  assert.equal(header(false, '131'), '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"');
  assert.equal(header(false, '124'), '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"');
});
test('pages and sign-in windows say the same as the requests', () => {
  for (let v = 120; v < 260; v++) for (const file of ['guest-preload.js', 'signin-preload.js']) {
    const { brands, full } = inPage(file)(String(v));
    assert.equal(text(brands), header(false, String(v)), file + ' ' + v);
    assert.equal(text(full), header(true, String(v)), file + ' ' + v);
  }
});
