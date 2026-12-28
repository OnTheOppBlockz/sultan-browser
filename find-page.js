'use strict';

// Electron covers normal searches, including frames. For whole words or a
// single highlight, find text ranges in the guest's isolated top-level world.
function findRanges({ query, matchCase, whole, all, step }) {
  const registry = CSS.highlights;
  const previous = globalThis.sultanMatch;
  // A step can arrive before the debounced search for a new query runs.
  // Never apply an ordinal from a different set of matching options.
  const sameSearch = previous?.query === query && previous.matchCase === matchCase && previous.whole === whole;
  const pendingRecords = globalThis.sultanObserver?.takeRecords?.() || [];
  const changedText = pendingRecords.some(record => record.type !== 'attributes');
  // Retain one range per match even in single-highlight mode. Stepping on
  // a stable page moves only the active mark; edits and resize still rescan.
  if (step && sameSearch && previous.all === all && previous.results && previous.body === document.body &&
      previous.width === innerWidth && previous.height === innerHeight &&
      registry.get('sultan-results') === previous.highlights &&
      registry.get('sultan-current') === previous.current && !pendingRecords.length) {
    return select(previous.results, previous.index + step);
  }
  globalThis.sultanObserver?.disconnect();
  delete globalThis.sultanObserver;
  registry.delete('sultan-results');
  registry.delete('sultan-current');
  delete globalThis.sultanMatch;
  if (!query || !document.body) return { matches: 0 };
  // DOM Ranges track edits, which can silently turn a hit into unrelated text.
  const observer = globalThis.sultanObserver = new MutationObserver(records => {
    // Styling can change which text is visible without moving the ranges.
    // Keep the cursor, but recheck visibility on the next step.
    if (records?.every(record => record.type === 'attributes')) {
      if (globalThis.sultanMatch) globalThis.sultanMatch.results = null;
      return;
    }
    observer.disconnect();
    delete globalThis.sultanObserver;
    delete globalThis.sultanMatch;
    registry.delete('sultan-results');
    registry.delete('sultan-current');
  });
  observer.observe(document.documentElement || document.body, {
    childList: true, characterData: true, subtree: true, attributes: true,
  });
  const expression = new RegExp(RegExp.escape(query.normalize('NFC')), matchCase ? 'gu' : 'giu');
  const words = whole && new Intl.Segmenter(undefined, { granularity: 'word' });
  const results = [];
  let nodes = [], text = '', block, graphemes;
  function flush() {
    if (!text) return;
    const normalized = text.normalize('NFC');
    // Most text is already NFC. Only changed runs need offset translation;
    // a composed grapheme can span several original DOM text nodes.
    let offsets;
    if (normalized !== text) {
      graphemes ||= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      offsets = [];
      let position = 0;
      for (const part of graphemes.segment(text)) {
        const n = part.segment.normalize('NFC');
        if (n !== part.segment) offsets.push({
          from: position, to: position + n.length,
          start: part.index, end: part.index + part.segment.length,
        });
        position += n.length;
      }
    }
    function original(position) {
      if (!offsets) return position;
      // Only changed clusters need mapping, not every code unit.
      let lo = 0, hi = offsets.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (offsets[mid].from <= position) lo = mid + 1;
        else hi = mid;
      }
      const last = offsets[lo - 1];
      if (!last) return position;
      if (position === last.from) return last.start;
      if (position < last.to) return undefined;
      return last.end + position - last.to;
    }
    let boundaries, cursor = 0;
    for (const match of normalized.matchAll(expression)) {
      const from = match.index, to = from + match[0].length;
      const start = offsets ? original(from) : from;
      const end = offsets ? original(to) : to;
      // Do not guess interior offsets in a changed grapheme.
      if (start === undefined || end === undefined) continue;
      if (whole && !boundaries) {
        boundaries = new Set([0, normalized.length]);
        for (const part of words.segment(normalized)) boundaries.add(part.index);
      }
      if (whole && (!boundaries.has(from) || !boundaries.has(to))) continue;
      while (nodes[cursor].end <= start) cursor++;
      const first = nodes[cursor];
      while (nodes[cursor].end < end) cursor++;
      const last = nodes[cursor];
      const range = new Range();
      range.setStart(first.node, start - first.start);
      range.setEnd(last.node, end - last.start);
      if (range.getClientRects().length) results.push(range);
    }
    text = '';
    nodes = [];
  }
  const tree = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = tree.nextNode(); node; node = tree.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.tagName === 'BR') flush();
      continue;
    }
    const parent = node.parentElement;
    if (!node.length || parent.closest('script,style,noscript,textarea,select,button,iframe') ||
        !parent.checkVisibility({ visibilityProperty: true })) continue;
    let owner = parent;
    while (owner.parentElement && ['inline','contents'].includes(getComputedStyle(owner).display)) owner = owner.parentElement;
    if (owner !== block) flush();
    block = owner;
    nodes.push({ node, start: text.length, end: text.length + node.length });
    text += node.data;
  }
  flush();
  if (!results.length) return { matches: 0 };
  const state = globalThis.sultanMatch = { query, matchCase, whole, all,
    results: all || results.length <= 10000 ? results : null,
    body: document.body, width: innerWidth, height: innerHeight };
  if (all) {
    const highlights = new Highlight();
    for (const range of results) highlights.add(range);
    registry.set('sultan-results', highlights);
    state.highlights = highlights;
  }
  return select(results, step && sameSearch && !changedText ? previous.index + step : step < 0 ? -1 : 0);

  function select(ranges, ordinal) {
    const index = ((ordinal % ranges.length) + ranges.length) % ranges.length;
    globalThis.sultanMatch.index = index;
    const active = ranges[index];
    const mark = new Highlight(active);
    mark.priority = 1;
    registry.set('sultan-current', mark);
    globalThis.sultanMatch.current = mark;
    const rect = active.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth) {
      active.startContainer.parentElement.scrollIntoView({ block: 'center', inline: 'nearest' });
      const pos = active.getBoundingClientRect();
      if (pos.top < 0 || pos.bottom > innerHeight) window.scrollBy(0, pos.top - innerHeight / 2);
    }
    return { matches: ranges.length, activeMatchOrdinal: index + 1 };
  }
}

