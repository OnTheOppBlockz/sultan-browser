// Real catalogue build, disposable copies only. No generated or source catalogue edits.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const languages = ['af', 'en-GB']; // Full catalogue and sparse English overlay.
function fixture(t, eol, malformed = false) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-i18n-eol-'));
  t.after(() => fs.rmSync(temp, {recursive:true, force:true}));
  fs.mkdirSync(path.join(temp, 'tools'));
  fs.mkdirSync(path.join(temp, 'i18n-src'));
  fs.copyFileSync(path.join(root, 'tools/i18n-build.js'), path.join(temp, 'tools/i18n-build.js'));
  fs.copyFileSync(path.join(root, 'i18n-core.js'), path.join(temp, 'i18n-core.js'));
  for (const lang of ['en', ...languages]) {
    const lf = fs.readFileSync(path.join(root, 'i18n-src', lang + '.txt'), 'utf8').replace(/\r\n/g, '\n');
    let ix = 0;
    let text = lf.replace(/\n/g, () => eol === 'mixed' ? (++ix % 2 ? '\r\n' : '\n') : eol);
    if (malformed && lang === 'af') text += '\nnot a numbered translation\n';
    fs.writeFileSync(path.join(temp, 'i18n-src', lang + '.txt'), text);
  }
  const result = spawnSync(process.execPath, [path.join(temp, 'tools/i18n-build.js'), ...languages],
    {cwd:temp, encoding:'utf8', timeout:15000});
  return {temp,result};
}
for (const [label, eol] of [['LF','\n'],['CRLF','\r\n'],['mixed','mixed']]) {
  test(label + ' source checkout rebuilds byte-identical tracked dictionaries', t => {
    const {temp,result} = fixture(t,eol);
    assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
    for (const lang of languages) {
      const expected = fs.readFileSync(path.join(root,'i18n',lang+'.json'));
      const actual = fs.readFileSync(path.join(temp,'i18n',lang+'.json'));
      assert.ok(actual.equals(expected), lang + ' generated dictionary differs from tracked bytes');
    }
  });
}
test('malformed numbered input is still rejected', t => {
  const {result} = fixture(t,'\r\n',true);
  assert.equal(result.status,1);
  assert.match(result.stdout,/has no number/);
});
