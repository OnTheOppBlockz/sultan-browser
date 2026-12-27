const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'palette.js'), 'utf8');
const start = source.indexOf('    function select(i)');
const end = source.indexOf('    async function run(item)', start);
const rows = ['設定の非常に長いコマンド名を省略せず表示する', 'Another long command', 'New tab'].map((title, i) => ({
  id: 'cmd-' + i, firstElementChild: { textContent: title, style: {}, scrollWidth: i === 2 ? 90 : 300, clientWidth: 171 },
  setAttribute(name, value) { this[name] = value; }, scrollIntoView() { this.scrolled = true; }
}));
const input = { setAttribute(name,value) { this[name] = value; }, removeAttribute(name) { delete this[name]; } };
const select = vm.runInNewContext('let selected=0; let expandedTitle;\n' + source.slice(start,end) + '\nselect', { list: { children: rows }, input });
select(0);
assert.equal(rows[0].firstElementChild.style.whiteSpace, 'normal');
assert.equal(rows[0].firstElementChild.style.gridColumn, '1 / -1');
assert.equal(rows[0].firstElementChild.style.overflowWrap, 'anywhere');
assert.equal(input['aria-activedescendant'], 'cmd-0');
select(1);
assert.equal(rows[0].firstElementChild.style.whiteSpace, '');
assert.equal(rows[0].firstElementChild.style.gridColumn, '');
assert.equal(rows[1].firstElementChild.style.whiteSpace, 'normal');
assert.equal(rows[1]['aria-selected'], 'true');
assert(rows[1].scrolled);
select(2); // it fits: the line keeps its height
assert(!rows[2].firstElementChild.style.whiteSpace);
select(-1);
assert.equal(rows[1].firstElementChild.style.whiteSpace, '');
assert.equal(input['aria-activedescendant'], undefined);
console.log('PASS selected title wraps across row and previous selection resets');
