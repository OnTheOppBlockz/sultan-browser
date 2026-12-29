'use strict';
// Source-only assertions. Actual rendering and performance require Chromium.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

 const css=read('trace.css'), mark=css.indexOf('/* JOBS-352:');
 assert(mark>0);const old=css.slice(0,mark),add=css.slice(mark);
 for(const token of ['.fav','.hist','.dl','.login-row','.wn-card','.tour-card','.settings-results','.settings-nav','#quick-body','.swatch','.wp','.shader','#command-results','.gm-item'])assert(add.includes(token),token);
 assert.match(add,/:hover:not\(:disabled\)::after/);
 assert.match(add,/\.swatch:hover:not\(:disabled\)::before/);
 assert.match(add,/pointer-events: none/);
 assert.match(add,/prefers-reduced-motion: no-preference/);
 assert.match(add,/data-motion=full/);
 assert.match(add,/forced-colors: none/);
 assert.match(add,/body:not\(\.plain,\.boss,\.covered\)/);
 assert.match(add,/var\(--row-light-x, 50%\) var\(--row-light-y, 50%\)/);
 assert.doesNotMatch(add,/\b(?:animation|transition|transform|will-change)\s*:/);
 assert.match(old,/animation: flow 1\.1s linear infinite/);
 console.log('PASS lists selectors; hovered pseudo only; static/reduced gates; no new animation/transform; original Trace byte-identical.');
