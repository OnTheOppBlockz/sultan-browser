// node test/style-dead-cascade.js [path-to-Chromium]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const candidate = read('trace.css');
const dead = 'html[data-shell-theme=trace] #modal { background: rgba(0, 0, 0, .8); }';
const winner = 'html[data-shell-theme=trace] #modal { background: rgba(0, 0, 0, .72); }';
const anchor = 'html[data-shell-theme=trace] ::-webkit-scrollbar-thumb';
assert(!candidate.includes(dead));
assert.equal(candidate.split(winner).length, 2);
assert.equal(candidate.split(anchor).length, 2);
const baseline = candidate.replace(anchor, dead + '\n' + anchor);
// Identical selectors, same shorthand, valid literal colors, unconditional
// unlayered author declarations. Later source order dominates in every state.
const clean = baseline.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
function depthAt(needle) {
  const pos = clean.indexOf(needle);
  assert(pos >= 0);
  let depth = 0;
  for (const c of clean.slice(0, pos)) { if (c === '{') depth++; if (c === '}') depth--; }
  return depth;
}
assert.equal(depthAt(dead), 0);
assert.equal(depthAt(winner), 0);
assert(clean.indexOf(dead) < clean.indexOf(winner));
assert.equal(dead.split('{')[0], winner.split('{')[0]);
assert(!/!important/.test(dead + winner));
assert(!/@(?:layer|scope)\b/.test(clean));
assert.equal(baseline.replace(dead + '\n', ''), candidate);
console.log('PASS static identical-selector background dominance');

async function browserCheck(exe) {
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: exe, pipe: true });
  const files = [...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
  assert(files.includes('trace.css'));
  const allCSS = trace => files.map(f => f === 'trace.css' ? trace : read(f)).join('\n');
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  let count = 0;
  try {
    for (const look of ['trace', 'dark', 'light']) {
      for (const plain of [false, true]) {
        for (const forced of ['none', 'active']) {
          for (const corners of ['sharp', 'soft', 'round']) {
            await cdp.send('Emulation.setEmulatedMedia', { features: [
              {name: 'forced-colors', value: forced}, {name: 'prefers-reduced-motion', value: 'reduce'}
            ]});
            const snapshot = async trace => {
              await page.setContent('<!doctype html><html data-shell-theme="'+look+'" data-corners="'+corners+'" data-motion="off"><head><style>'+allCSS(trace)+'</style></head><body class="'+(plain?'plain':'')+'"><div id="modal"><div class="card"><button class="btn">OK</button><input class="field"><input type="checkbox" class="sw" checked></div></div></body></html>');
              return page.evaluate(() => [...document.querySelectorAll('#modal, .card, .btn, .field, .sw')].map(e => {
                const s = getComputedStyle(e);
                return [...s].map(k => [k, s.getPropertyValue(k)]);
              }));
            };
            assert.deepEqual(await snapshot(candidate), await snapshot(baseline), [look, plain, forced, corners].join('/'));
            count++;
          }
        }
      }
    }
  } finally { await browser.close(); }
  console.log('PASS '+count+' actual Chromium computed-style comparisons');
}
if (process.argv[2]) browserCheck(process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
else console.log('Computed-style browser check NOT RUN (pass Chromium executable)');
