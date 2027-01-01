const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const src = ['ui-settings', 'ui-settings-guide', 'ui-settings-refresh'].map((f) => fs.readFileSync(require('node:path').join(__dirname, '../' + f + '.js'), 'utf8')).join('\n');
const tour = src.slice(src.indexOf('function openTour()'),src.indexOf('function prettyKey'));
test('real and decoy reopening paths resolve to existing About Help', () => {
  assert.equal((tour.match(/Settings > About > Help\./g)||[]).length,1);
  assert.match(src,/pages\.about\.append\(el\('div', \{ className: 'section-title', textContent: 'Help'/);
});
test('recovery distinguishes lost data from password and retains the native action', () => {
  assert.match(tour,/Resets a forgotten password, not lost data\. It is not a backup/);
  assert.match(tour,/recoverySet \? 'Recovery key: done' : 'Create recovery key'/);
  assert.match(tour,/revealSetting\(title\)/);
});
test('update copy is conditional and exit is the same close action', () => {
  assert.match(tour,/If automatic updates are on in an installed copy, restart when an update is ready/);
  assert.match(tour,/textContent: T\('Start browsing'\)/);
  assert.match(tour,/go\.addEventListener\('click', closeModal\)/);
});
test('decorative SVG and existing real-only import guard', () => {
  assert.match(tour,/aria-hidden="true" focusable="false"/);
  assert.match(tour,/if \(mode === 'real'\) \{[\s\S]*?importBookmarks\('file'\)/);
  assert.match(tour,/window\.sultan\.loginsImport\(\)/);
});
