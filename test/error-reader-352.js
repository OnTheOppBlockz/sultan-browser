'use strict';
// Source-only assertions. Actual rendering and performance require Chromium.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const reader=read('reader.js'),error=read('error.html');
const r=reader.slice(reader.indexOf('/* Static, theme-specific details;'),reader.indexOf('/* On paper:'));
const e=error.slice(error.indexOf('/* A quiet, anchored card.'),error.indexOf('</style>'));
assert(r.length>200&&e.length>200);
for(const css of [r,e]){
 assert.match(css,/forced-colors: none/);
 assert.doesNotMatch(css,/\banimation\s*:|\btransform\s*:/);
}
for(const theme of ['trace','light','sepia'])assert(r.includes('data-theme='+theme));
assert.match(r,/\.body a/);
assert.match(e,/data-look="trace light"/);
assert.match(e,/not\(\[data-plain\]\)/);
assert.match(e,/pointer-events: none/);
assert.match(error,/id="retry"/);
assert.match(reader,/root.adoptedStyleSheets = \[sheet\]/);
assert.match(reader,/\.bar \{ display:none \}/);
console.log('PASS static reader/error styles, decoy and forced-color guards, existing action and print hooks.');
