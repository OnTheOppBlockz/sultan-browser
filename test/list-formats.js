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
