'use strict';
// Which ad-block lists Sultan loads, and what you may add to them. No Electron in here.
const UBO = 'https://ublockorigin.github.io/uAssets/';
// uBlock's main lists only name their yearly parts ("!#include"), which the blocking engine doesn't follow: .min has them all inside
const CORE = [
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
  UBO + 'filters/filters.min.txt',
  UBO + 'filters/badware.min.txt',
  UBO + 'filters/privacy.min.txt',
  UBO + 'filters/unbreak.min.txt',
  UBO + 'filters/quick-fixes.min.txt',
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=1&mimetype=plaintext',
];
// If one of these can't be fetched, the rest still loads
const EXTRA = [
  'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt', // EasyList Cookie: hides cookie banners (Brave does this by default too)
  // Boxes over the page: newsletter sign-ups, "turn off your ad blocker", app adverts and more cookie banners
  UBO + 'filters/annoyances-cookies.txt',
  UBO + 'filters/annoyances-others.txt',
  UBO + 'thirdparties/easylist-newsletters.txt',
  UBO + 'thirdparties/easylist-annoyances.txt',
];
// The lists uBlock Origin offers for sites in these languages
const GH = 'https://raw.githubusercontent.com/', ADG = 'https://filters.adtidy.org/extension/ublock/filters/', EL = 'https://easylist-downloads.adblockplus.org/';
const REGIONS = [
  ['ar', EL + 'Liste_AR.txt'],
  ['bg', 'https://stanev.org/abp/adblock_bg.txt'],
  ['zh ug', ADG + '224.txt'],
  ['cs sk', GH + 'tomasko126/easylistczechandslovak/master/filters.txt'],
  ['de lb rm', 'https://easylist.to/easylistgermany/easylistgermany.txt'],
  ['et', 'https://ubo-et.lepik.io/list.txt'],
  ['fi', GH + 'finnish-easylist-addition/finnish-easylist-addition/gh-pages/Finland_adb.txt'],
  ['fr br oc', ADG + '16.txt'],
  ['el', 'https://www.void.gr/kargig/void-gr-filters.txt'],
  ['hr sr bs', GH + 'DandelionSprout/adfilt/master/SerboCroatianList.txt'],
  ['hu', 'https://cdn.jsdelivr.net/gh/hufilter/hufilter@gh-pages/hufilter-ublock.txt'],
  ['id ms', GH + 'ABPindo/indonesianadblockrules/master/subscriptions/abpindo.txt'],
  ['hi bn gu kn ml mr ta te pa ne si', EL + 'indianlist.txt'],
  // (PersianBlocker.txt itself only names these parts)
  ['fa ps tg', 'https://cdn.jsdelivr.net/gh/PersianBlocker/PersianBlocker@main/PersianBlockerAds.txt'],
  ['fa ps tg', 'https://cdn.jsdelivr.net/gh/PersianBlocker/PersianBlocker@main/PersianBlockerTrackers.txt'],
  ['is', GH + 'brave/adblock-lists/master/custom/is.txt'],
  ['he', GH + 'easylist/EasyListHebrew/master/EasyListHebrew.txt'],
  ['it', EL + 'easylistitaly.txt'],
  ['ja', ADG + '7.txt'],
  ['ko', 'https://cdn.jsdelivr.net/npm/@filteringdev/filterslists-ko@latest/dist/filterslist-uBlockOrigin-classic.txt'],
  ['lt', 'https://cdn.jsdelivr.net/gh/EasyList-Lithuania/easylist_lithuania@master/easylistlithuania.txt'],
  ['lv', GH + 'Latvian-List/adblock-latvian/master/lists/latvian-list.txt'],
  ['mk', GH + 'DeepSpaceHarbor/Macedonian-adBlock-Filters/master/Filters'],
  ['nl af fy', ADG + '8.txt'],
  ['nb nn no da', GH + 'DandelionSprout/adfilt/master/NorwegianList.txt'],
  ['pl', GH + 'MajkiIT/polish-ads-filter/master/polish-adblock-filters/adblock.txt'],
  ['ro', GH + 'tcptomato/ROad-Block/master/road-block-filters-light.txt'],
  ['ru be kk uz', 'https://cdn.jsdelivr.net/gh/dimisa-RUAdList/RUAdListCDN@main/lists/ruadlist.ubo.min.txt'],
  ['es ca eu gl', EL + 'easylistspanish.txt'],
  ['es pt ca eu gl', ADG + '9.txt'],
  ['sl', GH + 'betterwebleon/slovenian-list/master/filters.txt'],
  ['sq', GH + 'AnXh3L0/blocklist/master/albanian-easylist-addition/Albania.txt'],
  ['sv', GH + 'lassekongo83/Frellwits-filter-lists/swefilter/swefilter.min.txt'],
  ['th', GH + 'easylist-thailand/easylist-thailand/master/subscription/easylist-thailand.txt'],
  ['tr', ADG + '13.txt'],
  ['uk', ADG + '23.txt'],
  ['vi', GH + 'abpvn/abpvn/master/filter/abpvn_ublock.txt'],
];
const MAX_LISTS = 20, MAX_RULES = 5000;

