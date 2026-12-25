// node --test test/downloads-engine.js
// Node's own fetch crashed Sultan with "assert(!this.paused)" when a server sent a file and closed the connection
// while Sultan was busy (rare: only at some file sizes). It also ignores the chosen address lookup. Use net.fetch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Sultan itself never downloads with Node\u2019s fetch', () => {
  const root = path.join(__dirname, '..');
  for (const file of [...require('./source').mainFiles(), 'site-lists.js', 'sync.js', 'extensions.js', 'extension-files.js', 'download-actions.js', 'page-asks.js']) {
    const code = fs.readFileSync(path.join(root, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /(?<![.\w$])fetch\s*\(|globalThis\.fetch|[:=]\s*fetch\s*[;,)]/, file);
  }
});
