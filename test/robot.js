// A robot that clicks, types, drags and scrolls at random through the whole browser window and reports every error.
// Run: node test/robot.js [seconds] [seed]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start } = require('./app');
const SECONDS = Number(process.argv[2]) || 60; let seed = Number(process.argv[3]) || 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const server = http.createServer((req, res) => {
  if (req.url === '/file') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="a.bin"' }); return res.end(Buffer.alloc(200000)); }
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><title>Page ' + req.url + '</title><a target="_blank" href="/b' + Date.now() % 50 + '">new</a> <a href="/file">file</a><p>' + 'words and more words '.repeat(200) + '</p><input type="password"><input>');
});
// never pressed: they end the run or open Windows dialogs the robot can't close
const AVOID = /btn-lock|btn-shield|lock|import|export|folder|choose|picture|restart|delete|wipe|erase|reset|backup|snapshot-save|install|quit|close sultan|default browser|sync/i;
const KEYS = ['Escape', 'Escape', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'a', '1', ' '];
const HOT = ['new-tab', 'close-tab', 'reopen-tab', 'next-tab', 'prev-tab', 'find', 'palette', 'history', 'downloads', 'add-fav', 'favs', 'zoom-in', 'zoom-out', 'zoom-reset', 'reader', 'tab-search', 'focus-url', 'back', 'forward', 'reload', 'home', 'snapshot', 'theater', 'bookmark-bar'];
function robotComplete(lostAnswer, now, end, completed) {
  return !lostAnswer && now >= end && completed > 0;
}
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-robot-')));
  const m = await s.unlock('robot-test-12', true);
  if (process.env.SIDE) await m.evaluate(() => saveSetting({ tabPosition: 'side' }));
  await m.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  const errors = new Map(); let last = '';
  const note = (kind, text) => { const k = kind + ': ' + String(text).split('\n').slice(0, 3).join(' | ').slice(0, 400); if (!errors.has(k)) errors.set(k, last); };
  m.on('pageerror', (e) => note('window', e.stack || e.message));
  m.on('console', (c) => { if (c.type() === 'error' && !/ERR_|Failed to load resource/.test(c.text())) note('console', c.text()); });
  m.on('dialog', (d) => d.dismiss().catch(() => {}));
  await m.evaluate(() => { addEventListener('unhandledrejection', (e) => console.error('unhandled ' + (e.reason && e.reason.stack || e.reason))); });
  await m.evaluate((u) => { for (const p of ['/1', '/2', '/3']) newTab(u + p); }, site);
  const known = await m.evaluate((all) => all.filter((k) => typeof HOTKEYS !== 'undefined' && HOTKEYS[k]).concat(Object.keys(HOTKEYS).filter((k) => !/lock|panic|boss|quit|print|save|export|file|video|pip|pdf|fullscreen|fresh/.test(k))), HOT);
  const end = Date.now() + SECONDS * 1000; let n = 0, completed = 0, lostAnswer = false;
  // The test tool can lose the answer to a click or key when the page under it is replaced at that moment. That is only
  // a fault of Sultan if the window or the page no longer reacts. true: answered, false: lost (this run ends there)
  const answered = async (doing, what) => {
    if (await Promise.race([doing.then(() => true), sleep(6000)])) return true;
    doing.catch(() => {});
    lostAnswer = true;
    const alive = await Promise.race([m.evaluate(async () => { await window.sultan.filters(); return [getSelection().type, document.activeElement?.tagName + '#' + document.activeElement?.id, document.elementsFromPoint(innerWidth / 2, innerHeight / 2).slice(0, 2).map((e) => e.tagName + '#' + e.id).join(), current().view && safeUrl(current().view).slice(0, 60)].join(' '); }), sleep(4000).then(() => 'the window does not answer')]).catch((e) => e.message);
    const page = await Promise.race([m.evaluate(() => (safeUrl(current().view) ? current().view.executeJavaScript('document.readyState') : 'stopped before it loaded')), sleep(4000).then(() => '')]).catch(() => '');
    if (page && /^None|^Range|^Caret/.test(alive)) console.log('  (lost an answer after ' + last + ', window and page are still fine: ' + page + ')');
    else note('stuck', what + ': ' + alive + ' | page ' + page);
    return false;
  };
  while (Date.now() < end) {
    n++; const r = rnd(), began = Date.now();
    try {
      if (r < .5) {
        const what = await m.evaluate((x, avoid) => {
          const bad = new RegExp(avoid, 'i');
          const all = [...document.querySelectorAll('button, .tab, select, input, [role=option], .gm-item, a, .open')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 3 && b.height > 3 && b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1 && !e.disabled && !e.closest('[inert]') && !bad.test([e.id, e.title, e.textContent.slice(0, 60), e.getAttribute('aria-label')].join(' ')); });
          const e = all[Math.floor(x * all.length)]; if (!e) return null;
          const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, t: e.tagName, name: (e.id || e.title || e.textContent || e.className).slice(0, 50) };
        }, rnd(), AVOID.source);
        if (!what) continue;
        last = 'click ' + what.t + ' ' + what.name;
        if (what.t === 'SELECT') await m.evaluate((p, x) => { const e = document.elementFromPoint(p.x, p.y)?.closest('select'); if (e && !/language|dns/i.test(e.id)) { e.selectedIndex = Math.floor(x * e.options.length); e.dispatchEvent(new Event('change', { bubbles: true })); } }, what, rnd());
        else if (!(await answered(m.mouse.click(what.x, what.y, { button: rnd() < .04 && !/tab/i.test(what.name) ? 'middle' : 'left' }), 'click'))) break;
      } else if (r < .7) { const k = pick(known); last = 'shortcut ' + k; await m.evaluate((k) => { HOTKEYS[k](); }, k); }
      else if (r < .85) { const k = pick(KEYS); last = 'key ' + k; if (!(await answered(m.keyboard.press(k), 'key'))) break; }
      else if (r < .93) { last = 'typing'; if (!(await answered(m.keyboard.type(pick(['hello', '12*3', site + '/x', 'пример', '%%<b>', '日本']), { delay: 5 }), 'typing'))) break; }
      else { last = 'drag '; const w = await m.evaluate(() => [innerWidth, innerHeight]); const at = [rnd() * w[0], rnd() * 90]; if (await m.evaluate((x, y) => { getSelection().removeAllRanges(); return !!document.elementFromPoint(x, y)?.closest('[draggable=true], a, input, textarea') || document.elementFromPoint(x, y)?.matches('.top, .tabs'); }, ...at)) continue; last += await m.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + ' ' + (e.id || e.className) : 'nothing'; }, ...at); const to = [rnd() * w[0], rnd() * w[1]]; if (await m.evaluate((x, y) => document.elementFromPoint(x, y)?.localName === 'webview', ...to)) continue; // the test tool can't let go of the mouse over a page (test/gestures.js can)
        const dragging = (async () => { await m.mouse.move(...at); await m.mouse.down(); await m.mouse.move(...to, { steps: 6 }); await m.mouse.up(); return true; })();
        if (!(await answered(dragging, 'drag from ' + at.map(Math.round) + ' to ' + to.map(Math.round)))) break; }
      completed++;
      await sleep(40 + rnd() * 120);
      if (Date.now() - began > 3000) note('slow', Math.round((Date.now() - began) / 1000) + ' s');
      if (n % 25 === 0) {
        const bad = await m.evaluate(() => { const out = []; if (!tabs.length) out.push('no tabs'); if (!current()) out.push('no current tab'); if (tabs.length !== document.querySelectorAll('#tabs .tab').length) out.push('strip differs'); if (document.querySelectorAll('.spark').length > 20) out.push('sparks pile up'); if (tabs.length > 30) while (tabs.length > 5) closeTab(tabs[tabs.length - 1].id); return out; });
        for (const b of bad) note('state', b);
        for (const l of s.log.split('\n')) if (/TypeError|ReferenceError|Uncaught|UnhandledPromise|assert/i.test(l) && !/ERR_|dbus/.test(l)) note('main', l);
      }
    } catch (e) { if (/detached|Session closed|Target closed|not open/i.test(e.message)) { note('window', 'the window closed: ' + e.message); break; } if (Date.now() - began > 3000) note('slow', Math.round((Date.now() - began) / 1000) + ' s ' + e.message); else if (!/Node is|timeout/i.test(e.message)) note('robot', e.message); }
  }
  const complete = robotComplete(lostAnswer, Date.now(), end, completed);
  if (!complete) console.log('INCOMPLETE  after ' + Math.round(SECONDS - (end - Date.now()) / 1000) + ' of ' + SECONDS + ' s; ' + completed + ' completed actions');
  console.log(n + ' actions, ' + errors.size + ' different problems');
  for (const [e, after] of errors) console.log('FAIL  ' + e + '\n      after: ' + after);
  if (!errors.size && complete) console.log('All checks passed');
  await s.kill(); process.exit(errors.size || !complete ? 1 : 0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
