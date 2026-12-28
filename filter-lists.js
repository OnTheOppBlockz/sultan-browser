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
// Incomplete option lists can turn a partially typed condition into a broader rule.
// Leave cosmetic selectors, comments and regular expressions alone.
const rules = (text) => linesOf(clean(Array.isArray(text) ? text.join('\n') : text || '')).filter((l) =>
  l.length <= 2000 && (/^[!\[]|##|#@#/.test(l) || !/\$([\w~-]+,)*$/.test(l))).slice(0, MAX_RULES);

const MAX_BYTES = 16 * 1024 * 1024, MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024;
function ruleCount(text, firstOnly = false) {
  if (typeof text !== 'string') return 0;
  let count = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[!\[]/.test(line) || /^#(?:\s|$)/.test(line)) continue;
    if (!count && /^[<{]/.test(line)) return 0;
    count++;
    if (firstOnly) break;
  }
  return count;
}
const looksLikeList = text => ruleCount(text, true) > 0;
const freshAge = (age, max) => Number.isFinite(age) && age >= 0 && age <= max;
const countSource = text => typeof text === 'string' && Buffer.byteLength(text) <= MAX_BYTES ? ruleCount(text) : 0;

// Keep complete last-good texts independently of the current engine. The
// caller only persists this snapshot after a successful combined build.
function chooseSources({ lists, texts, previous = '', previousUrls = null, hasSaved = false, must = [] }) {
  let past = [];
  if (typeof previous === 'string' && Buffer.byteLength(previous) <= MAX_SNAPSHOT_BYTES) try {
    const parsed = JSON.parse(previous);
    if (Array.isArray(parsed)) past = parsed;
  } catch {}
  const old = new Map(), incoming = new Map(texts.map(t => [t[0], t]));
  for (const item of past) if (Array.isArray(item) && typeof item[0] === 'string') {
    const count = countSource(item[1]);
    if (count) old.set(item[0], { text: item[1], count });
  }
  const chosen = [], snapshot = [], required = new Set(must), wantedBefore = Array.isArray(previousUrls) ? new Set(previousUrls) : null;
  let incomplete = 0, bytes = 2; // JSON brackets
  for (const url of new Set(lists)) {
    const before = old.get(url), candidate = incoming.get(url), text = candidate?.[1];
    const count = countSource(text), complete = count && candidate[2] !== false &&
      (!before || count >= before.count * 0.6); // a sudden major loss is not an update yet
    const accepted = complete ? text : before?.text;
    if (!complete) incomplete++;
    if (accepted !== undefined) {
      chosen.push([url, accepted]);
      const row = JSON.stringify([url, accepted]), size = Buffer.byteLength(row) + (snapshot.length ? 1 : 0);
      if (bytes + size <= MAX_SNAPSHOT_BYTES) { snapshot.push(row); bytes += size; }
    } else {
      // Until an existing aggregate has a source snapshot, never replace it
      // with a known incomplete version of a list it previously contained.
      if ((hasSaved && (!wantedBefore || wantedBefore.has(url))) || (!count && required.has(url))) throw new Error('List refresh incomplete');
      if (count) chosen.push([url, text]); // first run: useful parent even if an optional part was missing
    }
  }
  return { texts: chosen, sourceSnapshot: '[' + snapshot.join(',') + ']', incomplete };
}

// Enforce the limit on the decoded response as well as a declared length.
// A partial or failed core list must leave the previous engine in use.
async function readList(response, maxBytes = MAX_BYTES, onBytes = () => {}) {
  const length = response.headers.get('content-length'), encoding = response.headers.get('content-encoding');
  if (!response.ok || response.status === 206 || Number(length) > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error('incomplete list or size limit');
  }
  if (!response.body) throw new Error('empty list');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      onBytes(value.byteLength);
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('list size limit');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally { reader.releaseLock(); }
  if (length !== null && /^\d+$/.test(length) && (!encoding || encoding.toLowerCase() === 'identity') && bytes !== Number(length)) throw new Error('incomplete list');
  if (!looksLikeList(text)) throw new Error('not a list');
  return text;
}

// The desktop Chromium engine does not apply uAssets preprocessor directives.
// Resolve simple platform conditions before both network and popup parsing.
const environment = new Map([
  ['env_chromium', true], ['env_firefox', false], ['env_safari', false], ['env_mobile', false],
  ['env_mv3', false], ['ext_ubol', false], ['ext_devbuild', false], ['cap_html_filtering', false], ['cap_ipaddress', false],
]);
function desktopRules(lines) {
  const stack = [];
  let active = true;
  const kept = [];
  for (const line of lines) {
    if (!line.startsWith('!#')) { if (active) kept.push(line); continue; }
    const token = line.trim();
    if (token.startsWith('!#if ')) {
      const name = token.slice(5).trim(), key = name.replace(/^!/, '');
      const match = environment.has(key) ? environment.get(key) !== name.startsWith('!') : null;
      stack.push({ parent: active, match });
      active = active && match !== false;
    } else if (token === '!#else' && stack.length) {
      const { parent, match } = stack.at(-1);
      active = parent && match !== true;
    } else if (token === '!#endif' && stack.length) active = stack.pop().parent;
    else if (active) kept.push(line);
  }
  if (stack.length) return lines; // a condition without its end: one broken list must not stop all the others from updating
  return kept;
}

// Includes are available only for Sultan's configured lists, not user-supplied
// addresses. Unknown platform conditions never activate an additional part.
function knownDesktop(lines) {
  const stack = [], active = [];
  let on = true;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('!#if ')) {
      const term = line.slice(5).trim(), key = term.replace(/^!/, '');
      const match = environment.has(key) ? environment.get(key) !== term.startsWith('!') : null;
      stack.push({ parent: on, match, elseSeen: false });
      on = on && match === true;
    } else if (line === '!#else') {
      const x = stack.at(-1);
      if (!x || x.elseSeen) return null;
      x.elseSeen = true; on = x.parent && x.match === false;
    } else if (line === '!#endif') {
      const x = stack.pop(); if (!x) return null; on = x.parent;
    } else if (on) active.push(raw);
  }
  return stack.length ? null : active;
}
const builtin = new Set([...CORE, ...EXTRA, ...REGIONS.map(([, url]) => url)]);
function partAddress(parent, name) {
  // Literal path relative to the list's directory: no host, absolute path,
  // query, fragment, credentials or encoded traversal.
  try {
    const decoded = decodeURIComponent(name);
    if (!/^[a-z0-9._% /-]+$/i.test(name) || !/^[a-z0-9._ /-]+$/i.test(decoded) ||
        /%2f|%5c/i.test(name) || decoded.split('/').some(s => !s || s === '.' || s === '..')) return null;
    const base = new URL(parent), target = new URL(name, base);
    if (base.protocol !== 'https:' || target.origin !== base.origin || target.username || target.password ||
        !target.pathname.startsWith(base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1))) return null;
    return target.href;
  } catch { return null; }
}
async function readListWithIncludes(response, url, fetchPart, onIncomplete = () => {}) {
  const text = await readList(response);
  if (!builtin.has(url) || typeof fetchPart !== 'function') return text;
  const lines = text.split(/\r?\n/), active = knownDesktop(lines);
  if (!active) { onIncomplete(); return text; } // malformed or ambiguous structure
  // Only a known active, relative include may add rules. Parent text is left
  // unchanged. Read at most ten distinct parts, no recursive fetches, no redirect.
  const seen = new Set(), parts = [];
  let bytes = Buffer.byteLength(text);
  const signal = AbortSignal.timeout(20000);
  for (const line of active) {
    const match = /^!#include[ \t]+([^\s]+)[ \t]*$/.exec(line.trim());
    if (!match) continue;
    const target = partAddress(url, match[1]);
    if (!target || target === url || seen.has(target)) continue;
    if (seen.size >= 10) break; // intentionally bounded
    if (bytes >= MAX_BYTES || signal.aborted) { onIncomplete(); break; }
    seen.add(target);
    try {
      const res = await fetchPart(target, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal });
      if (res.redirected || (res.url && res.url !== target)) { await res.body?.cancel().catch(() => {}); onIncomplete(); continue; }
      const child = await readList(res, MAX_BYTES - bytes, n => { bytes += n; });
      if (bytes >= MAX_BYTES) { onIncomplete(); break; }
      const selected = knownDesktop(child.split(/\r?\n/));
      if (!selected) { onIncomplete(); continue; }
      const part = selected.filter(l => !l.trim().startsWith('!#include')).join('\n');
      parts.push(part);
    } catch { onIncomplete(); /* an unavailable optional part must not discard the parent */ }
  }
  const combined = [text, ...parts].join('\n');
  if (Buffer.byteLength(combined) <= MAX_BYTES) return combined;
  onIncomplete(); return text;
}

