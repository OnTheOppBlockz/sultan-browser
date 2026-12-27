'use strict';
// The pop-up rules of the filter lists: which new tabs and windows are ads. No Electron in here.
// Whole sites ("||ads.example^$popup", "$all") are looked up directly. All the others (parts of an address, patterns for ad
// networks that move to a new address every day, "every pop-up on this site") go through the blocking engine: it doesn't
// know pop-ups, so they are handed to it as rules for frames, which have the same two sides, who opens and what is opened.
const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
const KEEP = /^(?:~?third-party|~?3p|~?first-party|~?1p|match-case|important|(?:domain|from)=.+)$/;
// Kinds of request a rule names next to pop-ups: they say nothing about the pop-up
const DEST = /^(?:to|denyallow)=/;
const OTHER = /^(?:popup|popunder|all|doc|document|frame|subdocument|script|image|xhr|xmlhttprequest|css|stylesheet|media|other|ping|websocket|font|object|inline-script|reason=.*)$/;

// Destination suffixes include single-label endings (com, net) as well as
// full hosts. Never drop an unsupported entity wildcard, regex, empty token
// or a second destination option: that would broaden the original rule.
function destination(option, scoped) {
  const [name, value] = option.split('=');
  if (!value || option.split('=').length !== 2 || (name === 'denyallow' && !scoped)) return null;
  const include = [], exclude = [];
  for (const token of value.split('|')) {
    const negated = token.startsWith('~'), host = negated ? token.slice(1) : token;
    if ((name === 'denyallow' && negated) || host.length > 253 ||
        !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
    (name === 'denyallow' || negated ? exclude : include).push(host);
  }
  return { include: [...new Set(include)], exclude: [...new Set(exclude)] };
}

function parse(texts) {
  const block = new Set(), allow = new Set(), third = new Set(), more = new Set(), any = new Set(), destinations = new Map();
  for (const text of texts) {
    for (let line of String(text).split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === '!' || line[0] === '[' || /#@?[?$^]*#/.test(line)) continue;
      const at = line.lastIndexOf('$');
      if (at < 0) continue;
      // Almost every network rule has options but does not govern pop-ups.
      // Check complete option tokens before allocating the two option arrays.
      const options = line.slice(at + 1);
      if (!/(?:^|,)\s*(?:popup|popunder|all)\s*(?=,|$)/i.test(options)) continue;
      const opts = options.split(',').map((o) => o.trim()), names = opts.map((o) => o.toLowerCase());
      const except = line.startsWith('@@'), address = line.slice(except ? 2 : 0, at);
      if (!opts.every((o, i) => KEEP.test(names[i]) || OTHER.test(names[i]) || DEST.test(names[i]))) continue; // a condition that can't be checked here
      const kept = opts.filter((_, i) => KEEP.test(names[i])), site = (/^\|\|([^/^$*|]+)\^?\|?$/.exec(address) || [])[1];
      const dest = names.filter(o => DEST.test(o));
      if (dest.length) {
        if (dest.length !== 1) continue;
        const scoped = kept.some(o => /^(?:domain|from)=/i.test(o) &&
          o.slice(o.indexOf('=') + 1).split('|').some(host => /^[a-z0-9][a-z0-9.-]*(?:\.\*)?$/i.test(host)));
        const guard = destination(dest[0], scoped);
        if (!guard) continue;
        const every = !address || /^(?:\*|\|?https?:?(?:\/\/)?\*?)$/.test(address);
        // A universal address needs a positive source or a concrete
        // destination. A global TLD-wide block is not sufficiently scoped.
        if (every && !scoped && (!guard.include.length || guard.include.some(h => !h.includes('.')))) continue;
        const rule = (except ? '@@' : '') + (address || '*') + '$' + ['subdocument', ...kept].join(',');
        const entry = { rule, ...guard, site: every && scoped && !except };
        destinations.set(JSON.stringify(entry), entry);
        continue;
      }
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
  return { block: [...block], allow: [...allow], third: [...third], more: [...more], any: [...any], destinations: [...destinations.values()] };
}

const has = (set, host) => {
  for (let h = host; h; h = h.slice(h.indexOf('.') + 1)) { if (set.has(h)) return true; if (!h.includes('.')) break; }
  return false;
};
// kind(address, opener): 'listed' (an ad address), 'site' (a site on which every pop-up is an ad) or ''
function matcher(rules, sameSite) {
  const { FiltersEngine, NetworkFilter, Request } = require('@ghostery/adblocker');
  const set = (k) => new Set(rules[k] || []), block = set('block'), allow = set('allow'), third = set('third');
  const engine = (list) => (list && list.length ? FiltersEngine.parse(list.join('\n'), { loadCosmeticFilters: false }) : null);
  const more = engine(rules.more), any = engine([...(rules.any || []), ...(rules.more || []).filter((l) => l.startsWith('@@'))]);
  const scoped = (rules.destinations || []).flatMap(entry => {
    let filter;
    try { filter = NetworkFilter.parse(entry.rule); } catch { return []; }
    if (!filter) return [];
    return [{ filter, include: new Set(entry.include), exclude: new Set(entry.exclude), site: entry.site }];
  });
  const ordinaryExceptions = scoped.length ? engine((rules.more || []).filter(l => l.startsWith('@@'))) : null;
  const hit = (e, request) => !!e && e.match(request);

  return (url, opener) => {
    let host;
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return ''; host = u.hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
    if (has(allow, host)) return '';
    let request;
    const getRequest = () => request ||= Request.fromRawDetails({ type: 'sub_frame', url, sourceUrl: opener || url });
    // For new destination rules, lack of a reliable web opener is ambiguous.
    // The existing rules keep their prior behavior. Parse/match failure opens.
    let scopedListed = false, scopedSite = false;
    if (scoped.length && host.includes('.') && !/^[0-9.]+$/.test(host)) {
      let webOpener = false;
      try { webOpener = /^https?:$/.test(new URL(opener).protocol); } catch { /* unknown */ }
      if (webOpener) {
        for (const entry of scoped) {
          if (has(entry.exclude, host) || (entry.include.size && !has(entry.include, host))) continue;
          try {
            if (!getRequest().isSupported || !entry.filter.match(getRequest())) continue;
          } catch { continue; }
          // As with the fast host exceptions, err on the side of opening.
          if (entry.filter.isException()) return '';
          if (entry.site) scopedSite = true; else scopedListed = true;
        }
      }
    }
    const same = () => sameSite(opener || '', url);
    if (has(block, host) || (has(third, host) && !same())) return 'listed';
    if (more && hit(more, getRequest()).match) return 'listed';
    if ((scopedListed || scopedSite) && ordinaryExceptions && ordinaryExceptions.matchAll(getRequest()).size) {
      scopedListed = scopedSite = false;
    }
    if (scopedListed) return 'listed';
    return (scopedSite || (any && hit(any, getRequest()).match)) && !same() ? 'site' : '';
  };
}
module.exports = { parse, matcher };
