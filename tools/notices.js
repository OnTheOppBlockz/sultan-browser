'use strict';
// Writes notices.html: every package that ships inside Sultan, with its copyright and full license text.
// Run `node tools/notices.js` after changing dependencies; `--check` (test/file-layout.js) fails when it is out of date.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const APACHE = fs.readFileSync(path.join(__dirname, 'licenses', 'Apache-2.0.txt'), 'utf8').trim();
const MIT = (who) => `MIT License

Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const packages = Object.entries(JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).packages)
  .filter(([dir, p]) => dir && !p.dev && fs.existsSync(path.join(root, dir)))
  .map(([dir, p]) => {
    const folder = path.join(root, dir), info = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const texts = fs.readdirSync(folder).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f) && fs.statSync(path.join(folder, f)).isFile()).sort()
      .map((f) => fs.readFileSync(path.join(folder, f), 'utf8').trim());
    // Some packages only name their license, or point to it: the full text belongs to it all the same
    const license = p.license || String(info.license), who = info.author?.name || String(info.author || '');
    if (license === 'Apache-2.0' && !texts.some((x) => x.includes('TERMS AND CONDITIONS FOR USE'))) texts.push(APACHE);
    if (license === 'MIT' && !texts.length) texts.push(MIT(who));
    const repo = String(info.repository?.url || info.repository || info.homepage || '').replace(/^git\+/, '').replace(/^git:/, 'https:').replace(/\.git$/, '');
    return { name: dir.split('node_modules/').pop(), version: p.version, license: p.license || String(info.license), repo, author: info.author?.name || String(info.author || ''), texts };
  }).sort((a, b) => (a.name < b.name ? -1 : 1));
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>Open-source licenses</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 16px 18px; background: #0b0a0f; color: #e9e6f0; font: 14px/1.55 "Segoe UI", system-ui, sans-serif; }
  p { max-width: 70ch; }
  details { border-top: 1px solid #38334a; }
  summary { padding: 9px 0; cursor: pointer; }
  summary:focus-visible { outline: 2px solid #c4b5fd; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.5 Consolas, monospace; color: #c9c4d6; }
  h1 { font-size: 1.5rem; margin: 0 0 10px; }
  h2 { font-size: 1.15rem; margin: 20px 0 6px; }
  li { margin: 4px 0; overflow-wrap: anywhere; }
  @media (prefers-color-scheme: light) {
    :root { color-scheme: light; }
    body { background: #fff; color: #24202b; }
    details { border-color: #b7adbf; }
    pre { color: #433c4d; }
    summary:focus-visible { outline-color: #56379b; }
  }
</style>
</head>
<body>
<h1>Open-source credits</h1>
<p>Thank you to the people who make Sultan's browser engine, libraries and protection lists.</p>
<h2>Browser engine</h2>
<ul>
<li>Electron: https://github.com/electron/electron; castLabs builds: https://github.com/castlabs/electron-releases</li>
<li>Chromium: https://chromium.googlesource.com/chromium/src; Node.js: https://github.com/nodejs/node; FFmpeg: https://ffmpeg.org/</li>
</ul>
<p>Read LICENSE.electron.txt and LICENSES.chromium.html in the installed application folder for the engine notices. Google Widevine is a separate proprietary component.</p>
<h2>Protection lists</h2>
<ul>
<li>EasyList, EasyPrivacy and regional EasyList contributors: https://easylist.to/</li>
<li>uBlock Origin and uAssets contributors: https://github.com/uBlockOrigin/uAssets</li>
<li>Peter Lowe: https://pgl.yoyo.org/adservers/; Fanboy: https://secure.fanboy.co.nz/</li>
<li>AdGuard and regional list maintainers: https://github.com/AdguardTeam/AdguardFilters</li>
<li>HaGeZi: https://github.com/hagezi/dns-blocklists</li>
</ul>
<p>Each list has its own authors and license; see the original list headers and project notices. The list sources are also recorded in Sultan's filter-lists.js and site-lists.js.</p>
<h2>Library licenses and source</h2>
<p>Expand the packages below for their copyright and license texts. For MPL 2.0 packages, the following package-version addresses and the upstream addresses in the notices help locate source. The MPL license is at https://www.mozilla.org/MPL/2.0/. Package links are not a guarantee of corresponding source availability.</p>
<details><summary>Package versions under MPL 2.0</summary><ul>
${packages.filter((p) => p.license === 'MPL-2.0').map((p) => `<li>${esc(p.name)} ${esc(p.version)}: https://www.npmjs.com/package/${esc(p.name)}/v/${esc(p.version)}</li>`).join('\n')}
</ul></details>
<h2>Full license notices</h2>
${packages.map((p) => `<details><summary>${esc(p.name)} ${esc(p.version)} (${esc(p.license)})</summary><pre>${esc([p.author, p.repo, ...p.texts].filter(Boolean).join('\n\n'))}</pre></details>`).join('\n')}
</body>
</html>
`;
const file = path.join(root, 'notices.html');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== html.replace(/\r\n/g, '\n')) { console.error('FAIL notices.html is out of date: run node tools/notices.js'); process.exit(1); }
  console.log(`PASS notices.html lists all ${packages.length} parts`);
} else { fs.writeFileSync(file, html); console.log(packages.length, 'parts,', Math.round(html.length / 1024), 'KB; without a license text:', packages.filter((p) => !p.texts.length).map((p) => p.name).join(', ') || 'none'); }
