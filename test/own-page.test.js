'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const ownPage = require('../own-page');
const at = (f) => pathToFileURL(path.join(__dirname, '..', f)).href;
test('own pages are known, however the address is written', () => {
  assert.equal(ownPage(at('index.html')), 'index.html'); assert.equal(ownPage(at('error.html') + '?x=1#y'), 'error.html');
  assert.equal(ownPage(at('index.html').replace('index', '%69ndex')), 'index.html');
});
test('nothing else is', () => {
  for (const u of ['', null, 'https://a.test/index.html', 'file://server' + at('index.html').slice(7), at('../other/index.html'), at('x').replace(/x$/, '%2e%2e/index.html'), 'data:text/html,index.html', at('index.html') .replace('file:', 'filesystem:file:')]) assert.equal(ownPage(u), '', String(u));
});
