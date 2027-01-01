// Every function the window can call gets nonsense. Sultan must stay up, keep what is saved and report no internal error.
// node test/nonsense.js (needs a screen)
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('node:assert/strict');
// Run the isolated argument-contract checks before opening the desktop test app.
require('node:child_process').execFileSync(process.execPath, [path.join(__dirname, 'nonsense-contract-350.js')], { stdio: 'inherit' });
const { start, sleep } = require('./app');
// These close, lock or erase on purpose, or open a window of Windows itself
const SKIP = /^(on[A-Z]|restart|quit|lock$|wipeNow|eraseAll|erase|installUpdate|setupPassword|exportPage|print|snapshot|capture|importBookmarks|exportBookmarks|backupImport|backupExport|loginsImport|loginsDeleteCsv|videosImport|videosExport|extInstall|wallpaper|devtools|setDuress|changePassword|recoveryCreate|recoveryRemove|syncStart|syncCode|syncStop|openExternal|comeForward|panic|boss|minimi|maximi|close|widevine|savedTabsRemove|loginsRemove|laterRemove|vaultRemove)/i;
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-nonsense-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"idleMinutes":0,"startupSwords":false}');
  let s = await start(dir);
  try {
    let m = await s.unlock('nonsense-12345', true); await sleep(900);
    const kept = () => m.evaluate(async () => { const i = await window.sultan.init(); return JSON.stringify([i.favorites.map((f) => f.url), (await window.sultan.loginsList()).map((l) => l.username), (await window.sultan.savedTabsList()).map((x) => x.name)]); });
    await m.evaluate(async () => {
      await window.sultan.vaultAdd({ title: 'Kept', url: 'https://kept.test/' });
      await window.sultan.loginsSave({ url: 'https://kept.test/', username: 'jo', password: 'x1234567' });
      await window.sultan.savedTabsSave({ name: 'Kept', tabs: [{ url: 'https://kept.test/', title: 'Kept' }] });
    });
    const before = await kept();
    const res = await m.evaluate(async (skip) => {
      const no = new RegExp(skip, 'i'), names = Object.keys(window.sultan).filter((n) => typeof window.sultan[n] === 'function' && !no.test(n));
      const bad = [[], [null], [undefined, undefined], [NaN], [-1], [1e308], [''], ['x'.repeat(20000)], ['../../../etc/passwd'], ['__proto__'], [{}], [[]], [[null, 1, {}]], [{ url: 'javascript:alert(1)', title: {}, id: [] }], [{ __proto__: null, constructor: 1, length: -1 }], [true, false, {}], [1, 'x', null, []], [Symbol.iterator.toString(), { a: { b: { c: [] } } }]];
      const slow = [], broken = [];
      for (const n of names) for (const args of bad) {
        try {
          const r = window.sultan[n](...args);
          const v = await Promise.race([Promise.resolve(r), new Promise((ok) => setTimeout(ok, 1500, 'SLOW'))]);
          if (v === 'SLOW') { slow.push(n); break; }
        } catch (e) { if (/TypeError|ReferenceError|RangeError|Cannot read|is not a function|not iterable/.test(e.message)) broken.push(n + ': ' + e.message.slice(0, 160)); }
      }
      return { count: names.length, slow, broken: [...new Set(broken)] };
    }, SKIP.source);
    console.log('called', res.count, 'functions; no answer within 1.5 s:', res.slow.join(', ') || 'none');
    for (const b of res.broken) console.log('  refused:', b);
    assert.equal(await kept(), before, 'favorites, logins and saved tabs are as before');
    const inside = s.log.split('\n').filter((l) => /Uncaught|TypeError|ReferenceError|UnhandledPromise/.test(l));
    for (const l of [...new Set(inside)].slice(0, 12)) console.log('  inside', l.slice(0, 200));
    assert.equal(s.errors.length, 0, s.errors.join(' | ')); // (a refused call is a fine answer)
    await s.kill(); s = await start(dir); m = await s.unlock('nonsense-12345'); await sleep(900);
    assert.equal(await kept(), before, 'and after a restart');
    console.log('PASS nonsense: Sultan stayed up and kept everything');
  } finally { await s.kill().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
