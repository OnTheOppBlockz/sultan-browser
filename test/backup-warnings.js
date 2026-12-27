const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.join(__dirname, '..');
const ui = fs.readFileSync(path.join(root, 'ui-settings.js'), 'utf8');
test('backup and erase preview report a current count, not false zero or stale results', async () => {
  const calls = [];
  const ctx = vm.createContext({el: (_, o) => o, T: s => s, window: { sultan: {
    videosList: () => new Promise((resolve, reject) => calls.push({ resolve, reject }))
  }}});
  const section = ui.slice(ui.indexOf('  // The exclusions remain visible'), ui.indexOf('  // Encrypted backup'));
  vm.runInContext(section, ctx);
  const text = () => vm.runInContext('excludedBackup.textContent', ctx);
  assert.match(text(), /Private videos \(Not available\.\)/);
  const fresh = vm.runInContext('refreshBackupExclusions()', ctx);
  calls[1].resolve([{}, {}, {}]); await fresh;
  calls[0].resolve([{}]); await Promise.resolve();
  assert.match(text(), /Private videos \(3\)/);
  assert.match(text(), /Extensions.*History.*Cookies and sign-ins.*Downloads.*General settings/);
  assert.equal(text(), vm.runInContext('excludedWipe.textContent', ctx));
  const failed = vm.runInContext('refreshBackupExclusions()', ctx);
  calls[2].reject(new Error('unavailable')); await failed;
  assert.match(text(), /Private videos \(Not available\.\)/);
  const empty = vm.runInContext('refreshBackupExclusions()', ctx);
  calls[3].resolve([]); await empty;
  assert.match(text(), /Private videos \(0\)/);
  assert.match(ui, /pages\.lock\.append\(excludedBackup/);
  assert.match(ui, /pages\.lock\.append\(wipeNote, excludedWipe\)/);
  assert.match(ui, /await refreshBackupExclusions\(\);[\s\S]*?wipeArmed = true/);
});
test('all 55 language dictionaries cover the eight new texts and preserve arguments', () => {
  const keys = [
    "The backup is too large to restore.",
    "Restored: {new}. Already there: {same}. Kept your version: {different}. Did not fit: {full}. Invalid items: {invalid}.",
    "Not included in a backup:",
    "General settings",
    "Use the password you made the backup with. A recovery key cannot open a backup or restore erased data. Sync is not a backup.",
    "Erasing Sultan deletes your password and local browser data. It cannot be undone.",
    "Last successful sync: {time}",
    "Waiting for space: {count}"
  ];
  const english = fs.readFileSync(path.join(root, 'i18n-src/en.txt'), 'utf8').split('\n');
  for (const key of keys) assert.ok(english.includes(key), key);
  assert.equal(new Set(keys).size, 8);
  const args = s => (s.match(/\{\w+\}/g) || []).sort();
  for (const code of CODES) {
    const dict = code === 'en-US' ? Object.fromEntries(keys.map(k => [k,k])) : JSON.parse(fs.readFileSync(path.join(root, 'i18n', code + '.json')));
    const T = makeTranslator(dict);
    for (const k of keys) {
      assert.ok(dict[k], code + ': ' + k);
      assert.deepEqual(args(T(k)), args(k), code + ': ' + k);
    }
    assert.ok(T('Cookies and sign-ins (signs you out)').replace(/\s*[(（][^()（）]*[)）]$/, '').length);
  }
});
