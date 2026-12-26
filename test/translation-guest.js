// node test/translation-guest.js <Chromium path>. Real DOM, simulated guest IPC, no translation service.
'use strict';
const fs = require('node:fs'), assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const guest = fs.readFileSync(require.resolve('../guest-preload'), 'utf8');
const start = guest.indexOf('/* ---------- translate this page');
const end = guest.indexOf('/* ---------- autofill:', start);
assert.ok(start > 0 && end > start);

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true, args: ['--no-sandbox'] });
  try {
    for (const [to, prefix] of [['ar', 'مرحبا'], ['he', 'שלום']]) {
      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on('request', req => req.isNavigationRequest() ? req.respond({ contentType: 'text/html', body:
        '<html lang="en"><title>Article</title><body><p>First line</p><form><input type=password><input autocomplete=cc-number>' +
        '<textarea>Private note</textarea></form><pre>Preformatted example</pre><code>Example code</code>' +
        '<div contenteditable>Draft text</div><div translate=no>Keep original</div></body></html>' }) : req.abort());
      await page.goto('https://article.example/');
      await page.evaluate(prefix => {
        document.querySelector('input[type=password]').value = 'synthetic secret';
        document.querySelector('input[autocomplete=cc-number]').value = 'synthetic payment value';
        for (let i = 0; i < 365; i++) {
          const p = document.createElement('p'); p.textContent = 'Paragraph ' + i; document.body.append(p);
        }
        window.isTop = () => true;
        window.handlers = {}; window.batches = []; window.states = [];
        window.ipcRenderer = {
          on: (name, f) => { handlers[name] = f; },
          sendToHost: (channel, obj) => { if (channel === 'translate-state') states.push(obj.state); },
          invoke: async (name, req) => {
            if (name !== 'sultan:translate-text') throw Error(name);
            batches.push(req);
            return { ok: true, out: req.texts.map(t => prefix + ' ' + t), from: 'en' };
          },
        };
      }, prefix);
      await page.addScriptTag({ content: guest.slice(start, end) });
      assert.equal(await page.evaluate(() => batches.length), 0);
      await page.evaluate(async to => {
        const run = handlers['sultan:translate'];
        await Promise.all([run(null, { to }), run(null, { to })]);
      }, to);
      assert.deepEqual(await page.evaluate(() => states), ['working', 'done']);
      assert.equal(await page.title(), prefix + ' Article');
      await page.evaluate(() => {
        const p = document.createElement('p'); p.id = 'later'; p.textContent = 'Added later'; document.body.append(p);
        document.querySelector('p').firstChild.nodeValue = 'Revised line';
      });
      await page.waitForFunction(prefix => document.getElementById('later').textContent === prefix + ' Added later' &&
        document.querySelector('p').textContent === prefix + ' Revised line', { timeout: 5000 }, prefix);
      const requests = await page.evaluate(() => batches);
      assert.ok(requests.length >= 5 && requests.every(r => r.to === to && r.texts.length <= 120));
      const sent = requests.flatMap(r => r.texts);
      assert.ok(sent.includes('Paragraph 364'));
      assert.ok(!sent.some(s => /synthetic|Private note|Draft text|Example code|Preformatted|Keep original/.test(s)));
      // A page that never stands still: what it adds later is translated too, and a text it takes away and puts back is
      // neither translated twice nor lost as an original
      await page.evaluate(() => {
        const tick = document.createElement('b'); document.body.append(tick); window.ticking = setInterval(() => { tick.textContent = String(Date.now()); }, 100);
        const p = document.createElement('p'); p.id = 'busy'; p.title = 'Busy hint'; p.textContent = 'On a busy page'; document.body.append(p);
      });
      await page.waitForFunction(prefix => document.getElementById('busy').textContent === prefix + ' On a busy page' && document.getElementById('busy').title === prefix + ' Busy hint', { timeout: 4000 }, prefix);
      await page.evaluate(async () => { const p = document.getElementById('busy'), wait = () => new Promise(r => setTimeout(r, 900)); p.remove(); await wait(); document.body.append(p); await wait(); });
      assert.deepEqual(await page.evaluate(() => [document.getElementById('busy').textContent, document.getElementById('busy').title]), [prefix + ' On a busy page', prefix + ' Busy hint']);
      assert.ok(!(await page.evaluate(() => batches.flatMap(r => r.texts))).some(t => t.startsWith(prefix)), 'our own text is never sent again');
      await page.evaluate(() => clearInterval(ticking));
      await page.evaluate(() => handlers['sultan:translate-restore']());
      assert.equal(await page.title(), 'Article');
      assert.deepEqual(await page.evaluate(() => [document.getElementById('busy').textContent, document.getElementById('busy').title]), ['On a busy page', 'Busy hint']);
      assert.deepEqual(await page.evaluate(() => ['p', '#later', 'code', 'textarea'].map(s => document.querySelector(s).textContent)),
        ['Revised line', 'Added later', 'Example code', 'Private note']);
      assert.deepEqual(await page.evaluate(() => Array.from(document.forms[0].querySelectorAll('input'), n => n.value)),
        ['synthetic secret', 'synthetic payment value']);
      await page.close();
      console.log('PASS', to, 'explicit request, duplicate start, long document, dynamic text, field values, restore');
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
