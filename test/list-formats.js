// Lists of plain addresses and hosts files work like in uBlock, and stay fast: node test/list-formats.js
const assert = require('node:assert/strict');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const { clean } = require('../filter-lists');
for (const [line, want] of [['ads.example', '||ads.example^'], ['0.0.0.0 ads.example', '||ads.example^'], ['127.0.0.1\tADS.example # seen today', '||ads.example^'], ['::1 ads.example', '||ads.example^'],
  ['ads.example\r\nother.example', '||ads.example^\n||other.example^'], ['127.0.0.1 localhost.localdomain', ''],
  ...['example.com##.ad', 'example.com#@#.ad', '@@||a.example^', 'ad.js', 'banner.png', '/ads.js', '-ads.', '127.0.0.1 localhost', '0.0.0.0 0.0.0.0', '# a.example', '! a.example', 'a.example$script', 'a.example/x', ''].map((l) => [l, l])]) assert.equal(clean(line), want, JSON.stringify(line));
const many = Array.from({ length: 50000 }, (_, i) => `site${i}.ads${i % 97}.com`);
const engine = FiltersEngine.parse(clean(many.join('\n')));
const hit = (url) => engine.match(Request.fromRawDetails({ url, sourceUrl: 'https://news.example/', type: 'script' })).match;
assert(hit('https://site5.ads5.com/x.js') && hit('https://www.site5.ads5.com/') && !hit('https://ok.example/?to=site5.ads5.com') && !hit('https://my-site5.ads5.com.example/'));
const t = performance.now(); for (let i = 0; i < 2000; i++) hit(`https://cdn${i}.shop.com/a/${i}.js`);
const each = (performance.now() - t) / 2000; assert(each < 2, `a request takes ${each.toFixed(2)} ms`);
console.log(`PASS plain addresses and hosts files (${(each * 1000).toFixed(0)} µs a request with 50,000 of them)`);
;(async () => {
  const { readListWithIncludes, EXTRA } = require('../filter-lists');
  const root = EXTRA[0], parent = '! list\n||parent.example^\n';
  const lines = ['!#include one.txt', '!#include one.txt', '!#include ../escape.txt', '!#include %2e%2e/escape.txt', '!#include %2fescape.txt', '!#include https://other.example/x', '!#include /absolute.txt', '!#include sub/valid%20name.txt', '!#if env_mobile', '!#include mobile.txt', '!#else', '!#include desktop.txt', '!#endif', '!#if unknown', '!#include unknown.txt', '!#else', '!#include unknown-else.txt', '!#endif', '!#include bad.txt', '!#include partial.txt', '!#include redirect.txt'];
  const calls = [];
  const fetcher = async (target, options) => {
    calls.push(target);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert(options.signal);
    if (target.endsWith('/bad.txt')) return new Response('error', {status: 404});
    if (target.endsWith('/partial.txt')) return new Response('||partial.example^', {status: 206});
    if (target.endsWith('/redirect.txt')) return {redirected: true, url:'https://other.example/new', body:null};
    return new Response('||'+(target.endsWith('desktop.txt') ? 'desktop' : 'child')+'.example^\n!#include nested.txt\n!#if env_mobile\n||mobile.example^\n!#endif');
  };
  const out = await readListWithIncludes(new Response(parent+lines.join('\n')), root, fetcher);
  assert.deepEqual(calls.map(x=>x.split('/').at(-1)), ['one.txt','valid%20name.txt','desktop.txt','bad.txt','partial.txt','redirect.txt']);
  assert(out.includes('||parent.example^') && out.includes('||desktop.example^') && out.includes('||child.example^'));
  assert(!out.includes('||mobile.example^') && !out.includes('!#include nested.txt') && !out.includes('||partial.example^'));
  calls.length=0;
  assert.equal(await readListWithIncludes(new Response(parent+'!#include one.txt'), 'https://custom.example/list.txt', fetcher), parent+'!#include one.txt');
  assert.equal(calls.length, 0);
  await readListWithIncludes(new Response(parent+Array.from({length:15},(_,i)=>'!#include p'+i+'.txt').join('\n')), root, fetcher);
  assert.equal(calls.length,10);
  calls.length=0;
  assert.equal(await readListWithIncludes(new Response(parent+'!#if env_chromium\n!#include one.txt'),root,fetcher),parent+'!#if env_chromium\n!#include one.txt');
  assert.equal(calls.length,0);
  const huge=await readListWithIncludes(new Response(parent+'!#include huge.txt'),root,async()=>new Response('||x.example^\n'+'x'.repeat(16*1024*1024)));
  assert.equal(huge,parent+'!#include huge.txt');
  console.log('PASS bounded include loading: scope, traversal, redirects, failures, platform, depth, count and byte limits');
})().catch(err=>{console.error(err);process.exitCode=1});
