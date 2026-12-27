const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ui = fs.readFileSync(path.join(__dirname, '../ui-settings.js'), 'utf8');
test('sync status refreshes in place, does not poll hidden views and cleans up', async () => {
  const tick = () => new Promise(resolve => setImmediate(resolve));
  let poll, stopped = false, previousCleaned = false, reads = 0, pending;
  let st = { on: true, at: 0, deferred: 0, folder: 'fixture', error: '' };
  const make = (_, p = {}, ...children) => Object.assign({
    textContent: '', isConnected: true, children, hidden: false,
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    addEventListener() {},
  }, p);
  const page = make('section');
  const ctx = vm.createContext({el: make, T: s => s, SULTAN_LANG: 'en-US',
    pages: { lock: page }, modalCleanup: () => { previousCleaned = true; },
    setInterval: cb => { poll = cb; return 123; }, clearInterval: id => { assert.equal(id, 123); stopped = true; },
    window: { sultan: { syncStatus: () => { reads++; return pending || Promise.resolve(st); } } },
  });
  const section = ui.slice(ui.indexOf('  // Sync between PCs'), ui.indexOf('  // Encrypted backup'));
  // If recovery warning work is merged first, the following section is not
  // part of sync. Keep this fixture limited to the sync controls.
  vm.runInContext(section.split('  // The exclusions remain visible')[0], ctx);
  await tick();
  const box = page.children[1], controls = box.children[0], progress = box.children[1], note = box.children[2];
  assert.match(progress.textContent, /Last successful sync: Not available\./);
  assert.match(progress.textContent, /Waiting for space: 0/);
  st = {...st, at: 1700000000000, deferred: 5, error: 'Could not save'};
  poll(); await tick();
  assert.equal(box.children[0], controls);
  assert.match(progress.textContent, /Waiting for space: 5/);
  assert.ok(progress.textContent.includes(new Date(st.at).toLocaleString('en-US')));
  assert.equal(note.textContent, 'Could not save');
  page.hidden = true; const before = reads;
  poll(); await tick(); assert.equal(reads, before);
  page.hidden = false;
  let resolve;
  pending = new Promise(r => { resolve = r; }); poll(); poll(); await tick();
  assert.equal(reads, before + 1); // only one request in flight
  vm.runInContext('modalCleanup()', ctx);
  assert.ok(stopped && previousCleaned);
  resolve({...st, deferred: 9}); await tick();
  assert.match(progress.textContent, /Waiting for space: 5/);
});
