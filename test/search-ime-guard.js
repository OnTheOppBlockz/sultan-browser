'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const helper = source('ui-access.js').split('// The visible text of native buttons')[0];
const guard = vm.runInNewContext(helper + '\nguardSearchForm');
function fixture(type = 'text') {
  const field = new EventTarget();
  field.type = type;
  field.form = new EventTarget();
  guard(field);
  let submits = 0, keys = 0;
  field.form.addEventListener('submit', () => submits++);
  field.addEventListener('keydown', () => keys++);
  const event = (name, props = {}, target = field) => {
    const e = new Event(name, { cancelable: true });
    Object.assign(e, props);
    target.dispatchEvent(e);
    return e;
  };
  const submit = () => event('submit', {}, field.form);
  return { event, submit, counts: () => [submits, keys] };
}
test('IME Enter remains local even when compositionend arrives before keyup', () => {
  const f = fixture();
  f.event('compositionstart');
  const enter = f.event('keydown', { key: 'Enter', isComposing: true });
  assert.equal(enter.defaultPrevented, false); // native IME can commit
  assert.equal(f.submit().defaultPrevented, true);
  f.event('compositionend');
  assert.equal(f.submit().defaultPrevented, true);
  f.event('keyup', { key: 'Shift' });
  assert.equal(f.submit().defaultPrevented, true);
  f.event('keyup', { key: 'Enter' });
  f.event('keydown', { key: 'Enter' });
  assert.equal(f.submit().defaultPrevented, false);
  assert.deepEqual(f.counts(), [1, 1]);
});
test('legacy IME keyCode 229 is guarded and a fresh Enter works', () => {
  const f = fixture();
  f.event('keydown', { key: 'Process', keyCode: 229 });
  assert.equal(f.submit().defaultPrevented, true);
  f.event('keydown', { key: 'Enter', keyCode: 13 });
  assert.equal(f.submit().defaultPrevented, false);
});
test('blur clears interrupted composition and Escape preserves search input', () => {
  const f = fixture('search');
  f.event('compositionstart');
  f.event('blur');
  assert.equal(f.event('keydown', { key: 'Escape' }).defaultPrevented, true);
  assert.equal(f.submit().defaultPrevented, false);
  assert.equal(fixture('text').event('keydown', { key: 'Escape' }).defaultPrevented, false);
});
test('guard wired into address, start and paste forms', () => {
  assert.match(source('ui-access.js'), /if \(address\) guardSearchForm\(address\)/);
  assert.match(source('start.js'), /const searchField = form.querySelector\('input'\);\s*guardSearchForm\(searchField\)/);
  assert.match(source('ui-address-bar.js'), /const form = el\('form'[^\n]+\n\s*guardSearchForm\(field\)/);
});
