// Lists of plain addresses and hosts files work like in uBlock, and stay fast: node test/list-formats.js
const assert = require('node:assert/strict');
const { FiltersEngine, Request, CosmeticFilter } = require('@ghostery/adblocker');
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

// Real filter-list syntax samples (2026-12-27); upstream URLs are named for reproducibility.
const aliases = [
  // -abp-has
  // https://ublockorigin.github.io/uAssets/filters/unbreak.min.txt
  ["filecrypt.co#@#form > .protection.online ul > li:not(.buttons):-abp-has(> div:not(.circle_captcha))", "filecrypt.co#@#form > .protection.online ul > li:not(.buttons):has(> div:not(.circle_captcha))"],
  // https://raw.githubusercontent.com/tomasko126/easylistczechandslovak/master/filters.txt
  ["alza.cz,alza.sk##.browsingitem:-abp-has(.sponsoredcommodity)", "alza.cz,alza.sk##.browsingitem:has(.sponsoredcommodity)"],
  ["csfd.cz##.widget-group-2 li:-abp-has(div.ad-pmg)", "csfd.cz##.widget-group-2 li:has(div.ad-pmg)"],
  ["enigmaplus.cz,epochaplus.cz##div:-abp-has(>a[class^=\"glightbox\"])", "enigmaplus.cz,epochaplus.cz##div:has(>a[class^=\"glightbox\"])"],
  ["konzolista.cz##.v-card--link:-abp-has(.ad)", "konzolista.cz##.v-card--link:has(.ad)"],
  ["lupa.cz,root.cz##div.article--content:-abp-has(div.design-advert)", "lupa.cz,root.cz##div.article--content:has(div.design-advert)"],
  ["motorkari.cz##div:-abp-has(> a[href*=\"?act=detail&f=8\"])", "motorkari.cz##div:has(> a[href*=\"?act=detail&f=8\"])"],
  ["msmt.cz##.bcc:-abp-has(.banners)", "msmt.cz##.bcc:has(.banners)"],
  ["sauto.cz##div[class*=\"sds-\"]:-abp-has(>div[class^=\"car-insurance_\"])", "sauto.cz##div[class*=\"sds-\"]:has(>div[class^=\"car-insurance_\"])"],
  ["sauto.cz##ul:-abp-has(.c-item) > :not(.c-item)", "sauto.cz##ul:has(.c-item) > :not(.c-item)"],
  // -abp-contains
  // https://raw.githubusercontent.com/tomasko126/easylistczechandslovak/master/filters.txt
  ["doktorka.cz##.block-imageblock:-abp-contains(Reklama)", "doktorka.cz##.block-imageblock:has-text(Reklama)"],
  ["enigmaplus.cz,epochaplus.cz##span:-abp-contains(reklama)", "enigmaplus.cz,epochaplus.cz##span:has-text(reklama)"],
  // https://cdn.jsdelivr.net/gh/hufilter/hufilter@gh-pages/hufilter-ublock.txt
  ["kepernyoido.hu##div:has(> a > img):has(> small:-abp-contains(Hirdetés))", "kepernyoido.hu##div:has(> a > img):has(> small:has-text(Hirdetés))"],
  ["aranyoldalak.hu##p:has(span:-abp-contains(hirdetés) ~ a img)", "aranyoldalak.hu##p:has(span:has-text(hirdetés) ~ a img)"],
  ["szegeder.hu##div:has(> div > span:-abp-contains(Hirdetés))", "szegeder.hu##div:has(> div > span:has-text(Hirdetés))"],
  ["mandiner.hu##.sub-text:-abp-contains(Hirdetés)", "mandiner.hu##.sub-text:has-text(Hirdetés)"],
  // https://easylist-downloads.adblockplus.org/indianlist.txt
  ["mithilajanjankiaawaj.com##em:-abp-contains(ADVERTISEMENT)", "mithilajanjankiaawaj.com##em:has-text(ADVERTISEMENT)"],
  ["ajkermathbaria.com##div:has(> p:-abp-contains(Advertisement))", "ajkermathbaria.com##div:has(> p:has-text(Advertisement))"],
  ["bangla.24livenewspaper.com##.advertisement:-abp-contains(advertisement)", "bangla.24livenewspaper.com##.advertisement:has-text(advertisement)"],
  ["bangla.newsnextbd.com##.custom-container > .row > div:-abp-contains(ADvaterices)", "bangla.newsnextbd.com##.custom-container > .row > div:has-text(ADvaterices)"],
  // contains
  // https://filters.adtidy.org/extension/ublock/filters/224.txt
  ["vpstop.cn##.sidebar > div.uk-card:contains(赞助商家)", "vpstop.cn##.sidebar > div.uk-card:has-text(赞助商家)"],
  ["supertaste.tvbs.com.tw##.sidebar > span:contains(人氣點閱榜)", "supertaste.tvbs.com.tw##.sidebar > span:has-text(人氣點閱榜)"],
  ["w4gv.4rzxy.net##.show-text4:contains(AD)", "w4gv.4rzxy.net##.show-text4:has-text(AD)"],
  ["news.qq.com###content-right div[class]:has(> h1:contains(热门应用))", "news.qq.com###content-right div[class]:has(> h1:has-text(热门应用))"],
  ["sixyin.com##.widget_custom_html:has(> h3:contains(赞助))", "sixyin.com##.widget_custom_html:has(> h3:has-text(赞助))"],
  ["mydrivers.com##.newslist > li:has(> span:contains(广 告))", "mydrivers.com##.newslist > li:has(> span:has-text(广 告))"],
  ["elle.com.hk##article > div.block-default:has(> div.content-wrapper p > span:contains(Cosmart))", "elle.com.hk##article > div.block-default:has(> div.content-wrapper p > span:has-text(Cosmart))"],
  ["423down.com##.excerpt > li:has(.info .cat a[rel$=\"tag\"]):contains(产品推荐)", "423down.com##.excerpt > li:has(.info .cat a[rel$=\"tag\"]):has-text(产品推荐)"],
  ["mydrivers.com##div[class^=\"news_info\"] > ul.newslist > li:has(> span:contains(广告))", "mydrivers.com##div[class^=\"news_info\"] > ul.newslist > li:has(> span:has-text(广告))"],
  ["douyin.com###douyin-right-container > div[class] > div[class]:has(> ul[class] > li[class] > a[href][target=\"_blank\"] + div:contains(广告))", "douyin.com###douyin-right-container > div[class] > div[class]:has(> ul[class] > li[class] > a[href][target=\"_blank\"] + div:has-text(广告))"],
];
for (const [source, expected] of aliases) {
  assert.equal(CosmeticFilter.parse(source), null, source);
  assert.equal(clean(source), expected, source);
  assert.ok(CosmeticFilter.parse(expected), expected);
  assert.equal(clean(expected), expected, expected);
}

