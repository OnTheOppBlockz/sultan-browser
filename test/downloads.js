const test = require('node:test');
const assert = require('node:assert/strict');
const { finished, act } = require('../download-actions');

test('only failed or cancelled HTTP(S) downloads have a retry URL', async () => {
  const calls = [];
  for (const state of ['cancelled', 'interrupted']) {
    for (const url of ['https://example.org/a', 'blob:https://example.org/id', 'file:///local', 'https://user:pass@example.org']) {
      const row = finished({ getURLChain: () => [url] }, state);
      assert.equal(await act(new Map([[1, row]]), 1, 'retry', { retry: u => calls.push(u) }), url === 'https://example.org/a');
    }
  }
  assert.deepEqual(calls, ['https://example.org/a', 'https://example.org/a']);
});

test('open, reveal and drag only use a tracked, completed file', async () => {
  const events = [];
  const services = Object.fromEntries(['drag', 'show', 'open'].map(key => [key, file => { events.push([key, file]); }]));
  const rows = new Map([[1, finished({ getSavePath: () => '/saved' }, 'completed')],
    [2, { getState: () => 'completed', getSavePath: () => '' }], [3, { getState: () => 'progressing' }]]);
  for (const key of ['drag', 'show', 'open']) {
    for (const id of [1, 2, 3, 4]) assert.equal(await act(rows, id, key, services), id === 1);
  }
  assert.equal(await act(rows, 1, 'forget'), true);
  assert.equal(await act(rows, 1, 'drag', services), false);
  assert.equal(await act(rows, 3, 'forget'), false);
  assert.deepEqual(events, [['drag', '/saved'], ['show', '/saved'], ['open', '/saved']]);
});
