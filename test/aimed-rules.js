// Rules that look at where a request goes, how it is sent and which page is open. node --test test/aimed-rules.js
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { parse, matcher, misread } = require('../aimed-rules'), { clean } = require('../filter-lists');
const make = (lines, { trusted = true, scam = false, known, spared } = {}) => matcher(parse([[lines, trusted, scam]], known), spared);
const ask = (m, url, more) => m.look({ url, source: 'https://films.test/', top: 'https://films.test/', type: 'script', method: 'GET', ...more });

test('to= is where the request goes, not the page it comes from', () => {
  const m = make(['/^https:\\/\\/[a-z]{7,}\\.[a-z]{3,4}\\/[a-z0-9]{8}\\.js$/$script,3p,match-case,to=club|sbs|~good.club']);
  assert(ask(m, 'https://abcdefghi.club/ab12cd34.js') && ask(m, 'https://abcdefghi.sbs/ab12cd34.js'));
  for (const fine of ['https://abcdefghi.com/ab12cd34.js', 'https://good.club/ab12cd34.js', 'https://notclub.test/ab12cd34.js']) assert(!ask(m, fine), fine);
  assert(!ask(m, 'https://abcdefghi.club/ab12cd34.js', { type: 'image' }) && !ask(m, 'https://abcdefghi.club/ab12cd34.js', { source: 'https://abcdefghi.club/' }));
  assert(!ask(m, 'https://abcdefghi.com/ab12cd34.js', { source: 'https://page.club/', top: 'https://page.club/' }));
});
test('how it is sent, the open page, and exactly the same address', () => {
  const m = make(['/ad/*$xhr,3p,method=post', '/x/*.js$script,3p,top=films.*|~films.org', '/own.js$script,1p,strict1p']);
  assert(ask(m, 'https://a.test/ad/1', { type: 'xmlhttprequest', method: 'POST' }) && !ask(m, 'https://a.test/ad/1', { type: 'xmlhttprequest' }));
  assert(ask(m, 'https://a.test/x/1.js') && !ask(m, 'https://a.test/x/1.js', { top: 'https://news.test/' }) && !ask(m, 'https://a.test/x/1.js', { top: 'https://films.org/' }));
  assert(ask(m, 'https://films.test/own.js') && !ask(m, 'https://cdn.films.test/own.js'));
});
test('copies of well-known sites are stopped as pages, only by trusted lists', () => {
  const rule = ['/^https:\\/\\/telegram-[a-z]{2}\\.[a-z]{2,3}\\//$doc,to=~com|~org|~telegram.org'];
  assert.equal(make(rule, { scam: true }).page('https://telegram-ab.xyz/login'), 'scam'); assert.equal(make(rule).page('https://telegram-ab.xyz/'), 'ad');
  assert.equal(make(rule, { scam: true }).page('https://telegram.org/'), ''); assert.equal(make(rule, { trusted: false }).page('https://telegram-ab.xyz/'), '');
  assert(!ask(make(rule), 'https://telegram-ab.xyz/a.js'), 'a page rule says nothing about files');
});
test('exceptions win, and what cannot be checked is left out', () => {
  const m = make(['/ad.js$script,to=com', '@@/ad.js$script,to=good.com']);
  assert(ask(m, 'https://bad.com/ad.js') && !ask(m, 'https://good.com/ad.js'));
  assert(!ask(make(['/ad.js$script,to=com'], { spared: () => true }), 'https://bad.com/ad.js'));
  for (const no of ['/a.js$script,to=com,header=x:y', '/a.js$script,to=com,ipaddress=1.2.3.4', '/a.js$to=/re/', '*$script,to=com', '*$script,to=com,redirect=noopjs', 'site.test##.ad:has-text($to=com)']) assert.equal(parse([[[no], true, false]]).length, 0, no);
  assert.equal(parse([[['/ad.js$script,from=a.test,to=~b.test'], true, false]], () => true).length, 0, 'the engine does this one itself');
});
test('the engine never gets a rule it would misread, and the others get here', () => {
  assert(misread('/a.js$script,to=com') && misread('/a.js$to=~x.com|net,3p') && !misread('/a.js$script,to=~a.com|~b.com') && !misread('a.test##.x[data-to="$to=com"]'));
  const left = []; clean('/a.js$script,method=post\n/b.js$script', '', left); assert.deepEqual(left, ['/a.js$script,method=post']);
});
test('tracking tags go, the rest of the address stays letter for letter', () => {
  const { untagged } = require('../url-skip'), { FiltersEngine, Request } = require('@ghostery/adblocker');
  const e = FiltersEngine.parse('$removeparam=tag\n||shop.test^$removeparam=from\n||copy.test^$doc');
  const ask = (url) => e.match(Request.fromRawDetails({ url: url.split('#')[0], sourceUrl: url, type: 'main_frame' })), go = (url) => untagged(url, ask(url).rewrite?.url);
  assert.equal(go('https://shop.test/p?tag=1&sig=a%2Fb%3D+c&from=x&y#top'), 'https://shop.test/p?sig=a%2Fb%3D+c&y#top'); assert.equal(go('https://a.test/?tag=1'), 'https://a.test/');
  for (const same of ['https://a.test/?tagged=1&b=%20', 'https://a.test/?from=x', 'https://a.test/', 'https://a.test/#?tag=1']) assert.equal(go(same), '', same);
  assert(ask('https://copy.test/x').match && !ask('https://shop.test/').match, 'rules for whole pages answer for whole pages');
});
