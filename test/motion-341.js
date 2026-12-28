'use strict';
// Source regression (no native claim): node test/motion-341.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const look = fs.readFileSync(path.join(root, 'styles-look.css'), 'utf8');
const trace = fs.readFileSync(path.join(root, 'trace.css'), 'utf8');
const features = fs.readFileSync(path.join(root, 'styles-features.css'), 'utf8');
for (const n of ['fast','standard','panel']) {
  const ms = Number(look.match(new RegExp('--motion-' + n + ': (\\d+)ms'))?.[1]);
  assert(ms >= 120 && ms <= 220, n + ': duration');
}
assert.match(look, /@keyframes card-in \{ from \{ opacity: \.8; \} \}/);
assert.match(look, /@keyframes crest-in \{\s*from \{ opacity: \.65; \}/);
assert.doesNotMatch(look, /allow-discrete/);
assert.match(look, /html\[data-motion=reduced\] .tab.departing \{ display: none; \}/);
assert.doesNotMatch(trace, /animation: (glint|row-in|trace-open|bar-light|flow)\b/);
assert.doesNotMatch(trace, /animation-delay: (25|50|80|110)ms/);
assert.match(trace, /animation: underline-in var\(--motion-standard\)/);
assert.match(trace, /@keyframes arrived \{ 0%, 100% \{ transform: none; \} 40% \{ transform: scale\(1\.12\); \}/);
assert.match(features, /animation: tab-preview-in var\(--motion-standard\)/);
assert.match(features, /animation: sidebar-setup-in var\(--motion-standard\)/);
assert.match(trace, /#aura .wash \{ animation: breathe 5s steps\(50\) infinite alternate; \}/);
assert.match(trace, /#aura .drift \{ animation: drift 26s infinite alternate; \}/);
assert.match(trace, /Keep the violet light visible/);
assert.match(look, /prefers-reduced-motion: reduce/);
console.log('Motion source checks passed; native frame timing not measured.');
