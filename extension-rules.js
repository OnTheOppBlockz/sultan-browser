'use strict';
// Applies the blocking rules of extensions (chrome.declarativeNetRequest). The engine stores these rules but does
// not act on them, so Sultan does. Rules that change headers are not supported.
const TYPES = { mainFrame: 'main_frame', subFrame: 'sub_frame', xhr: 'xmlhttprequest', cspReport: 'csp_report', webSocket: 'websocket' };
const ORDER = { allow: 5, allowAllRequests: 4, block: 3, upgradeScheme: 2, redirect: 1 };
const lower = (list) => (Array.isArray(list) ? new Set(list.map((x) => String(x).toLowerCase())) : null);
const under = (set, host) => { for (let h = host; h; h = h.includes('.') ? h.slice(h.indexOf('.') + 1) : '') if (set.has(h)) return true; return false; };

function urlPattern(filter, caseSensitive) {
  let start = '', end = '', body = filter;
  if (body.startsWith('||')) { start = '^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?'; body = body.slice(2); } else if (body.startsWith('|')) { start = '^'; body = body.slice(1); }
  if (body.endsWith('|')) { end = '$'; body = body.slice(0, -1); }
  body = body.replace(/^\*+|\*+$/g, (stars) => (stars ? '.*' : '')).replace(/[.+?${}()[\]\\/|]/g, (c, at, all) => (c === '.' && all[at + 1] === '*' && (at === 0 || at === all.length - 2) ? c : '\\' + c))
    .replace(/\*/g, (c, at, all) => (all[at - 1] === '.' && all[at - 2] !== '\\' ? c : '.*')).replace(/\^/g, '(?:[^a-zA-Z0-9_.%-]|$)');
  return new RegExp(start + body + end, caseSensitive ? '' : 'i');
}
// A word that every matching address must contain as a whole, so most rules are never even looked at
function keyword(filter) {
  let best = '';
  for (const m of filter.matchAll(/[a-z0-9]+/gi)) {
    const before = filter[m.index - 1], after = filter[m.index + m[0].length];
    if (before !== undefined && after !== undefined && before !== '*' && after !== '*' && m[0].length > best.length) best = m[0];
  }
  return best.toLowerCase();
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const stringLists = ['resourceTypes', 'excludedResourceTypes', 'requestDomains', 'domains', 'excludedRequestDomains',
  'initiatorDomains', 'excludedInitiatorDomains', 'excludedDomains', 'requestMethods', 'excludedRequestMethods'];
function compile(raw) {
  const c = raw && raw.condition, action = raw && raw.action;
  if (!record(c) || !record(action) || typeof action.type !== 'string' || !Object.hasOwn(ORDER, action.type) || c.responseHeaders || c.excludedResponseHeaders) return null;
  if (raw.priority !== undefined && (!Number.isSafeInteger(raw.priority) || raw.priority < 1)) return null;
  for (const key of stringLists) if (c[key] !== undefined && (!Array.isArray(c[key]) || c[key].some(x => typeof x !== 'string'))) return null;
  for (const key of ['tabIds', 'excludedTabIds']) if (c[key] !== undefined && (!Array.isArray(c[key]) || c[key].some(x => !Number.isSafeInteger(x)))) return null;
  for (const key of ['urlFilter', 'regexFilter']) if (c[key] !== undefined && typeof c[key] !== 'string') return null;
  if (c.urlFilter !== undefined && c.regexFilter !== undefined) return null;
  if (c.domainType !== undefined && !['firstParty', 'thirdParty'].includes(c.domainType)) return null;
  return { id: raw.id, priority: Number(raw.priority) || 1, action, filter: typeof c.urlFilter === 'string' ? c.urlFilter : '', regex: typeof c.regexFilter === 'string' ? c.regexFilter : '', cased: c.isUrlFilterCaseSensitive === true,
    types: lower(c.resourceTypes), noTypes: lower(c.excludedResourceTypes), hosts: lower(c.requestDomains || c.domains), noHosts: lower(c.excludedRequestDomains),
    from: lower(c.initiatorDomains), noFrom: lower(c.excludedInitiatorDomains || c.excludedDomains), methods: lower(c.requestMethods), noMethods: lower(c.excludedRequestMethods), party: c.domainType,
    tabs: Array.isArray(c.tabIds) ? new Set(c.tabIds) : null, noTabs: Array.isArray(c.excludedTabIds) ? new Set(c.excludedTabIds) : null, test: null };
}
function build(raws) {
  const byHost = new Map(), byWord = new Map(), rest = [];
  const add = (map, key, rule) => { const list = map.get(key); if (list) list.push(rule); else map.set(key, [rule]); };
  for (const raw of Array.isArray(raws) ? raws : []) {
    const rule = compile(raw);
    if (!rule) continue;
    const word = rule.filter && keyword(rule.filter);
    if (word) add(byWord, word, rule);
    else if (rule.hosts) for (const h of rule.hosts) add(byHost, h, rule);
    else rest.push(rule);
  }
  return { byHost, byWord, rest };
}
function fits(rule, r) {
  if (rule.types ? !rule.types.has(r.type) : rule.noTypes ? rule.noTypes.has(r.type) : r.type === 'main_frame') return false;
  if (rule.party && (rule.party === 'thirdParty') !== r.third) return false;
  if ((rule.hosts && !under(rule.hosts, r.host)) || (rule.noHosts && under(rule.noHosts, r.host))) return false;
  if ((rule.from && !under(rule.from, r.from)) || (rule.noFrom && r.from && under(rule.noFrom, r.from))) return false;
  if ((rule.methods && !rule.methods.has(r.method)) || (rule.noMethods && rule.noMethods.has(r.method))) return false;
  if ((rule.tabs && !rule.tabs.has(r.tab)) || (rule.noTabs && rule.noTabs.has(r.tab))) return false;
  if (!rule.filter && !rule.regex) return true;
  if (rule.test === null) { try { rule.test = rule.regex ? new RegExp(rule.regex, rule.cased ? '' : 'i') : urlPattern(rule.filter, rule.cased); } catch { rule.test = false; } }
  return !!rule.test && rule.test.test(r.url);
}
const beats = (a, b) => !b || a.priority > b.priority || (a.priority === b.priority && ORDER[a.action.type] > ORDER[b.action.type]);
function best(set, r, only) {
  let win = null;
  const look = (list) => { if (list) for (const rule of list) if ((!only || rule.action.type === only) && beats(rule, win) && fits(rule, r)) win = rule; };
  look(set.rest);
  for (let h = r.host; h; h = h.includes('.') ? h.slice(h.indexOf('.') + 1) : '') look(set.byHost.get(h));
  for (const word of new Set(r.url.toLowerCase().match(/[a-z0-9]+/g))) look(set.byWord.get(word));
  return win;
}

function target(rule, url, base) {
  const to = rule.action.redirect || {};
  try {
    if (typeof to.extensionPath === 'string') return base + to.extensionPath.replace(/^\/?/, '/');
    if (typeof to.url === 'string') return /^(https?|data):/.test(to.url) ? to.url : '';
    if (typeof to.regexSubstitution === 'string') { const m = rule.test.exec(url); const out = url.replace(m[0], () => to.regexSubstitution.replace(/\\(\d)/g, (_all, n) => m[n] || '')); return /^https?:/.test(out) ? out : ''; }
    const t = to.transform;
    if (!t) return '';
    const u = new URL(url);
    if (t.scheme === 'http' || t.scheme === 'https') u.protocol = t.scheme + ':';
    if (typeof t.host === 'string') u.hostname = t.host;
    if (typeof t.port === 'string') u.port = t.port;
    if (typeof t.path === 'string') u.pathname = t.path;
    if (typeof t.fragment === 'string') u.hash = t.fragment;
    if (typeof t.query === 'string') u.search = t.query;
    const q = t.queryTransform;
    if (q) {
      const gone = new Set(q.removeParams || []);
      const set = new Map((q.addOrReplaceParams || []).map((p) => [p.key, p]));
      const parts = [];
      for (const [k, v] of u.searchParams) { if (gone.has(k)) continue; if (set.has(k)) { parts.push([k, set.get(k).value]); set.delete(k); } else parts.push([k, v]); }
      for (const p of set.values()) if (!p.replaceOnly) parts.push([p.key, p.value]);
      if (gone.size || (q.addOrReplaceParams || []).length) u.search = new URLSearchParams(parts).toString();
    }
    return u.href;
  } catch { return ''; }
}

// r: { url, type (Electron's name), method, from (address of the page or frame asking), page, tab }
// Gives { cancel } or { redirectURL }, or null when the request may go on.
function decide(sets, r, sameSite, base) {
  const u = new URL(r.url);
  const host = (address) => { try { return new URL(address).hostname.toLowerCase(); } catch { return ''; } };
  const request = { url: r.url, host: u.hostname.toLowerCase(), type: TYPES[r.type] || r.type, method: String(r.method || 'get').toLowerCase(), from: host(r.from), third: !!r.from && !sameSite(r.from, r.url), tab: r.tab };
  const page = r.page && r.type !== 'mainFrame' ? { url: r.page, host: host(r.page), type: 'main_frame', method: 'get', from: '', third: false, tab: r.tab } : null;
  let win = null;
  for (const set of sets) {
    const rule = best(set, request);
    if (rule && beats(rule, win)) win = rule;
    const whole = page && best(set, page, 'allowAllRequests'); // "leave this whole page alone"
    if (whole && beats(whole, win)) win = whole;
  }
  if (!win || win.action.type === 'allow' || win.action.type === 'allowAllRequests') return null;
  if (win.action.type === 'block') return { cancel: true };
  const to = win.action.type === 'upgradeScheme' ? (u.protocol === 'http:' ? r.url.replace(/^http:/, 'https:') : '') : target(win, r.url, base);
  return to && to !== r.url ? { redirectURL: to } : null;
}
module.exports = { build, decide, urlPattern };

