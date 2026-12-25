// The window's code, its styles and the main process are each spread over several files. Tests that read the
// source get the parts here in the order they load, as one text: source('renderer.js'), source('styles.css').
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
function parts(name, root = ROOT) {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (name === 'renderer.js') { const all = [...page.matchAll(/<script src="([\w-]+\.js)"/g)].map((m) => m[1]); return all.slice(all.indexOf('renderer.js')); }
  if (name === 'styles.css') return [...page.matchAll(/href="(styles[\w-]*\.css)"/g)].map((m) => m[1]);
  return [name];
}
module.exports = (name, root = ROOT) => parts(name, root).map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('');
module.exports.parts = parts;
