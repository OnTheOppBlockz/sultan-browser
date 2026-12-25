// Runs every command in the Sultan menu, opens every panel and settings page and flips every switch twice: nothing may
// fail behind the scenes. Run: node test/every-command.js [folder for pictures]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PICTURES = process.argv[2];
const PAGE = '<!doctype html><title>Harbour news</title><body style="font:18px sans-serif;max-width:800px;margin:40px auto"><h1>The harbour opens again</h1>'
  + '<p>After two winters of repairs the old harbour is open. Boats came in from early morning.</p>'.repeat(12) + '<video src="/v" width="320" height="180"></video>';
(async () => {
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(PAGE); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-commands-'));
  const s = await start(path.join(dir, 'data'), { env: { SULTAN_DIALOG_PATH: path.join(dir, 'page.html'), SULTAN_DOWNLOAD_DIR: dir } });
  const m = await s.unlock('command-test-12', true), E = (f, ...a) => m.evaluate(f, ...a);
  if (process.env.SIDE) await E(() => saveSetting({ tabPosition: 'side' }));
  const problems = [];
  m.on('pageerror', (e) => problems.push(e.message));
  m.on('console', (c) => { if (c.type() === 'error' && !/ERR_|Failed to load resource/.test(c.text())) problems.push(c.text()); });
  m.on('dialog', (d) => d.dismiss().catch(() => {}));
  await E(() => { addEventListener('unhandledrejection', (e) => console.error('unhandled ' + (e.reason?.stack || e.reason))); });
  const clean = () => { const found = [...problems.splice(0), ...s.log.split('\n').filter((l) => /TypeError|ReferenceError|UnhandledPromise/.test(l))]; s.log = ''; return found.length ? found.map((p) => p.slice(0, 300)) : true; };
  const picture = async (name) => { if (PICTURES) await m.screenshot({ path: path.join(PICTURES, name.replace(/\W+/g, '-') + '.png') }); };
  const reset = () => E(() => { closeModal(); closePanel(); closeQuick(); closeGxMenu(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  await E((u) => { newTab(u); }, site); await sleep(2500);
  // Not run: they end the test or open a Windows dialog nobody closes
  const labels = (await E(() => { const all = []; menuEntries((label) => all.push(label)); return all; })).filter((l) => !/^(Lock|Close Sultan|Panic|Fresh start|Print|Full screen)/i.test(l));
  for (const label of labels) await step('menu: ' + label, async () => {
    await E((u) => { if (!/^http/.test(safeUrl(current().view))) newTab(u); }, site); await sleep(150);
    await E((l) => { let run; menuEntries((label, _keys, fn) => { if (label === l) run = fn; }); run(); }, label); await sleep(900);
    await picture('menu ' + label); await reset(); return clean();
  });
  await step('saving a page says so', async () => { await E((u) => { newTab(u); }, site); await sleep(1500); await E(() => savePage()); await sleep(300); const said = await E(() => document.body.textContent.includes('HTML')); return clean() === true && said; });
  for (const button of await E(() => [...document.querySelectorAll('.side-btn[data-panel]')].map((b) => b.id))) await step('panel: ' + button, async () => { await E((id) => document.getElementById(id).click(), button); await sleep(500); await picture('panel ' + button); await reset(); return clean(); });
  for (const page of await E(() => Object.keys(SETTINGS_PAGES))) await step('settings: ' + page, async () => {
    await E((p) => { settings.settingsCategory = p; document.getElementById('btn-settings').click(); }, page); await sleep(700); await picture('settings ' + page); await reset(); return clean(); });
  await step('every switch, on and off again', async () => {
    const keys = await E(() => [...new Set([...TOGGLES, ...QUICK_SWITCHES].filter(Array.isArray).map(([k]) => k))]);
    for (const k of keys) for (let i = 0; i < 2; i++) { await E((k) => saveSetting({ [k]: !settings[k] }), k); await sleep(60); const bad = clean(); if (bad !== true) return [k, bad]; }
    return keys.length > 10;
  });
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
