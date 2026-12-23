'use strict';
// Run with node --test test/start-payload.js. Simulates only DOM/style APIs,
// executing the complete shipped classic start-page script with no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const access = fs.readFileSync(path.resolve(__dirname, '../ui-access.js'), 'utf8');
const guard = access.slice(access.indexOf('function guardSearchForm('), access.indexOf('// The visible text'));
const source = fs.readFileSync(process.env.START_FIXTURE || path.resolve(__dirname, '../start.js'), 'utf8');
function boot(hash) {
  const events = new Map(), css = new Map();
  const element = () => ({
    form: { addEventListener() {} }, dataset: {}, children: [], style: { setProperty: (k,v) => css.set(k,v) },
    classList: { add() {}, toggle() {} }, setAttribute() {}, addEventListener() {},
    after() {}, hidePopover() {}, replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    querySelectorAll() { return []; }, querySelector() { return element(); },
    getContext() { return { setTransform() {}, fillRect() {} }; },
    value: '',
  });
  const root = element(), body = element(), elements = new Map();
  const document = { documentElement: root, body, hidden: true, createElement: element,
    getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    querySelector: element, addEventListener() {} };
  const window = { innerWidth:0, innerHeight:0, devicePixelRatio:1,
    addEventListener(name, fn) { if (!events.has(name)) events.set(name, []); events.get(name).push(fn); },
    matchMedia: () => ({ matches:true, addEventListener() {} }), postMessage() {} };
  vm.runInNewContext(guard + "\n" + source, {
    document, window, location:{hash}, URL, T:x=>x, setInterval() {}, performance:{now:()=>0},
    requestAnimationFrame() {}, getComputedStyle:()=>({getPropertyValue:()=>''}), console,
  });
  return { root, css, appear(detail) { for (const fn of events.get('sultan-appearance')) fn({detail}); } };
}
const payload = value => '#' + encodeURIComponent(JSON.stringify(value));
test('malformed or non-object start fragment uses the normal defaults', () => {
  for (const hash of ['', '#%AA', '#no-json', payload(null), payload(false), payload([]), payload('text')]) {
    const {root} = boot(hash);
    assert.equal(root.dataset.clockLayout,'classic');
    assert.equal(root.dataset.tileSize,'auto');
    assert.equal(root.dataset.pattern,'');
  }
});
test('valid custom accent and layout survive startup, invalid live messages are ignored', () => {
  const page = boot(payload({a:['#101010','#202020','#ffffff'],clockLayout:'inline',tileSize:'large',w:'orbit',motion:'off'}));
  assert.equal(page.root.dataset.clockLayout,'inline');
  assert.equal(page.root.dataset.tileSize,'large');
  assert.equal(page.root.dataset.pattern,'orbit');
  assert.equal(page.css.get('--accent'),'#101010');
  assert.equal(page.css.get('--on-accent'),'#ffffff');
  for(const detail of [null, false, [], 'invalid']) page.appear(detail);
  assert.equal(page.root.dataset.pattern,'orbit');
  assert.equal(page.css.get('--accent'),'#101010');
  page.appear({a:['#ffffff','#eeeeee'],clockLayout:'compact',tileSize:'small',w:'weave',motion:'off'});
  assert.equal(page.root.dataset.pattern,'weave');
  assert.equal(page.css.get('--accent'),'#ffffff');
  assert.equal(page.css.get('--on-accent'),'#000000','missing text color must not retain white on a white accent');
  page.appear({a:[['#101010'],'#222222','#ffffff'],w:'weave',motion:'off'});
  assert.equal(page.css.get('--accent'),'#ffffff','non-string color must not replace a valid accent');
});
