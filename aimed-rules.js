'use strict';
// Rules of the filter lists that look at where a request goes ("only addresses ending in .icu"), how it is sent, or which page
// is open. They are written against ads that move to a new address all the time and against copies of well-known sites. The
// blocking engine doesn't know these conditions, so they are checked here and it only gets the rest of the rule. No Electron in here.
const HINT = /[$,](?:to|method|strict[13]p|top)\b/;
// "to=com" names the destination. The engine takes it for the page the rule works on, so it must not see such a rule
const MISREAD = /[$,]to=(?:~[^,|]*\|)*[^~,|]/;
const COSMETIC = /#@?[?$^]*#/;
const PARTS = /^~?(?:script|xhr|xmlhttprequest|frame|subdocument|image|css|stylesheet|media|font|other|ping|websocket|object)$/;
const REST = /^(?:~?third-party|~?3p|~?first-party|~?1p|match-case|important)$/;
const LISTED = /^(to|denyallow|from|domain|top|method)=([^=]+)$/;
const TOKEN = /^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.\*)?$/;

const slashed = (l) => { const m = /^(?:@@)?\/.*\/\$/.exec(l); return m ? m[0].length - 1 : l.lastIndexOf('$'); }; // where the options start
function hosts(value) {
  const yes = [], no = [];
  for (const token of value.toLowerCase().split('|')) {
    const not = token[0] === '~', host = not ? token.slice(1) : token;
    if (!TOKEN.test(host)) return null; // a pattern or a slip: leaving it out would make the rule wider
    (not ? no : yes).push(host);
  }
  return { yes, no };
}
// texts: [[lines, trusted, scam]]. Whole pages are only stopped by uBlock's own lists. known(line): the engine reads it itself
function parse(texts, known = () => false) {
  const out = new Map();
  for (const [lines, trusted, scam] of texts) for (const raw of lines) {
    const line = raw.trim();
    if (!HINT.test(line) || line[0] === '!' || COSMETIC.test(line)) continue;
    const at = slashed(line), except = line.startsWith('@@');
    if (at < 0 || !HINT.test(line.slice(at))) continue;
    const e = { address: line.slice(except ? 2 : 0, at) || '*' }, parts = [], rest = [];
    let page = false, every = false, fine = true;
    for (const o of line.slice(at + 1).split(',').map((x) => x.trim())) {
      const list = LISTED.exec(o);
      if (o === 'doc' || o === 'document') page = true;
      else if (o === 'all') page = every = true;
      else if (o === 'popup' || o === 'popunder') { if (!parts.length) e.popup = true; } // (popup-ads.js)
      else if (o === 'strict1p' || o === 'strict3p') e.strict = o[6];
      else if (PARTS.test(o)) parts.push(o);
      else if (REST.test(o)) rest.push(o);
      else if (list) {
        const key = { denyallow: 'to', domain: 'from' }[list[1]] || list[1], l = hosts(list[2]);
        if (!l || (list[1] === 'denyallow' && l.no.length)) { fine = false; break; }
        const [yes, no] = list[1] === 'denyallow' ? [[], l.yes] : [l.yes, l.no], was = e[key] || { yes: [], no: [] };
        if (was.yes.length && yes.length) { fine = false; break; }
        e[key] = { yes: [...was.yes, ...yes], no: [...was.no, ...no] };
      } else if (!o.startsWith('reason=')) { fine = false; break; } // a condition that can't be checked here
    }
    const wide = /^(?:\*|\|?https?:?(?:\/\/)?\*?)$/.test(e.address);
    if (!fine || (!page && known(line)) || (wide && !e.from?.yes.length && !e.top?.yes.length)) continue;
    const popup = e.popup; delete e.popup;
    const add = (options, more) => { const x = { ...e, ...more, options: [...options, ...rest].join(',') }; if (except) x.except = true; out.set(JSON.stringify(x), x); };
    if (every || parts.length || (!page && !popup)) add(every ? [] : parts, {});
    if (page && trusted) add(['subdocument'], { page: scam ? 'scam' : 'ad' });
  }
  return [...out.values()];
}

const on = (token, host) => (token.endsWith('.*') ? new RegExp('(?:^|\\.)' + token.slice(0, -2).replace(/[.\\-]/g, '\\$&') + '\\.[^.]+(?:\\.[^.]{2,3})?$').test(host) : host === token || host.endsWith('.' + token));
const fits = (l, host) => !l || (!!host && !l.no.some((t) => on(t, host)) && (!l.yes.length || l.yes.some((t) => on(t, host))));
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } };
const METHOD = (l, method) => !l || (l.yes.length ? l.yes.includes(method) : !l.no.includes(method));

// look({ url, source, top, type, method }) for what a page loads, page(url) for a page itself: 'scam', 'ad' or ''.
// spared(request): does an ordinary exception of the lists let it through?
function matcher(entries, spared = () => false) {
  const { NetworkFilter, Request } = require('@ghostery/adblocker');
  const ready = (Array.isArray(entries) ? entries : []).flatMap((e) => {
    let filter = null;
    try { filter = NetworkFilter.parse(e.address + (e.options ? '$' + e.options : '')); } catch { /* not readable */ }
    return filter ? [{ ...e, filter }] : [];
  });
  const parts = ready.filter((e) => !e.page), pages = ready.filter((e) => e.page);
  const find = (list, d, request) => {
    const to = hostOf(d.url), from = hostOf(d.source), top = hostOf(d.top), method = String(d.method || 'GET').toLowerCase();
    if (!to.includes('.')) return null;
    let made = null, found = null;
    for (const e of list) {
      if (found && !e.except) continue;
      if (!fits(e.to, to) || !METHOD(e.method, method) || !fits(e.from, from) || !fits(e.top, top) || (e.strict && (e.strict === '1') !== (from === to))) continue;
      made ||= request();
      if (!e.filter.match(made)) continue;
      if (e.except) return null;
      found = e;
    }
    return found && !spared(made) ? found : null;
  };
  return {
    size: ready.length,
    look: (d) => !!find(parts, d, () => Request.fromRawDetails({ url: d.url, sourceUrl: d.source, type: d.type || 'other' })),
    page: (url) => find(pages, { url, source: url, top: url }, () => Request.fromRawDetails({ url, sourceUrl: url, type: 'sub_frame' }))?.page || '',
  };
}
const misread = (line) => MISREAD.test(line) && !COSMETIC.test(line) && MISREAD.test(line.slice(slashed(line)));
module.exports = { parse, matcher, misread };
