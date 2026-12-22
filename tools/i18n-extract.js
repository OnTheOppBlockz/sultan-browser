// Collects Sultan's English interface texts into i18n-src/en.txt (one per line), for translating.
// Run: node tools/i18n-extract.js   (keeps the order of an existing en.txt and adds new texts at the end)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const found = new Set();
// not interface text (names, units, code the filters let through) / short words the filters drop but you do see
const EXCLUDE = new Set(['Google', 'DuckDuckGo', 'Brave Search', 'Bing', 'Startpage', 'Firefox', 'Discord', 'Telegram', 'WhatsApp', 'Spotify', 'Twitch', 'Instagram',
  'Wikipedia', 'BBC News', 'English', 'en-US', 'ArrowDown', 'ArrowUp', 'Escape', 'Control', 'Meta', 'Space', 'CommandOrControl', 'CapsLock', 'Backspace',
  'not a picture', ':hover', 's own boxes, like GX', 'image/jpeg', 'Sultan', 'Sultan backup ', 'CPU', 'Ctrl+Tab, Ctrl+1\u20139', 'F5, Alt+\u2190 / \u2192', 'Mono', 'Retro', 'Aurora']);
const INCLUDE = ['camera', 'microphone', 'notifications', 'and', 'allowed', 'blocked', 'Undo', 'Redo', 'Cut', 'Paste', 'Select all', 'weak', 'okay', 'strong', 'Password strength: ', 'Your favorites show up here. Press ', ' on any page to add one.'];
const add = (s) => {
  if (typeof s !== 'string') return;
  if (/<\/?b>/.test(s)) { for (const p of s.split(/<\/?b>/)) add(p); return; }
  if (EXCLUDE.has(s.trim()) || /^(ts-row|drag-cover|fav |btn |row |label |field |sw |wp |shader |side-btn|badge |hint |tile |add-login)/.test(s.trim()) || /^[\d.]+ ?(GB|KB|MB|Mbit\/s)$|^ (GB|KB|MB)$/.test(s.trim())
    || /^(hsl\(|url\(|rgba\(|:scope|" stroke|"\/>|\(prefers|[a-z]+\/[a-z+.-]+,|[a-z]+\/[a-z0-9.+-]+$)/.test(s.trim()) || /\w\[[\w-]+[=\]]/.test(s) || /^(page data|performer link|type to replace|wp-add|row wp-row|hint about|row tour-end|row af-row|label notranslate|row end)/.test(s.trim())) return;
  s = s.replace(/\s+/g, ' ');
  const t = s.trim();
  if (!t || t.length < 2 || !/[A-Za-z]{2}/.test(t)) return;
  if (/^(https?:|file:|data:|chrome|sultan-|#|\.\S|\/|<|\{|\[|@)/.test(t)) return;
  if (/=>|;\s*$|\$\{|\bfunction\b|\breturn\b|\bconst\b|\bdocument\.|\bwindow\.|\.js$|\.html|\bpx\b|!important|::|\\[ux]|^[a-z]+[A-Z]\w*$|^[\w-]+:[\w-]|[{}]|\|\||&&/.test(t)) return;
  if (/^[a-z0-9_.-]+$/.test(t)) return;          // identifiers, ids, classes, file names
  if (/^[A-Z0-9_]+$/.test(t) && t.length > 4) return; // CONSTANTS
  if (/^[\w-]+(\s*[,>+~]\s*[\w.#\[\]=":-]+)+$/.test(t) && !/ [a-z]+ [a-z]+/.test(t)) return; // selectors
  if (/^(Ctrl|Alt|Shift|F\d|Esc|Enter)\b[\w+ /\u2190-\u2193\u2212\[\]\u2013-]*$/.test(t)) return; // key names
  if (/^[^a-z]*$/.test(t) && !/[A-Z][A-Z]/.test(t)) return;
  found.add(s.startsWith(' ') || s.endsWith(' ') ? s : t);
};
const decodeHtml = (s) => s.replace(/&rsquo;/g, '\u2019').replace(/&lsquo;/g, '\u2018').replace(/&hellip;/g, '\u2026').replace(/&nbsp;/g, ' ').replace(/&#x27;|&#39;/g, '\'').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const unescapeJs = (s) => s.replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\n/g, ' ').replace(/\\(['"`\\])/g, '$1');

for (const f of ['index.html', 'lock.html', 'start.html', 'error.html', 'start-decoy.html', 'sleep.html']) {
  let s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  s = s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<!--[\s\S]*?-->/g, '');
  for (const m of s.matchAll(/>([^<>]+)</g)) add(decodeHtml(m[1]));
  for (const m of s.matchAll(/\b(?:title|placeholder|aria-label|alt|data-tip)="([^"]+)"/g)) add(decodeHtml(m[1]));
  const t = s.match(/<title>([^<]*)<\/title>/); if (t) add(t[1]);
}
// JS: plain string literals (and the prose pieces of template literals)
const JS = { 'renderer.js': 'all', 'lock.js': 'all', 'start.js': 'all', 'error.js': 'all', 'main.js': 'ui' };
for (const name of fs.readdirSync(ROOT).sort()) {
  if (/^renderer-.*\.js$/.test(name)) JS[name] = 'all';
  if (/^main-.*\.js$/.test(name)) JS[name] = 'ui';
}
for (const [f, how] of Object.entries(JS)) {
  let s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  s = s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (how === 'ui') {
    // main process: only texts that reach you (menus, toasts, dialogs, errors shown in the window, T(...))
    const hit = /(?:\b(?:notify|T|toast|registerFailure|fail)\(|\b(?:label|title|name|error|message|detail|buttons?|reason|text)\s*:)/;
    for (const line of s.split('\n')) {
      const m = line.match(hit);
      if (!m) continue;
      for (const q of line.slice(m.index).matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) add(unescapeJs(q[1]));
    }
    continue;
  }
  for (const m of s.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) add(unescapeJs(m[1] !== undefined ? m[1] : m[2]));
  for (const m of s.matchAll(/`((?:[^`\\]|\\.)*)`/g)) {
    if (/[;{}]\s*$|=>|<style|querySelector/.test(m[1])) continue;
    for (const piece of m[1].split(/\$\{[^}]*\}/)) add(unescapeJs(piece));
  }
}
for (const x of INCLUDE) found.add(x);
const out = path.join(ROOT, 'i18n-src', 'en.txt');
let old = [];
try { old = fs.readFileSync(out, 'utf8').split('\n').filter((l) => l.length); } catch { /* first run */ }
const enc = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
const have = new Set(old);
const list = old.concat([...found].map(enc).filter((s) => !have.has(s)));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, list.join('\n') + '\n');
console.log(list.length + ' texts (' + (list.length - old.length) + ' new), ' + list.reduce((n, l) => n + l.length, 0) + ' characters');
