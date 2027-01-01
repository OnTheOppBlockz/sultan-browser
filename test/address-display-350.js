// Actual source helpers, mocked webviews. No native Electron or network required.
// This is an ownership-split integration test; apply the tab owners' lines as well.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const address = read('ui-address-bar.js');
const tools = read('ui-tab-tools.js');
const tabs = read('ui-tabs.js');
function between(source, a, b) { const i = source.indexOf(a), j = source.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i); return source.slice(i, j); }
const events = new Map(), tabEvents = new Map();
const field = { value: '', dataset: { edited: '0', fresh: '0' }, dir: 'auto', selectionStart: 0, selectionEnd: 0,
  addEventListener(name, fn) { if (!events.has(name)) events.set(name, []); events.get(name).push(fn); },
  select() { this.selectionStart = 0; this.selectionEnd = this.value.length; },
};
const doc = { activeElement: null, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) };
let active, reads = 0, hidden = 0, updates = 0;
function guest(url, next = '') { return { committed: url, src: next, getURL() { reads++; return this.committed; }, addEventListener(name, fn) { tabEvents.set(name, fn); } }; }
const runtime = vm.createContext({ URL, ResizeObserver: class { observe() {} }, requestAnimationFrame() {}, getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', letterSpacing: 'normal' }), urlEl: field, document: doc, location: { href: 'file:///sultan/index.html' },
  current: () => active, updateTranslateBtn: () => { updates++; }, hideSuggest: () => { hidden++; },
});
const helpers = address.includes('function formatCommittedAddress(') ? between(address, 'function formatCommittedAddress(', '// File names, not sites') : '';
vm.runInContext(between(tools, 'function safeUrl(', '// For checks that run every second') + '\n' + between(tools, 'const readable =', '/* ---------- tab islands') + '\n' + helpers + '\n' + between(address, 'let selectOnMouseUp =', "document.getElementById('url-form')"), runtime);
// Words you typed stay when you click elsewhere, as in every browser; Esc brings the address back.
active = { id: 0, view: guest('https://example.invalid/article') };
vm.runInContext('showUrl(safeUrl(current().view))', runtime);
doc.activeElement = field; field.value = 'unfinished search'; for (const fn of events.get('input')) fn();
doc.activeElement = null; for (const fn of events.get('blur')) fn();
assert.equal(field.value, 'unfinished search', 'typed words stay');
console.log('PASS typed words stay on blur');
assert.ok(helpers, 'Job 2 adds committed-address formatter');