// Conditions the blocking engine doesn't know. It misreads some of these rules ("only from this server address") as "block nearly everything"
const UNKNOWN = /[$,]~?(?:ipaddress|header|requestheader|responseheader|method|top|cname|strict[13]p|permissions|urlskip|uritransform|reason)(?:=|,|$)/;
// uBlock Origin lets only its own lists use its strongest scripts (they can click, set any cookie and rewrite a page). So does Sultan.
const STRONG = /#\+js\(\s*(?:trusted-|rpnt|replace-node-text)/i;
// A line that is only an address ("ads.example", or "0.0.0.0 ads.example" as in hosts files) means that whole site, as in
// uBlock. The engine would look for the bare words in every address instead: wrong hits, and 0.1 s for each request.
const HOSTS = /^(?:(?:0\.0\.0\.0|127\.0\.0\.1|::1?)[ \t]+)?((?:[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9])(?:[ \t]+#.*|[ \t]*)$/i;
const LOCAL = /(?:^|\.)(?:localdomain|local|localhost)$/i, FILE = /\.(?:js|css|php|aspx?|jsp|cgi|html?|png|jpe?g|gif|svg|webp|swf|mp[34]|json|xml|txt)$/i; // "ad.js" is a file
const wholeSite = (line) => { const m = HOSTS.exec(line); return m && !FILE.test(m[1]) ? (LOCAL.test(m[1]) ? '' : '||' + m[1].toLowerCase() + '^') : line; };
// Adblock Plus writes its extended hiding rules with "#?#". The engine knows them as ordinary ones and would misread this as an address
const plainHiding = (line) => (line[0] !== '!' ? line.replace(/^([^#/]*)#(@?)\?#(?=\S)/, '$1#$2#') : line);
// ABP and AdGuard name a few hiding operators differently. Translate only scoped
// cosmetic selectors where the engine's equivalent has the same meaning.
// In particular, textContent is trimmed by Ghostery: regexes, quoted/escaped
// arguments and edge whitespace need separate semantics checks, not a rename.
// Attribute values, scriptlets, injection markers and unknown functions are untouched.
function hidingAliases(line) {
  if (!/:(?:-abp-has|-abp-contains|contains)\(/.test(line)) return line;
  const m = /^([^#\/\s]+)#(@?)#(.+)$/.exec(line);
  if (!m || !/^(?:~?[a-z0-9.-]+)(?:,~?[a-z0-9.-]+)*$/i.test(m[1]) || !m[1].split(',').some(h => !h.startsWith('~'))) return line;
  const selector = m[3];
  if (selector.length > 4096 || /^(?:\^|\+js\(|\/\/)/.test(selector) || selector.includes('/*')) return line;
  let pos = 0;
  // A quoted CSS attribute may contain text that looks like a pseudo-class.
  function attribute() {
    const start = pos++;
    let quote = '';
    while (pos < selector.length) {
      const c = selector[pos++];
      if (c === '\\') { if (pos === selector.length) return null; pos++; }
      else if (quote) { if (c === quote) quote = ''; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === ']') return selector.slice(start, pos);
    }
    return null;
  }
  // Restrict :has to one relative selector with no nested :has (native CSS
  // disallows the latter). Do not reinterpret a selector list as OR.
  function walk(depth = 0, inHas = false) {
    if (depth > 16) return null;
    let out = '';
    while (pos < selector.length) {
      const c = selector[pos];
      if (c === ')') { if (!depth) return null; pos++; return out; }
      if (c === '[') { const a = attribute(); if (a === null) return null; out += a; continue; }
      if (c === '\\') { if (pos + 1 >= selector.length) return null; out += selector.slice(pos, pos + 2); pos += 2; continue; }
      if (selector.startsWith('::', pos) || c === ',' || c === '(' || c === '"' || c === "'" || c === ']' || c === '{' || c === '}') return null;
      const fn = c === ':' && /^:([-a-z]+)\(/i.exec(selector.slice(pos));
      if (!fn) { out += c; pos++; continue; }
      const name = fn[1]; pos += fn[0].length;
      if (name === 'contains' || name === '-abp-contains' || name === 'has-text') {
        const end = selector.indexOf(')', pos);
        if (end < 0) return null;
        const text = selector.slice(pos, end);
        if (!text || text !== text.trim() || /[\/"'\\(),]/.test(text)) return null;
        out += ':has-text(' + text + ')'; pos = end + 1;
      } else if (name === 'has' || name === '-abp-has' || name === 'not') {
        const has = name !== 'not';
        if (inHas && has) return null;
        const inner = walk(depth + 1, inHas || has);
        if (inner === null || !inner.trim()) return null;
        out += ':' + (has ? 'has' : 'not') + '(' + inner + ')';
      } else {
        // Leave other functional syntax to its original parser.
        return null;
      }
    }
    return depth ? null : out;
  }
  const translated = walk();
  return translated === null ? line : m[1] + '#' + m[2] + '#' + translated;
}
const clean = (text, url = '') => {
  const lines = String(text).split(/\r?\n/);
  const trusted = url.startsWith(UBO), selected = CORE.includes(url) && trusted ? desktopRules(lines) : lines;
  const kept = [];
  for (let line of selected) {
    // Preserve the same transformations and their order without allocating a full
    // intermediate list for each pass. Most lines need no cosmetic normalization.
    if (line.includes('?#')) line = plainHiding(line);
    if (line.includes(':-abp-') || line.includes(':contains(')) line = hidingAliases(line);
    line = wholeSite(line);
    if (/#@?#|#@?\$?\?#/.test(line) ? trusted || !STRONG.test(line) : !UNKNOWN.test(line.trimEnd())) kept.push(line);
  }
  return kept.join('\n');
};

module.exports = { readList, readListWithIncludes, chooseSources, freshAge, MAX_SNAPSHOT_BYTES, clean, wholeSite, CORE, EXTRA, regional, addresses, rules, looksLikeList };
