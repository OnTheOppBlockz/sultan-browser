// The window's code, its styles and the main process are each spread over several files. Tests that read the
// source get the parts here in the order they load, as one text: source('renderer.js'), source('styles.css').
// source('main.js') puts each module back where main.js loads it, without the ctx. that shares main.js's own names.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
function parts(name, root = ROOT) {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (name === 'renderer.js') { const all = [...page.matchAll(/<script defer src="([\w-]+\.js)"/g)].map((m) => m[1]); return all.slice(all.indexOf('renderer.js')); }
  if (name === 'styles.css') return [...page.matchAll(/href="(styles[\w-]*\.css)"/g)].map((m) => m[1]);
  return [name];
}
const MODULE = /^.*require\('\.\/([\w-]+)'\)\(ctx\);\n/gm;
function mainProcess(root) {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n'); // (a checkout on Windows)
  return read('main.js').replace(MODULE, (line, f) => read(f + '.js').split('module.exports = (ctx) => {\n')[1]
    .replace(/(\nreturn \{.*\};\n)?\};\n$/, '').replace(/\bctx\./g, ''));
}
module.exports = (name, root = ROOT) => (name === 'main.js' ? mainProcess(root) : parts(name, root).map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join(''));
module.exports.parts = parts;
module.exports.mainFiles = (root = ROOT) => ['main.js', ...[...fs.readFileSync(path.join(root, 'main.js'), 'utf8').matchAll(MODULE)].map((m) => m[1] + '.js')];
