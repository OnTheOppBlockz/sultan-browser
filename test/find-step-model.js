// Deterministic isolated-world model; not a Chromium/Electron DOM test.
// node --test test/find-step-model.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { findRanges } = require('../find-page');

function fixture() {
  const parent = { closest: () => null, checkVisibility: () => true };
  const data = 'cat cat Cat dog dog dog';
  const text = { nodeType: 3, parentElement: parent, data, length: data.length };
  let observer;
  const registry = new Map();
  const context = vm.createContext({
    CSS: { highlights: registry },
    document: {
      body: parent,
      createTreeWalker() {
        let pending = true;
        return { nextNode() { if (!pending) return null; pending = false; return text; } };
      },
    },
    Node: { ELEMENT_NODE: 1 },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() {}
      disconnect() {}
    },
    Range: class {
      setStart(node, offset) { this.startContainer = node; this.startOffset = offset; }
      setEnd() {}
      getClientRects() { return [{}]; }
      getBoundingClientRect() { return { top: 0, bottom: 1, left: 0, right: 1 }; }
    },
    Highlight: class extends Set {
      constructor(...ranges) { super(ranges); }
    },
    innerHeight: 100, innerWidth: 100,
  });
  const run = vm.runInContext('(' + findRanges.toString() + ')', context);
  return {
    search(query, options = {}) {
      return run({ query, matchCase: false, whole: true, all: true, step: 0, ...options });
    },
    mutate: () => observer(),
    registry,
  };
}

test('same search steps wrap in both directions', () => {
  const f = fixture();
  assert.equal(f.search('cat').activeMatchOrdinal, 1);
  assert.equal(f.search('cat', { step: -1 }).activeMatchOrdinal, 3);
  assert.equal(f.search('cat', { step: 1 }).activeMatchOrdinal, 1);
});

test('forward step on a different query starts at first hit', () => {
  const f = fixture();
  f.search('cat');
  f.search('cat', { step: 1 });
  assert.equal(f.search('dog', { step: 1 }).activeMatchOrdinal, 1);
});

test('backward step on a different query starts at last hit', () => {
  const f = fixture();
  f.search('cat');
  f.search('cat', { step: 1 });
  assert.equal(f.search('dog', { step: -1 }).activeMatchOrdinal, 3);
});

test('changed matching options reset the prior ordinal', () => {
  const f = fixture();
  f.search('cat');
  assert.equal(f.search('cat', { matchCase: true, step: 1 }).activeMatchOrdinal, 1);
  f.search('cat', { matchCase: true, step: 1 });
  assert.equal(f.search('cat', { matchCase: true, whole: false, step: -1 }).activeMatchOrdinal, 2);
});

test('changing only highlight mode preserves current search identity', () => {
  const f = fixture();
  f.search('cat');
  assert.equal(f.search('cat', { all: false, step: 1 }).activeMatchOrdinal, 2);
  assert.equal(f.registry.has('sultan-results'), false);
});

test('clearing, no-match and mutation invalidate the cursor', () => {
  const f = fixture();
  f.search('cat');
  f.search('cat', { step: 1 });
  f.search('');
  assert.equal(f.search('cat', { step: 1 }).activeMatchOrdinal, 1);
  f.search('cat', { step: 1 });
  f.search('missing');
  assert.equal(f.search('cat', { step: 1 }).activeMatchOrdinal, 1);
  f.search('cat', { step: 1 });
  f.mutate();
  assert.equal(f.registry.size, 0);
  assert.equal(f.search('cat', { step: -1 }).activeMatchOrdinal, 3);
});
