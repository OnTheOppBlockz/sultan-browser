'use strict';
// Regression cases for the fused cleaning pass and popup option fast path.
const assert = require('node:assert/strict');
const test = require('node:test');
const { clean, CORE } = require('../filter-lists');
const { parse } = require('../popup-ads');

test('clean retains transform order, trust and platform selection', () => {
  const input = [
    '! fixture', '!#if env_chromium', '0.0.0.0 ads.example',
    'site.example#?#div:-abp-contains(Advert)', 'site.example#@?#div:-abp-has(> .ad)',
    'site.example##a[title=":contains(fake)"]', 'site.example##div:contains(/ad/)',
    '||reject.example^$header=x ', 'site.example##+js(trusted-set-constant, x, true)',
    '!#else', '||other-platform.example^', '!#endif', 'local.localhost',
    'site.example##.banner', '||kept.example^$script',
  ].join('\r\n');
  const expected = [
    '! fixture', '||ads.example^', 'site.example##div:has-text(Advert)', 'site.example#@#div:has(> .ad)',
    'site.example##a[title=":contains(fake)"]', 'site.example##div:contains(/ad/)',
    'site.example##+js(trusted-set-constant, x, true)', '',
    'site.example##.banner', '||kept.example^$script',
  ].join('\n');
  assert.equal(clean(input, CORE.find(url => url.includes('uAssets'))), expected);
  const external = clean(input, 'https://other.example/filters.txt');
  assert.ok(external.includes('!#if env_chromium'));
  assert.ok(external.includes('||other-platform.example^'));
  assert.ok(!external.includes('trusted-set-constant'));
  assert.ok(!external.includes('$header='));
});

test('popup prefilter checks complete tokens, case, whitespace and last dollar', () => {
  const input = [
    '||pop.example^$ POPUP , third-party', '||under.example^$\tPoPuNdEr\u00a0',
    '||all.example^$ALL', '@@||ok.example^$ popup ',
    '||target.example^$popup,to=target.example', '||source.example^$popunder,domain=shop.example',
    '||reject.example^$notpopup', '||reject2.example^$popupx',
    '||reject3.example^$domain=all', '||reject4.example^$~popup',
    '||reject5.example^$popup$script', '||reject6.example^$script,popup,header=x',
    '||reject7.example^$all,', '||reject8.example^$script, popup=1',
    'site.example##a[data-x="$popup"]', '! ||comment.example^$popup',
  ].join('\n');
  const out = parse([input]);
  assert.deepEqual(out.block, ['under.example', 'all.example']);
  assert.deepEqual(out.allow, ['ok.example']);
  assert.deepEqual(out.third, ['pop.example']);
  assert.deepEqual(out.more, ['||source.example^$subdocument,domain=shop.example']);
  assert.deepEqual(out.any, []);
  assert.deepEqual(out.destinations, [{ rule: '||target.example^$subdocument', include: ['target.example'], exclude: [], site: false }]);
});
