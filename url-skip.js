'use strict';
// Links that only pass through a click counter ("l.facebook.com/l.php?u=<the real page>"). uBlock's lists say where in
// such an address the real page stands ($urlskip); Sultan goes there directly. No Electron in here.
const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
const KNOWN = new Set(['doc', 'document', '1p', 'first-party', 'match-case']);
const STEPS = new Set(['+https', '-base64', '-safebase64', '-uricomponent', '-blocked']);

// "^" is any character that ends a word in an address, "*" is anything
const pattern = (text) => text.replace(/[.+?${}()|[\]\\/]/g, '\\$&').replace(/\*+/g, '.*').replace(/\^/g, '(?:[^\\w.%-]|$)');

function parse(texts) {
  const out = [];
  for (const text of texts) for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.startsWith('||') || !raw.includes('urlskip=')) continue;
    const m = /^\|\|([^/^$*?|]+)(.*?)\$((?:[a-z0-9-]+,)*)urlskip=(.+)$/.exec(raw.trim());
    if (!m || !HOST.test(m[1].toLowerCase())) continue;
    // what stands after the steps, or an option that isn't known, makes the rule narrower than it looks: left out
    const tail = /^(.*?)((?:,(?:doc|document|1p|first-party|match-case))*)$/.exec(m[4]);
    if (m[3].split(',').some((o) => o && !KNOWN.has(o)) || /,(?:to|from|domain|method|badfilter)\b/.test(tail[1])) continue;
    const steps = tail[1].match(/\/(?:\\.|[^/\\])+\/|\S+/g) || [];
    if (!steps.length || steps.some((s) => !STEPS.has(s) && s[0] !== '?' && !/^\/.+\/$/.test(s) && s !== '#')) continue;
    try { for (const s of steps) if (s[0] === '/') new RegExp(s.slice(1, -1)); } catch { continue; }
    const rest = m[2].endsWith('|') ? pattern(m[2].slice(0, -1)) + '$' : pattern(m[2]);
    out.push([m[1].toLowerCase(), rest, steps, /\bmatch-case\b/.test(m[3] + tail[2])]);
  }
  return out;
}

function load(list) {
  const rules = new Map();
  for (const [host, rest, steps, exact] of Array.isArray(list) ? list : []) {
    let test;
    try { test = new RegExp('^https?://(?:[^/?#]*\\.)?' + pattern(host) + '(?::\\d+)?' + rest, exact ? '' : 'i'); } catch { continue; }
    if (!rules.has(host)) rules.set(host, []);
    rules.get(host).push({ test, steps });
  }
  return rules;
}

const base64 = (s) => { const t = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); return t.includes('\ufffd') ? '' : t; };
function follow(url, steps) {
  let at = url.href;
  for (const s of steps) {
    if (s === '-blocked') continue;
    if (s[0] === '?') at = new URL(at).searchParams.get(s.slice(1)) || '';
    else if (s === '#') at = new URL(at).hash.slice(1);
    else if (s === '+https') at = 'https://' + at.replace(/^https?:\/\//i, '');
    else if (s === '-uricomponent') at = decodeURIComponent(at);
    else if (s === '-base64' || s === '-safebase64') at = base64(at);
    else at = new RegExp(s.slice(1, -1)).exec(at)?.[1] || '';
    if (!at) return '';
  }
  const to = new URL(at);
  return /^https?:$/.test(to.protocol) && to.hostname.includes('.') && !to.username && to.href !== url.href ? to.href : '';
}

// blocked(): whether the lists would stop this page; some rules only count then
function target(rules, url, blocked) {
  if (!rules.size || url.href.length > 8192) return '';
  for (let h = url.hostname.toLowerCase(); h.includes('.'); h = h.slice(h.indexOf('.') + 1)) for (const r of rules.get(h) || []) {
    if (!r.test.test(url.href) || (r.steps.includes('-blocked') && !blocked())) continue;
    try { const to = follow(url, r.steps); if (to) return to; } catch { /* not an address after all: the link stays as it is */ }
  }
  return '';
}
// The same address without the tags a list takes off (`short`: what the engine made of it). Everything else stays letter for
// letter: a site may have signed its address. '' when nothing is left to take off
function untagged(url, short) {
  try {
    const at = url.indexOf('?'), hash = url.indexOf('#', at);
    if (at < 0 || !short) return '';
    const keep = new Set(new URL(short).searchParams.keys()), name = (p) => [...new URLSearchParams(p).keys()][0];
    const query = url.slice(at + 1, hash < 0 ? undefined : hash), left = query.split('&').filter((p) => !p || keep.has(name(p))).join('&');
    return left === query ? '' : url.slice(0, at) + (left ? '?' + left : '') + (hash < 0 ? '' : url.slice(hash));
  } catch { return ''; }
}
module.exports = { untagged, parse, load, target };
