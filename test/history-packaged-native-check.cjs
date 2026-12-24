'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { assertHosted, packagePaths, packagedPage, exactRows, markers } = require('./history-packaged-native.cjs');
const hosted = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted',
  GITHUB_REF: 'refs/heads/verify/windows/astra7-history-packaged' };

test('only the exact disposable hosted Windows verification lane is accepted', () => {
  assert.doesNotThrow(() => assertHosted('win32', hosted));
  assert.throws(() => assertHosted('linux', hosted));
  for (const key of Object.keys(hosted)) {
    assert.throws(() => assertHosted('win32', { ...hosted, [key]: 'no' }));
    const missing = { ...hosted };
    delete missing[key];
    assert.throws(() => assertHosted('win32', missing));
  }
});
test('only the unpacked executable with its real app.asar is accepted', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'history-package-contract-'));
  try {
    const exe = path.join(temp, 'dist', 'win-unpacked', 'Sultan.exe');
    const asar = path.join(path.dirname(exe), 'resources', 'app.asar');
    fs.mkdirSync(path.dirname(asar), { recursive: true });
    fs.writeFileSync(exe, 'fixture');
    assert.throws(() => packagePaths(temp, exe));
    fs.writeFileSync(asar, 'fixture');
    assert.deepEqual(packagePaths(temp, exe), { exe: fs.realpathSync(exe), asar: fs.realpathSync(asar) });
    const outside = path.join(temp, 'Sultan.exe');
    fs.writeFileSync(outside, 'fixture');
    assert.throws(() => packagePaths(temp, outside));
    assert.throws(() => packagePaths(temp, 'Sultan.exe'));
    assert.throws(() => packagePaths(temp, undefined));
    assert(packagedPage(pathToFileURL(path.join(asar, 'index.html')).href, asar, 'index'));
    assert(!packagedPage(pathToFileURL(path.join(temp, 'index.html')).href, asar, 'index'));
    assert(!packagedPage(pathToFileURL(path.join(asar, 'index.html')).href, asar, 'lock'));
    assert(!packagedPage('https://fixture.invalid/index.html', asar, 'index'));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
test('partial, duplicate, reordered, failed, and extra evidence does not pass', () => {
  const rows = markers.map(name => ({ name, status: 'pass' }));
  assert.doesNotThrow(() => exactRows(rows));
  assert.throws(() => exactRows(rows.slice(1)));
  assert.throws(() => exactRows([rows[1], rows[0], ...rows.slice(2)]));
  assert.throws(() => exactRows([rows[0], ...rows.slice(0, -1)]));
  assert.throws(() => exactRows([...rows, rows[0]]));
  assert.throws(() => exactRows([{ ...rows[0], status: 'fail' }, ...rows.slice(1)]));
});
