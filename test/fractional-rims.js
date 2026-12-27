'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = process.argv[2] || path.join(__dirname, '..');
const themes = fs.readFileSync(path.join(dir, 'styles-themes.css'), 'utf8');
const panels = fs.readFileSync(path.join(dir, 'styles-panels.css'), 'utf8');
const trace = fs.readFileSync(path.join(dir, 'trace.css'), 'utf8');
const zooms = [.9, 1, 1.1, 1.25, 1.5];
let count = 0;
function test(value, label) { assert.ok(value, label); count++; }
for (const dpr of [1.25, 1.5, 1.75]) {
  const match = themes.match(new RegExp(`@media \\(resolution: ${String(dpr).replace('.', '\\.') }dppx\\) \\{ :root \\{ --shell-device-pixel: ([.\\d]+)px;`));
  test(match, `device-unit declaration ${dpr}`);
  const unit = Number(match[1]);
  for (const zoom of zooms) {
    const quantum = unit / zoom;
    const actual = Math.round(1 / quantum) * quantum * dpr * zoom;
    const nominal = dpr * zoom;
    test(Math.abs(actual - Math.round(actual)) < 1e-6, 'decorative device width integral');
    test(Math.abs(actual - nominal) < .500001 && actual >= .999999, 'at most half physical pixel change and nonzero');
    console.log(`${dpr} × ${zoom}: ${nominal.toFixed(3)} → ${actual.toFixed(3)} device px`);
  }
}
test(themes.includes('@supports (width: round(nearest, 1px, 1px))'), 'unsupported CSS fallback');
test(themes.includes('body:not(.plain) { --shell-rim: round(nearest, 1px, var(--shell-device-pixel)); }'), 'unzoomed scope and plain exclusion');
test(themes.includes('calc(var(--shell-device-pixel) / var(--shell-scale, 1))'), 'zoomed compensation');
test(themes.includes('(forced-colors: none) and (resolution: 1.75dppx)'), 'forced colors excluded');
test((trace.match(/background-size: var\(--mark\) var\(--shell-rim, 1px\)/g)||[]).length===1, 'Trace corner gradients share width');
test(panels.includes('background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, .45)'), 'white thumb and dark edge unchanged');
test(panels.includes('outline: 2px solid var(--accent-text)') && trace.includes('outline: 2px solid Highlight'), 'focus and forced-colors not reduced');
test(trace.includes('stroke-width: 12') && trace.includes('clip-path: none'), 'SVG and geometry untouched');
console.log(`PASS ${count} arithmetic and CSS source assertions; no pixel rendering or native Windows claim`);
