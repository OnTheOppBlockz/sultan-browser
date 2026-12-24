// node --test test/default-browser.js     (the registry part runs on Windows only)
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { entries, register, linkIn } = require('../default-browser');

test('only web addresses are taken from a start command', () => {
  assert.equal(linkIn(['Sultan.exe', '--', 'https://a.test/x?y=1']), 'https://a.test/x?y=1');
  assert.equal(linkIn(['Sultan.exe', '--allow-file-access', 'HTTP://A.test']), 'http://a.test/');
  for (const bad of [['Sultan.exe'], ['https://exe.test'], ['Sultan.exe', '--', 'file:///C:/x'], ['Sultan.exe', '--url=https://a.test'], ['Sultan.exe', 'https://']]) assert.equal(linkIn(bad), '');
});
test('links are handed over after "--", so they can\'t carry options', () => {
  assert.ok(entries('C:\\Sultan.exe').some((e) => e[2] === '"C:\\Sultan.exe" -- "%1"'));
});
test('Windows gets every entry', { skip: process.platform !== 'win32' }, async () => {
  const exe = 'C:\\Program Files\\Sultan Test\\Sultan.exe';
  await register(exe);
  try {
    for (const [key, name, value] of entries(exe)) assert.ok(execFileSync('reg', ['query', key, ...(name ? ['/v', name] : ['/ve'])]).toString().includes(value), key + ' ' + name);
  } finally {
    for (const args of [['HKCU\\Software\\Classes\\SultanHTML'], ['HKCU\\Software\\Clients\\StartMenuInternet\\Sultan'], ['HKCU\\Software\\RegisteredApplications', '/v', 'Sultan']]) execFileSync('reg', ['delete', ...args, '/f']);
  }
});
