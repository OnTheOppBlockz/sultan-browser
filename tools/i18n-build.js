// Builds i18n/<code>.json from i18n-src/<code>.txt (lines "N|translation", N = line number in i18n-src/en.txt).
// A translation keeps the English text's leading/trailing spaces automatically. Missing lines stay English.
// Run: node tools/i18n-build.js [code...]   (checks every file; exits 1 on a problem)
const fs = require('fs');
const path = require('path');
const { CODES } = require('../i18n-core.js');
const SRC = path.join(__dirname, '..', 'i18n-src');
const OUT = path.join(__dirname, '..', 'i18n');
const dec = (s) => s.replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
const readLines = file => fs.readFileSync(file, 'utf8').split(/\r?\n/);
const en = readLines(path.join(SRC, 'en.txt')).filter((l) => l.length).map(dec);
fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
const want = process.argv.slice(2);
for (const code of CODES) {
  if (code === 'en-US' || (want.length && !want.includes(code))) continue;
  const file = path.join(SRC, code + '.txt');
  if (!fs.existsSync(file)) { console.log(code + ': not translated yet'); continue; }
  const dict = {};
  const seen = new Set();
  const problems = [];
  for (const [i, raw] of readLines(file).entries()) {
    if (!raw.trim()) continue;
    const m = raw.match(/^(\d+)\|(.*)$/);
    if (!m) { problems.push('line ' + (i + 1) + ' has no number'); continue; }
    const n = Number(m[1]);
    if (n < 1 || n > en.length) { problems.push('number ' + n + ' out of range'); continue; }
    if (seen.has(n)) problems.push('number ' + n + ' twice');
    seen.add(n);
    const src = en[n - 1];
    const tr = dec(m[2]).trim();
    if (!tr) continue;
    const lead = src.match(/^\s*/)[0], trail = src.match(/\s*$/)[0];
    dict[src] = lead + tr + trail;
  }
  // texts of features that were taken out (the performer lookup, starting muted): not needed in new languages
  const RETIRED = new Set([63, 100, 138, 139, 140, 330, 331, 333, 423, 464, 465, 523]);
  for (const n of RETIRED) seen.add(n);
  const missing = en.length - seen.size;
  // en-GB only lists the texts spelt differently; everything else is a full translation
  if (missing && code !== 'en-GB') problems.push(missing + ' missing (first: ' + (en.findIndex((_, k) => !seen.has(k + 1)) + 1) + ')');
  if (problems.length) { bad++; console.log(code + ': ' + problems.slice(0, 6).join('; ')); }
  fs.writeFileSync(path.join(OUT, code + '.json'), JSON.stringify(dict));
  if (!problems.length) console.log(code + ': ' + Object.keys(dict).length + ' texts');
}
process.exit(bad ? 1 : 0);
