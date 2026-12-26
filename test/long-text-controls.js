'use strict';
// Source regression + real locale fixtures. Native layout/zoom still needs a
// renderer; this does not assert pixel widths or absence of clipped glyphs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.LONG_TEXT_ROOT || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const css = read('styles-panels.css'), themes=read('styles-themes.css'), settings=read('ui-settings.js');
assert.match(css,/\.drawer-head h2, \.card-head h2\s*\{[^}]*min-inline-size:\s*0;[^}]*overflow-wrap:\s*anywhere/);
assert.match(css,/\.drawer-head > button, \.card-head > button\s*\{\s*flex:\s*none/);
assert.match(css,/\n\.btn\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;[^}]*min-inline-size:\s*0;[^}]*max-inline-size:\s*100%/);
assert.match(css,/\.download-location\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/);
assert.match(css,/\.download-location \.row\s*\{[^}]*flex-wrap:\s*wrap/);
assert.match(themes,/#quick \.row > select\s*\{[^}]*inline-size:\s*100%;[^}]*max-width:\s*100%/);
assert.match(themes,/\.sync-actions > \.label\s*\{[^}]*flex:\s*1 0 100%/);
assert.match(settings,/newPwLabel = el\('label', \{[^}]*htmlFor: newPw.id,[^}]*textContent: 'New password \(at least 10 characters\)'/);
assert.match(settings,/oldPw, newPwLabel, newPw, newPw2/);
assert.match(settings,/className: 'row sync-actions'/);
const keys=['Sleep','Saved logins','Search saved logins','New password (at least 10 characters)','Full screen','Clear finished','Show sync code','Same as Windows','Reset to default'];
let fixtures=0;
for(const locale of ['de','fi','el','ta','ar']) {
  const dictionary=JSON.parse(read('i18n/'+locale+'.json'));
  for(const key of keys) {
    assert.equal(typeof dictionary[key],'string',locale+': '+key);
    assert.ok(dictionary[key].trim().length,locale+': '+key);
    fixtures++;
  }
}
console.log('PASS 10 source assertions and '+fixtures+' translated strings. Native layout at 100%/150% not measured.');
