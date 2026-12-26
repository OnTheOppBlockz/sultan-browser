// Many open tabs must not slow Sultan down while nobody touches it: asking a tab for its address or sound stops the
// window until the engine answers, so the checks that run every second may only ask the few tabs that need it.
// Run: node test/many-tabs.js [tabs]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep, step, done } = require('./app');
const COUNT = Number(process.argv[2]) || 30;
const until = async (fn, tries = 40) => { let v; for (let i = 0; i < tries; i++) { v = await fn(); if (v === true) return true; await sleep(250); } return v; };
function expectedTabsLoaded(expected) {
  try {
    const actual = tabs.map(t => t.view && !t.view.isLoading() ? t.view.getURL() : '');
    return expected.length > 0 && actual.every(Boolean) &&
      expected.every(url => actual.filter(u => u === url).length === 1);
  } catch { return false; }
}
function idleQuestionsPass(sample) {
  return sample.control === 2 && Number.isInteger(sample.asked) && sample.asked >= 0 && sample.asked <= 30;
}
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Page</title><p>text'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port, ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-many-'));
  // One unexpected error inside Sultan's core, once `fail` appears
  const fail = path.join(ud, 'fail'), hook = path.join(ud, 'hook.js');
  fs.writeFileSync(hook, `const fs = require('fs'), t = setInterval(() => { if (fs.existsSync(${JSON.stringify(fail)})) { clearInterval(t); fs.writeFileSync(${JSON.stringify(fail + 'ed')}, ''); throw new Error('thrown by the test'); } }, 200); t.unref();`);
  const s = await start(ud, { env: { NODE_OPTIONS: '--require=' + JSON.stringify(hook) } }), m = await s.unlock('many-tabs-test', true);
  const quiet = `${site}/quiet`, tone = `${site}/tone`;
  const expected = [quiet, tone, ...Array.from({ length: COUNT }, (_, i) => site + '/t' + i)];
  await m.evaluate((a) => { for (const u of a) newTab(u); }, expected);
  await step('all tabs load', () => until(() => m.evaluate(expectedTabsLoaded, expected)));
  await sleep(2500);
  await step('silent tabs are left alone', async () => {
    const n = await m.evaluate(async () => {
      let asked = 0; const P = customElements.get('webview').prototype, keep = {};
      for (const k of ['getURL', 'isCurrentlyAudible']) { keep[k] = P[k]; P[k] = function (...a) { asked++; return keep[k].apply(this, a); }; }
      try {
        current().view.getURL(); current().view.isCurrentlyAudible();
        const control = asked; asked = 0;
        await new Promise((r) => setTimeout(r, 6000));
        return { control, asked };
      } finally { Object.assign(P, keep); }
    });
    return idleQuestionsPass(n) || n;
  });
  await step('a background tab that moves within its page is still remembered at its new address', async () => {
    await m.evaluate((u) => tabs.find((t) => tabUrl(t) === u).view.executeJavaScript("history.pushState(0, '', '/moved')"), quiet);
    return until(() => m.evaluate((u) => tabs.some((t) => t.id !== activeId && knownTabUrl(t) === u) || tabs.map(knownTabUrl).join(' ').slice(0, 200), site + '/moved'));
  });
  await step('sound made without a player (a game, a synthesiser) still reaches the mini player', async () => {
    const id = await m.evaluate((u) => { const t = tabs.find((x) => tabUrl(x) === u); activate(t.id); return t.id; }, tone);
    await sleep(500);
    await m.evaluate((n) => tabs.find((t) => t.id === n).view.executeJavaScript('(async () => { const c = window.c = new AudioContext(), o = c.createOscillator(); o.connect(c.destination); o.start(); await c.resume(); })()', true), id);
    await m.evaluate((n) => activate(tabs.find((t) => t.id !== n).id), id);
    return until(() => m.evaluate((n) => miniSources.some((x) => x.id === n) || JSON.stringify({ heard: tabs.find((t) => t.id === n).heard, sources: miniSources.length }), id));
  });
  await step('an unexpected error in the core does not freeze Sultan', async () => {
    fs.writeFileSync(fail, '');
    if (await until(() => fs.existsSync(fail + 'ed')) !== true) return 'the error never came';
    return Promise.race([m.evaluate(async () => !!(await window.sultan.controlStats())), sleep(5000).then(() => 'Sultan no longer answers')]);
  });
  await step('nothing went wrong in Sultan’s window', async () => !s.errors.length || s.errors);
  await s.kill(); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.log('ERR', e); process.exit(1); });
