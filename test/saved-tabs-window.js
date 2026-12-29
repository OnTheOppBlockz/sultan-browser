// node test/saved-tabs-window.js [repository root]
// Source-level controller regression, no Electron or private data required.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const source = read('saved-tabs-ui.js'), panels = read('ui-panels.js'), css = read('styles-panels.css');
const helper = panels.slice(panels.indexOf('const listQuery = {}'), panels.indexOf('/* ====================== favorites'));
let checks = 0;
const check = (name, f) => { f(); console.log('PASS', name); checks++; };
class Node {
  constructor(tag, props = {}, ...kids) {
    this.tag = tag; this.children = []; this.parent = null; this.attrs = {}; this.events = {};
    this.dataset = {}; this.value = ''; this.disabled = false; this.hidden = false; this._text = ''; this.classList = { toggle() {} };
    Object.assign(this, props); this.append(...kids);
  }
  set textContent(s) { this.replaceChildren(); this._text = s; }
  get textContent() { return this._text + this.children.map(x => x.textContent).join(''); }
  get isConnected() { return this === rootNode || !!this.parent?.isConnected; }
  append(...kids) { for (const n of kids) { n.parent = this; this.children.push(n); } }
  replaceChildren(...kids) { for (const n of this.children) n.parent = null; this.children = []; this._text = ''; this.append(...kids); }
  setAttribute(a, v) { this.attrs[a] = String(v); }
  addEventListener(a, cb) { this.events[a] = cb; }
  focus() { focused = this; }
  querySelectorAll(s) { return this.children.flatMap(n => [...(s.startsWith('.') && (n.className || '').split(' ').includes(s.slice(1)) ? [n] : []), ...n.querySelectorAll(s)]); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  async fire(s, e = {}) { return this.events[s]?.(e); }
}
let rootNode = new Node('body'), focused = null, calls = 0, removal = 0, saveCalls = 0, resolveSave;
let rows = Array.from({length:100}, (_, i) => ({name: i === 99 ? 'العربية ' + 'و'.repeat(48) : 'W'.repeat(55) + String(i).padStart(3,'0'), count: 1000, at: 1766707200000}));
const data = {savedTabsList: async () => { calls++; return [...rows]; },
  savedTabsRemove: async n => { removal++; rows = rows.filter(r => r.name !== n); return true; },
  savedTabsSave: () => { saveCalls++; return new Promise(r => resolveSave = r); }};
const context = vm.createContext({mode:'real',el: (...args) => new Node(...args), Intl, SULTAN_LANG:'ar', T: s=>s === 'Tabs' ? 'علامات تبويب' : s, setTimeout: () => 1,
  tabs: [{id:1,title:'Example',url:'https://example.invalid'}], activeId:1, inWs:()=>true, tabUrl:t=>t.url, START_PAGE:'start',
  window: {sultan:data}, toast:()=>{}, closeModal:()=>rootNode.replaceChildren(), closePicked:()=>{}});
vm.runInContext(helper + '\n' + source, context);
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  vm.runInContext('renderSavedTabs',context)(rootNode);
  await flush();
  const list = rootNode.children.find(x=>x.id === 'saved-tabs');
  const search = rootNode.children.find(x=>x.className === 'saved-tabs-search')?.children[0];
  const name = rootNode.querySelector('.field');
  check('100 saved sets with list semantics', () => { assert.equal(list.children.length, 100); assert.equal(list.attrs.role,'list'); assert.ok(list.children.every(r=>r.attrs.role === 'listitem')); });
  check('shared search is available and preserves user name input', () => { assert.ok(search); assert.equal(search.type,'search'); assert.equal(name.maxLength,60); assert.equal(name.dir,'auto'); });
  const button = list.children[99].children[2], title = list.children[99].children[0].children[0].children[0];
  check('delete accessible name refers to action and exact visible set name', () => { assert.equal(button.attrs['aria-labelledby'],button.children[0].id+' '+title.id); assert.equal(title.textContent,rows[99].name); assert.equal(title.attrs.translate,'no'); });
  check('count uses selected language number formatting', () => assert.ok(list.children[0].textContent.includes(new Intl.NumberFormat('ar').format(1000))));
  search.value='العربية'; search.focus(); await search.fire('input');
  check('Arabic search narrows 100 rows without IPC or losing focus', () => {assert.equal(list.children.length,1); assert.equal(calls,1); assert.equal(focused,search); });
  search.value='not present'; await search.fire('input');
  check('empty search announces existing No matches text', () => {assert.equal(list.children.length,0); assert.ok(rootNode.children.some(n=>n.attrs.role==='status' && n.textContent==='No matches.' && !n.hidden));});
  search.value='العربية'; await search.fire('input');
  const del = list.children[0].children[2];
  await del.fire('click');
  check('delete first press confirms, does not remove', () => {assert.equal(removal,0); assert.equal(del.children[0].textContent,'Click again to delete');});
  await del.fire('click');
  check('delete removes one set, returns focus to search and keeps query', () => {assert.equal(removal,1); assert.equal(rows.length,99); assert.equal(search.value,'العربية'); assert.equal(focused,search);});
  name.value='New set'; await name.fire('input');
  const save = rootNode.querySelectorAll('.btn')[0];
  const pending = save.fire('click');
  name.value='New name'; await name.fire('input'); await save.fire('click');
  check('editing name while save pending cannot trigger second save', () => {assert.equal(saveCalls,1); assert.equal(save.disabled,true);});
  resolveSave('failed'); await pending;
  check('save failure restores controls and typed name', () => {assert.equal(name.value,'New name'); assert.equal(save.disabled,false); assert.equal(focused,name);});
  check('scoped flexible form, wrapping, and forced-colour focus CSS', () => { assert.match(css,/#modal-body \.saved-tabs-actions\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css,/#saved-tabs \.open \.txt span, #saved-tabs \.open small\s*\{[^}]*white-space: normal; overflow-wrap: anywhere/); assert.match(css,/@media \(forced-colors: active\)\s*\{[^}]*#saved-tabs[^}]*ButtonText/); });
  console.log(checks + ' checks passed (controller fake DOM + CSS source; not native layout or screen reader)');
})().catch(err=>{console.error(err); process.exitCode=1;});