const api = vm.runInContext('({ formatCommittedAddress, refreshCommittedAddress })', runtime);
const a = { id: 1, view: guest('https://first.invalid/old', 'https://second.invalid/pending') };
const b = { id: 2, view: guest('https://other.invalid/start') };
const check = (v, exact = v) => { assert.equal(field.value, v); assert.equal(field.dataset.exact, exact); };
let count = 1;
function run(name, fn) { fn(); count++; console.log('PASS ' + name); }
run('ordinary host and readable path', () => { assert.equal(api.formatCommittedAddress('https://first.invalid/K%C3%B6ln'), 'https://first.invalid/Köln'); });
run('international hosts keep canonical ASCII spelling', () => { for (const host of ['café.invalid', '例え.invalid', 'café-例.invalid']) { const original = 'https://' + host + '/page'; assert.equal(api.formatCommittedAddress(original), new URL(original).href); } });
run('view source and local pages', () => { assert.equal(api.formatCommittedAddress('view-source:https://café.invalid/page'), 'view-source:' + new URL('https://café.invalid/page').href); assert.equal(api.formatCommittedAddress('file:///tmp/K%C3%B6ln'), 'file:///tmp/Köln'); });
run('pending load retains currently committed address', () => { active = a; api.refreshCommittedAddress(a, a.view); check('https://first.invalid/old'); assert.equal(field.dir, 'ltr'); });
run('new guest pending first load remains blank', () => { active = { id: 3, view: guest('', 'https://requested.invalid/') }; api.refreshCommittedAddress(); check(''); });
run('redirect commit, same-document update and back', () => { active = a; for (const u of ['https://second.invalid/result', 'https://second.invalid/result#details', 'https://first.invalid/old']) { a.view.committed = u; api.refreshCommittedAddress(); check(u); } });
run('committed error shows its failed destination', () => { a.view.committed = 'file:///sultan/error.html?u=' + encodeURIComponent('https://offline.invalid/path') + '&c=-106'; api.refreshCommittedAddress(); check('https://offline.invalid/path'); });
run('local home clears the bar', () => { a.view.committed = 'file:///sultan/start.html#local'; api.refreshCommittedAddress(); check(''); assert.equal(field.dir, 'auto'); });
run('edits remain intact, also after blur', () => { a.view.committed = 'https://first.invalid/committed'; api.refreshCommittedAddress(); doc.activeElement = field; field.value = 'query words'; for (const fn of events.get('input')) fn(); assert.equal(field.dir, 'auto'); a.view.committed = 'https://first.invalid/new'; api.refreshCommittedAddress(); assert.equal(field.value, 'query words'); doc.activeElement = null; for (const fn of events.get('blur')) fn(); assert.equal(field.value, 'query words'); api.refreshCommittedAddress(); check('https://first.invalid/new'); });
run('split focus or changed tab resets previous edit', () => { doc.activeElement = field; field.value = 'draft words'; field.dataset.edited = '1'; const before = hidden; active = b; api.refreshCommittedAddress(b, b.view, true); check('https://other.invalid/start'); assert.equal(field.dataset.edited, '0'); assert.equal(hidden, before + 1); doc.activeElement = null; });
run('background and obsolete views are ignored', () => { const before = reads; api.refreshCommittedAddress(a, a.view); const old = b.view; b.view = guest('https://other.invalid/current'); api.refreshCommittedAddress(b, old); assert.equal(reads, before); check('https://other.invalid/start'); api.refreshCommittedAddress(); check('https://other.invalid/current'); });
run('full copy returns exact committed address', () => { b.view.committed = 'https://caf%C3%A9.invalid/K%C3%B6ln'; api.refreshCommittedAddress(); check(new URL('https://caf%C3%A9.invalid/').href + 'Köln', b.view.committed); field.select(); let got; events.get('copy')[0]({ preventDefault() {}, clipboardData: { setData(type, value) { assert.equal(type, 'text/plain'); got = value; } } }); assert.equal(got, b.view.committed); });
run('partial copy stays native', () => { field.selectionStart = 0; field.selectionEnd = 4; let intercepted = false; events.get('copy')[0]({ preventDefault() { intercepted = true; }, clipboardData: { setData() { intercepted = true; } } }); assert.equal(intercepted, false); });
run('unavailable guest never substitutes a requested target', () => { const old = b.view; b.view = { src: 'https://requested.invalid/', getURL() { throw new Error('not ready'); } }; api.refreshCommittedAddress(); check(''); b.view = old; api.refreshCommittedAddress(); });
run('no selected tab clears the address', () => { active = undefined; api.refreshCommittedAddress(); check(''); active = b; api.refreshCommittedAddress(); });
// Exercise the real event handler statements in the integrated candidate.
const fakeTab = { classList: { remove() {} } }; runtime.t = b; runtime.tab = fakeTab; runtime.id = b.id; runtime.activeId = b.id; runtime.view = b.view; runtime.updateNav = () => {}; runtime.restSoon = () => {};
const line = (needle) => { const xs=tabs.split('\n').filter(l=>l.includes(needle)); assert.equal(xs.length,1); return xs[0]; };
vm.runInContext(line("addEventListener('did-stop-loading'") + '\n' + line("addEventListener('did-navigate-in-page'"), runtime);
run('stop loading and main frame same-document event refresh', () => { b.view.committed = 'https://other.invalid/stopped'; tabEvents.get('did-stop-loading')(); check('https://other.invalid/stopped'); b.view.committed = 'https://other.invalid/stopped#new'; tabEvents.get('did-navigate-in-page')({ isMainFrame: true }); check('https://other.invalid/stopped#new'); });
run('frame navigation does not read or change top address', () => { const before = reads; tabEvents.get('did-navigate-in-page')({ isMainFrame: false }); assert.equal(reads, before); check('https://other.invalid/stopped#new'); });
run('owner lifecycle integration hooks remain present', () => { assert.ok(tabs.includes('refreshCommittedAddress(t, view); updateShield(); updateNav();')); assert.ok(tabs.includes('refreshCommittedAddress(t, t.view, addressTabChanged)')); assert.ok(updates > 0); });
console.log(`PASS ${count} committed-address checks`);
