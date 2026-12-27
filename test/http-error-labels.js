const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'error.js'), 'utf8');
function render(c, d) {
  const elements = new Map();
  const element = () => ({ textContent: '', hidden: false, classList: { add() {} }, addEventListener() {}, after() {}, before() {} });
  for (const id of ['title','detail','url','code','retry']) elements.set(id, element());
  const document = { documentElement: { dataset: {}, style: { setProperty() {} }, toggleAttribute() {} },
    getElementById: id => elements.get(id), createElement: element, addEventListener() {} };
  const location = { search: '?' + new URLSearchParams({ c, d, calm: '', u: 'https://example.test/' }) };
  const window = { matchMedia: () => ({ matches: true }), addEventListener() {} };
  vm.runInNewContext(source, { URLSearchParams, document, location, window, history: { length: 1 } });
  return { title: elements.get('title').textContent, detail: elements.get('detail').textContent, code: elements.get('code').textContent, retry: !elements.get('retry').hidden };
}
const expected = new Map([
  ['HTTP 403', 'The site refused access to this page.'],
  ['HTTP 404', 'The site could not find this page. Check the address.'],
  ['HTTP 429', 'The site received too many requests. Wait a while before trying again.'],
  ['HTTP 500', 'The site had an internal error. Try again later.'],
  ['HTTP 503', 'The site is temporarily unavailable. Try again later.'],
]);
for (const [status, detail] of expected) assert.deepEqual(render(0, status), { title: 'Can’t reach this page', detail, code: status, retry: true });
for (const status of ['HTTP 418','HTTP 403 extra','__proto__','']) assert.equal(render(0, status).detail, 'Something went wrong while loading the page.');
assert.equal(render(-105, 'HTTP 404').title, 'Can’t find this site');
assert.equal(render(-106, 'HTTP 503').title, 'You’re offline');
console.log('11 cases passed');
