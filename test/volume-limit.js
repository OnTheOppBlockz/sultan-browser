// A lower volume limit also counts for what already plays. Run: node --test test/volume-limit.js
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const src = require('./source')('renderer.js');
const at = src.indexOf('const capScript ='), code = src.slice(at, src.indexOf('})()`;', at) + 6);
const capScript = vm.runInNewContext(code + '\ncapScript');
test('lowering the limit turns playing media down at once, raising it leaves it alone', () => {
  const media = { volume: 1, addEventListener() {} };
  const page = { Symbol, Object, document: { documentElement: {}, querySelectorAll: () => [media] }, MutationObserver: class { observe() {} } };
  page.window = page; vm.createContext(page);
  for (const [limit, expected] of [[60, 0.6], [30, 0.3], [80, 0.3]]) { vm.runInContext(capScript(limit), page); assert.equal(media.volume, expected); }
});
