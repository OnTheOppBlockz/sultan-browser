// node --test test/extension-rules.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { build, decide, urlPattern } = require('../extension-rules');
const site = (u) => new URL(u).hostname.split('.').slice(-2).join('.');
const same = (a, b) => site(a) === site(b);
const run = (rules, r) => decide([build(rules)], { type: 'script', method: 'GET', from: 'https://page.test/', page: 'https://page.test/', tab: 1, ...r }, same, 'chrome-extension://x');
const rule = (type, condition, more = {}) => ({ id: 1, action: { type, ...more.action }, condition, priority: more.priority });

test('address patterns follow Chrome\'s rules', () => {
  const cases = [['||ads.test^', 'https://x.ads.test/a', true], ['||ads.test^', 'https://bads.test/', false], ['||ads.test^', 'https://ads.test.evil.test/', false], ['||ads.test', 'https://ads.test:8080/', true],
    ['|https://a', 'https://a.test/', true], ['|https://a', 'http://x.test/?https://a', false], ['.js|', 'https://a.test/x.js', true], ['.js|', 'https://a.test/x.js?1', false],
    ['/ad*/x.gif', 'https://a.test/adverts/x.gif', true], ['a.c', 'https://abc.test/', false], ['^ad^', 'https://a.test/ad/1', true], ['*foo*', 'https://a.test/xfoox', true], ['a+b(c)', 'https://t.test/a+b(c)', true]];
  for (const [filter, url, want] of cases) {
    assert.equal(urlPattern(filter, false).test(url), want, filter + ' ' + url);
    assert.equal(!!run([rule('block', { urlFilter: filter })], { url }), want, 'indexed ' + filter + ' ' + url);
  }
});
test('conditions narrow a rule', () => {
  const url = 'https://ads.test/x';
  assert.ok(run([rule('block', { requestDomains: ['ads.test'] })], { url: 'https://sub.ads.test/' }));
  assert.equal(run([rule('block', { requestDomains: ['ads.test'], excludedRequestDomains: ['sub.ads.test'] })], { url: 'https://sub.ads.test/' }), null);
  assert.equal(run([rule('block', { urlFilter: 'ads', resourceTypes: ['image'] })], { url }), null);
  assert.equal(run([rule('block', { urlFilter: 'x', domainType: 'firstParty' })], { url }), null);
  assert.ok(run([rule('block', { urlFilter: 'x', domainType: 'thirdParty', initiatorDomains: ['page.test'] })], { url }));
  assert.equal(run([rule('block', { urlFilter: 'x', excludedInitiatorDomains: ['page.test'] })], { url }), null);
  assert.equal(run([rule('block', { urlFilter: 'x', requestMethods: ['post'] })], { url }), null);
  assert.equal(run([rule('block', { urlFilter: 'x', tabIds: [2] })], { url }), null);
  assert.equal(run([rule('block', { urlFilter: 'ads' })], { url, type: 'mainFrame' }), null, 'pages themselves only when asked for');
  assert.equal(run([rule('block', { regexFilter: '(' })], { url }), null, 'a broken rule does nothing');
});
test('priority, exceptions and whole pages', () => {
  const url = 'https://ads.test/x', block = rule('block', { urlFilter: '||ads.test^' });
  assert.equal(run([block, rule('allow', { urlFilter: '/x' })], { url }), null);
  assert.ok(run([rule('block', { urlFilter: '||ads.test^' }, { priority: 2 }), rule('allow', { urlFilter: '/x' })], { url }));
  assert.equal(run([block, rule('allowAllRequests', { requestDomains: ['page.test'], resourceTypes: ['main_frame'] }, { priority: 9 })], { url }), null);
});
test('redirects', () => {
  const to = (redirect, url, condition = { urlFilter: '||a.test^' }) => (run([rule('redirect', condition, { action: { redirect } })], { url }) || {}).redirectURL;
  assert.equal(to({ transform: { queryTransform: { removeParams: ['utm_source'] } } }, 'https://a.test/?q=1&utm_source=z'), 'https://a.test/?q=1');
  assert.equal(to({ transform: { queryTransform: { removeParams: ['utm_source'] } } }, 'https://a.test/?q=1'), undefined, 'no endless redirect');
  assert.equal(to({ extensionPath: '/noop.js' }, 'https://a.test/x.js'), 'chrome-extension://x/noop.js');
  assert.equal(to({ regexSubstitution: 'https://b.test/\\1' }, 'https://a.test/42', { regexFilter: '^https://a\\.test/(\\d+)$' }), 'https://b.test/42');
  assert.equal(to({ url: 'javascript:1' }, 'https://a.test/x'), undefined);
  assert.equal(run([rule('upgradeScheme', { urlFilter: '||a.test^' })], { url: 'http://a.test/' }).redirectURL, 'https://a.test/');
});
