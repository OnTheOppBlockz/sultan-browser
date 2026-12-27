'use strict';
// The pop-up rules of the filter lists: which new tabs and windows are ads. No Electron in here.
// Whole sites ("||ads.example^$popup", "$all") are looked up directly. All the others (parts of an address, patterns for ad
// networks that move to a new address every day, "every pop-up on this site") go through the blocking engine: it doesn't
// know pop-ups, so they are handed to it as rules for frames, which have the same two sides, who opens and what is opened.
const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
const KEEP = /^(?:~?third-party|~?3p|~?first-party|~?1p|match-case|important|(?:domain|from)=.+)$/;
// Kinds of request a rule names next to pop-ups: they say nothing about the pop-up
const OTHER = /^(?:popup|popunder|all|doc|document|frame|subdocument|script|image|xhr|xmlhttprequest|css|stylesheet|media|other|ping|websocket|font|object|inline-script|reason=.*)$/;

function parse(texts) {
  const block = new Set(), allow = new Set(), third = new Set(), more = new Set(), any = new Set();
  for (const text of texts) {
    for (let line of String(text).split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === '!' || line[0] === '[' || /#@?[?$^]*#/.test(line)) continue;
      const at = line.lastIndexOf('$');
      if (at < 0) continue;
      const opts = line.slice(at + 1).split(',').map((o) => o.trim()), names = opts.map((o) => o.toLowerCase());
      if (!names.some((o) => o === 'popup' || o === 'popunder' || o === 'all')) continue;
      const except = line.startsWith('@@'), address = line.slice(except ? 2 : 0, at);
      if (!opts.every((o, i) => KEEP.test(names[i]) || OTHER.test(names[i]))) continue; // a condition that can't be checked here
      const kept = opts.filter((_, i) => KEEP.test(names[i])), site = (/^\|\|([^/^$*|]+)\^?\|?$/.exec(address) || [])[1];
      if (site && HOST.test(site.toLowerCase()) && kept.every((o) => /^(third-party|3p)$/i.test(o))) {
        (except ? allow : kept.length ? third : block).add(site.toLowerCase());
        continue;
      }
      const where = kept.some((o) => /^(domain|from)=[^~]/i.test(o));
      const every = !address || /^(?:\*|\|?https?:?(?:\/\/)?\*?)$/.test(address);
      if (every && !where) continue; // "every pop-up everywhere" is no list rule
      (every && !except ? any : more).add((except ? '@@' : '') + (address || '*') + '$' + ['subdocument', ...kept].join(','));
    }
  }
  for (const h of block) third.delete(h);
  return { block: [...block], allow: [...allow], third: [...third], more: [...more], any: [...any] };
}

const has = (set, host) => {
  for (let h = host; h; h = h.slice(h.indexOf('.') + 1)) { if (set.has(h)) return true; if (!h.includes('.')) break; }
  return false;
};
// kind(address, opener): 'listed' (an ad address), 'site' (a site on which every pop-up is an ad) or ''
function matcher(rules, sameSite) {
  const { FiltersEngine, Request } = require('@ghostery/adblocker');
  const set = (k) => new Set(rules[k] || []), block = set('block'), allow = set('allow'), third = set('third');
  const engine = (list) => (list && list.length ? FiltersEngine.parse(list.join('\n'), { loadCosmeticFilters: false }) : null);
  const more = engine(rules.more), any = engine([...(rules.any || []), ...(rules.more || []).filter((l) => l.startsWith('@@'))]);
  const hit = (e, url, opener) => !!e && e.match(Request.fromRawDetails({ type: 'sub_frame', url, sourceUrl: opener || url }));
  return (url, opener) => {
    let host;
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return ''; host = u.hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
    if (has(allow, host)) return '';
    if (has(block, host) || (has(third, host) && !sameSite(opener || '', url))) return 'listed';
    if (hit(more, url, opener).match) return 'listed';
    return hit(any, url, opener).match && !sameSite(opener || '', url) ? 'site' : '';
  };
}
module.exports = { parse, matcher };
