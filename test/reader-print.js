// Printing in reader mode brings the whole article once, without the toolbar and without the page behind it. Run: node test/reader-print.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Long</title><nav>' + '<p>MENU of the page</p>'.repeat(200) + '</nav><article><h1>A long article</h1>' + Array.from({ length: 120 }, (_, i) => '<p>Paragraph ' + i + '. ' + 'Some words that make up a sentence in an article. '.repeat(8) + '</p>').join('') + '</article>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-print-')), s = await start(ud), m = await s.unlock('reader-print-1', true); await sleep(900);
  await m.evaluate((u) => newTab(u), 'http://localhost:' + server.address().port + '/'); await sleep(1300);
  // pages, and a fingerprint of what stands on each: the same screen on every page has the same content stream
  const pdf = async () => { const b = Buffer.from(await m.evaluate(async () => { const d = await current().view.printToPDF({}); return btoa(Array.from(d, (x) => String.fromCharCode(x)).join('')); }), 'base64'), t = b.toString('latin1');
    const text = []; for (const x of t.matchAll(/stream\r?\n/g)) { try { const y = zlib.inflateSync(b.subarray(x.index + x[0].length)).toString('latin1'); if (/\bBT\b/.test(y)) text.push(y); } catch { /* a font or picture */ } }
    return { pages: (t.match(/\/Type\s*\/Page\b/g) || []).length, different: new Set(text).size, streams: text.length }; };
  const whole = await pdf();
  await m.evaluate(() => toggleReader()); await sleep(1500);
  await step('the article runs on from page to page', async () => { const x = await pdf(); return (x.pages > 4 && x.pages < whole.pages && x.different === x.pages) || [x, whole]; });
  await step('the reader itself looks the same afterwards', () => m.evaluate(() => current().view.executeJavaScript('(() => { const h = document.getElementById("__sultan_reader"); return getComputedStyle(h).position === "fixed" && h.getBoundingClientRect().height === innerHeight; })()')));
  await m.evaluate(() => toggleReader()); await sleep(700);
  await step('closed: the page prints as before', async () => { const x = await pdf(); return x.pages === whole.pages || [x, whole]; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
