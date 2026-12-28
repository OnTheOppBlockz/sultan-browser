// A backup somebody else made must not let a website use the camera or switch protection off. Run: node --test test/backup-foreign-sites.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../backup-sync.js'), 'utf8'), at = source.indexOf('function siteChoices(v) {');
const siteChoices = new Function(source.slice(at, source.indexOf('\n}', at) + 2) + '; return siteChoices;')();
test('permissions and paused protection stay behind, looks and refusals come along', () => {
  assert.deepEqual(siteChoices({ rate: 1.5, volume: 0.4, zoom: 1.25, forget: true, noBlock: true, outOk: true, adultOk: true, anything: { deep: 1 }, perms: { camera: 'allow', microphone: 'allow', geolocation: 'block' },
    hide: ['.banner', 'x{} body{background:url(//a.test)}', 5], reader: { theme: 'dark', size: 20, more: { a: 1 } } }),
  { rate: 1.5, volume: 0.4, zoom: 1.25, forget: true, hide: ['.banner'], perms: { geolocation: 'block' }, reader: { theme: 'dark', size: 20 } });
});
test('nothing useful, nothing kept', () => {
  for (const v of [null, 5, 'x', [], {}, { noBlock: true }, { perms: { camera: 'allow' } }, { rate: 99, zoom: '2', hide: 'x' }]) assert.equal(siteChoices(v), null);
});
