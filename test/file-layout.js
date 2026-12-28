// The app's files: everything it loads is in the installer, and no file grows back into one that nobody can work in.
// Run: node test/file-layout.js
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const packed = require('../package.json').build.files;
const shipped = (f) => packed.includes(f) || packed.some((p) => (p === '*.html' && /^[\w-]+\.html$/.test(f)) || (p.endsWith('/**/*') && f.startsWith(p.slice(0, -4))));
const missing = [];
const want = (from, f) => { if (!shipped(f) || !fs.existsSync(path.join(ROOT, f))) missing.push(from + ' needs ' + f); };
for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith('.html'))) for (const m of read(f).matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)) want(f, m[1]);
const scripts = packed.filter((f) => /^[\w-]+\.js$/.test(f));
for (const f of scripts) for (const m of read(f).matchAll(/require\('\.\/([\w-]+)(?:\.js)?'\)/g)) want(f, m[1] + '.js');
assert.deepEqual(missing, []);
// main.js still holds the vault, the lock and the windows; everything else has its own file
const LIMIT = { 'main.js': 120000 };
const big = [...scripts, ...packed.filter((f) => f.endsWith('.css'))].map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r/g, '').length] /* the same on Windows */).filter(([f, n]) => n > (LIMIT[f] || 60000));
assert.deepEqual(big, [], 'split these files by topic instead of raising the limit');
// One character beyond Latin-1 and the engine keeps the whole script at double size, in every page and every frame
for (const f of scripts.filter((f) => /-preload\.js$/.test(f))) assert.ok(!/[^\x00-\xff]/.test(read(f)), f + ': write such characters as \\u escapes');
console.log('PASS  every file is in the installer and none is too big');
// the licenses of everything inside Sultan have to ship with it
require('node:child_process').execFileSync(process.execPath, [path.join(ROOT, 'tools', 'notices.js'), '--check'], { stdio: 'inherit' });