// Languages as Windows and Sultan name them ("de-AT", "zh-CN") -> the lists for them
function regional(languages) {
  const want = new Set(languages.map((l) => String(l || '').toLowerCase().split(/[-_]/)[0]));
  return REGIONS.filter(([codes]) => codes.split(' ').some((c) => want.has(c))).map(([, url]) => url);
}
const linesOf = (text) => [...new Set(String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];
// Your own list addresses: https only, so nobody on the way can slip rules in
function addresses(text) {
  return linesOf(Array.isArray(text) ? text.join('\n') : text).filter((l) => {
    try { const u = new URL(l); return u.protocol === 'https:' && !u.username && l.length <= 2048; } catch { return false; }
  }).slice(0, MAX_LISTS);
}
const rules = (text) => linesOf(clean(Array.isArray(text) ? text.join('\n') : text || '')).filter((l) => l.length <= 2000).slice(0, MAX_RULES);
// A web page (an error, a sign-in, a wrong address) is not a list
const looksLikeList = (text) => !!String(text).trim() && !/^\s*(<!doctype|<html|<\?xml|<head)/i.test(text);
// Conditions the blocking engine doesn't know. It misreads some of these rules ("only from this server address") as "block nearly everything"
const UNKNOWN = /[$,]~?(?:ipaddress|header|requestheader|responseheader|method|top|cname|strict[13]p|permissions|urlskip|uritransform|reason)(?:=|,|$)/;
// uBlock Origin lets only its own lists use its strongest scripts (they can click, set any cookie and rewrite a page). So does Sultan.
const STRONG = /#\+js\(\s*(?:trusted-|rpnt|replace-node-text)/i;
// A line that is only an address ("ads.example", or "0.0.0.0 ads.example" as in hosts files) means that whole site, as in
// uBlock. The engine would look for the bare words in every address instead: wrong hits, and 0.1 s for each request.
const HOSTS = /^(?:(?:0\.0\.0\.0|127\.0\.0\.1|::1?)[ \t]+)?((?:[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9])(?:[ \t]+#.*|[ \t]*)$/i;
const LOCAL = /(?:^|\.)(?:localdomain|local|localhost)$/i, FILE = /\.(?:js|css|php|aspx?|jsp|cgi|html?|png|jpe?g|gif|svg|webp|swf|mp[34]|json|xml|txt)$/i; // "ad.js" is a file
const wholeSite = (line) => { const m = HOSTS.exec(line); return m && !FILE.test(m[1]) ? (LOCAL.test(m[1]) ? '' : '||' + m[1].toLowerCase() + '^') : line; };
const clean = (text, url = '') => String(text).split(/\r?\n/).map(wholeSite)
  .filter((l) => (/#@?#|#@?\$?\?#/.test(l) ? url.startsWith(UBO) || !STRONG.test(l) : !UNKNOWN.test(l.trimEnd()))).join('\n');

module.exports = { clean, wholeSite, CORE, EXTRA, regional, addresses, rules, looksLikeList };
