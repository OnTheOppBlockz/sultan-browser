// What a site reads through an empty, an inline or a too early touched frame is the same disguise as in the page itself. Run: node test/empty-frames.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const read = `(w) => { const n = w.navigator, c = w.document.createElement('canvas'); c.width = c.height = 90; const x = c.getContext('2d'); x.fillStyle = '#845'; x.fillRect(0, 0, 90, 90); x.fillStyle = '#fff'; x.fillText('Ab', 5, 30);
  let h = 0; for (const v of c.toDataURL()) h = (h * 31 + v.charCodeAt(0)) | 0; return JSON.stringify({ canvas: h, cores: n.hardwareConcurrency, memory: n.deviceMemory, brands: n.userAgentData.brands.map((b) => b.brand).join(), chrome: !!w.chrome, text: w.Function.prototype.toString.call(w.HTMLCanvasElement.prototype.toDataURL) }); }`;
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); if (q.url === '/inner') return setTimeout(() => r.end('<body>inner'), 200);
    r.end('<title>frames</title><body><script>const read = ' + read + ', out = { page: read(window) }; const add = (f) => { document.body.append(f); return f; }, make = () => document.createElement("iframe");' +
      'const blank = add(make()); out.blank = read(blank.contentWindow); out.document = read(add(make()).contentDocument.defaultView); const deep = blank.contentDocument.createElement("iframe"); blank.contentDocument.body.append(deep); out.deep = read(deep.contentWindow);' +
      'const g = add(make()).contentWindow; g.document.createElement("canvas").getContext("webgl"); out.graphics = ["WebGLRenderingContext", "WebGL2RenderingContext"].every((t) => g[t].prototype.getParameter === window[t].prototype.getParameter);' +
      'const doc = make(); doc.srcdoc = "x"; doc.onload = () => { out.srcdoc = read(doc.contentWindow); }; add(doc); const t = make(); t.src = "/inner"; add(t); t.contentWindow.mine = 1; t.onload = () => { out.touched = read(t.contentWindow); out.kept = t.contentWindow.mine; }; const o = make(); o.src = "http://127.0.0.1:" + location.port + "/inner"; add(o); try { o.contentWindow.x; } catch (e) { out.other = e.name; } out.getter = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow").get.toString();</script>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-empty-')), s = await start(ud), m = await s.unlock('empty-frames-1', true); await sleep(900);
  await m.evaluate((u) => newTab(u), 'http://localhost:' + server.address().port + '/'); await sleep(1800);
  const out = JSON.parse(await m.evaluate(() => current().view.executeJavaScript('JSON.stringify(out)')));
  await step('the page itself is disguised', () => /Google Chrome/.test(out.page) && /"memory":8/.test(out.page) || out.page);
  for (const k of ['blank', 'document', 'deep', 'srcdoc', 'touched']) await step('the same through: ' + k, () => out[k] === out.page || [out[k], out.page]);
  await step('its graphics card is disguised there as well', () => out.graphics === true || out.graphics);
  await step('what the page put into its frame stays, other sites stay closed, and nothing looks changed', () => out.kept === 1 && /\[native code\]/.test(out.getter) || [out.kept, out.other, out.getter]);
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