const css = '::highlight(sultan-results){background:#ffe37c;color:#15151b}' +
  '::highlight(sultan-current){background:#ff935c;color:#15151b}';
const queues = new WeakMap();
function searchGuest(wc, options) {
  if (typeof options?.query !== 'string' || options.query.length > 4096) return null;
  const args = { query: options.query, whole: !!options.whole, all: !!options.all,
    matchCase: !!options.matchCase, step: Math.sign(Number(options.step)) || 0 };
  const frame = wc.mainFrame;
  const url = wc.getURL();
  const state = queues.get(wc) || { pending: Promise.resolve() };
  queues.set(wc, state);
  const run = async () => {
    if (wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== url) return null;
    if (args.query && (!state.key || state.frame !== frame || state.url !== url)) {
      // Same-document URL changes may retain inserted styles. Replacing the
      // tracked key without removing it would leave an orphan registration.
      if (state.key) {
        const oldKey = state.key;
        state.key = null;
        // A replaced document may already have discarded this registration.
        try { await wc.removeInsertedCSS(oldKey); } catch { /* expired key */ }
        if (wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== url) return null;
      }
      state.key = await wc.insertCSS(css);
      state.frame = frame;
      state.url = url;
    }
    if (wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== url) return null;
    const code = '(' + findRanges.toString() + ')(' + JSON.stringify(args) + ')';
    const result = await wc.executeJavaScriptInIsolatedWorld(1996, [{ code }]);
    if (args.query && !await wc.executeJavaScriptInIsolatedWorld(1996, [{ code: '!!globalThis.sultanObserver' }])) return null;
    if (wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== url) return null;
    if (!args.query && state.key) {
      const key = state.key;
      state.key = null;
      await wc.removeInsertedCSS(key);
    }
    return result;
  };
  state.pending = state.pending.then(run).catch(() => null);
  return state.pending;
}
module.exports = { findRanges, searchGuest };