// These are not cosmetic aliases with the same matching semantics.
for (const rule of [
  'a.test##.ad:-abp-properties(*display:block*)',
  'a.test##.ad:-abp-contains(/^\\s+Sponsored/)',
  'a.test##.ad:contains(/Sponsored/im)',
  'a.test##.ad:contains("Sponsored")',
  'a.test##.ad:contains( Sponsored )',
  'a.test##div:-abp-has(.a,.b)',
  'a.test##div:-abp-has(.a:-abp-has(.b))',
  'a.test##[title=":contains(Sponsored)"]',
  'a.test##.ad:xpath(//div[contains(text(),"Sponsored")])',
  'a.test#$#.ad:contains(Sponsored) { color: red }',
  'a.test##+js(set-constant, foo, :contains(Sponsored))',
  '||a.test/:contains(Sponsored)^',
  '! a.test##.ad:contains(Sponsored)',
  'a.test##' + ':not('.repeat(40) + '.ad:contains(Sponsored)' + ')'.repeat(40),
]) assert.equal(clean(rule), rule, rule);
assert.equal(clean('a.test#?#.ad:-abp-contains(Sponsored)'), 'a.test##.ad:has-text(Sponsored)');
assert.equal(clean('a.test#@?#.ad:-abp-contains(Sponsored)'), 'a.test#@#.ad:has-text(Sponsored)');
assert.equal(clean('a.test##[title=":contains(keep)"]:contains(Ad)'), 'a.test##[title=":contains(keep)"]:has-text(Ad)');
console.log('PASS 30 real alias parser pairs, 14 untouched negative controls and 3 delimiter/literal cases');
// The engine really emits the converted extended rule only on its scoped host,
// respects the matching alias exception, and matches case-sensitive literal text.
const { matches } = require('@ghostery/adblocker-extended-selectors');
const cosmetic = FiltersEngine.parse(clean('a.test,b.test##.promo:contains(Sponsored)\nb.test#@#.promo:-abp-contains(Sponsored)'), { loadExtendedSelectors: true });
function extendedFor(host) {
  return cosmetic.getCosmeticsFilters({ url: 'https://' + host, hostname: host, domain: host, classes: ['promo'], getExtendedRules: true }).extended;
}
assert.equal(extendedFor('a.test').length, 1);
assert.equal(extendedFor('b.test').length, 0);
assert.equal(extendedFor('c.test').length, 0);
const ast = extendedFor('a.test')[0].ast;
for (const [words, want] of [['Sponsored', true], ['  Sponsored post  ', true], ['sponsored', false], ['A review', false]]) {
  assert.equal(matches({ textContent: words, matches: s => s === '.promo' }, ast), want);
}
console.log('PASS actual extended selector scope, exception, literal text and case controls');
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
