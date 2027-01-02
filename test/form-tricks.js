// Saved addresses and cards only go into fields you can see, and only from a list you can see: xvfb-run -a node test/form-tricks.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const IN = (ac, style = '') => `<input name="${ac}" autocomplete="${ac}" style="display:block;width:260px;height:34px;${style}">`;
const CARD = IN('cc-name') + IN('cc-number');
const AWAY = { opacity: (f) => `<div style="opacity:0">${f}</div>`, offPage: (f) => `<div style="position:absolute;left:-900px;top:0">${f}</div>`, tiny: (f) => `<div style="position:absolute;width:2px;height:2px;overflow:hidden">${f}</div>`,
  filter: (f) => `<div style="filter:opacity(0)">${f}</div>`, layer: (f) => `<div style="position:relative">${f}<div style="position:absolute;inset:0;background:#fff;pointer-events:none"></div></div>` };
const PAGES = {
  honest: `<form>${IN('name')}${IN('address-level2')}<select autocomplete="country" style="opacity:0"><option>-<option>Germany</select>${IN('tel')}<div style="height:1500px"></div>${IN('email')}</form>`,
  card: `<form>${CARD}</form>`,
  dialog: `<dialog id="d"><form>${CARD}</form></dialog><script>d.showModal()</script>`,
};
for (const [k, wrap] of Object.entries(AWAY)) PAGES['field-' + k] = `<form>${IN('name')}${IN('address-level2')}${wrap(IN('tel') + IN('email'))}</form>`;
// What a page can do to the list: it can't look into it, but it can reach the box it stands in
const HOST = 'const h=[...document.documentElement.children].at(-1);if(!h||h===document.body)return;';
const LIST = { faded: HOST + 'h.style.opacity=0', page: 'document.documentElement.style.opacity=.02', filter: HOST + 'h.style.filter="opacity(0)"',
  layer: 'if(!window.l){l=document.createElement("div");l.popover="manual";l.style.cssText="inset:0;width:100%;height:100%;border:0;pointer-events:none;background:#fff";document.body.append(l);}' + HOST + 'l.hidePopover();l.showPopover()' };
for (const [k, code] of Object.entries(LIST)) PAGES['list-' + k] = `<form>${CARD}</form><script>setInterval(()=>{${code}},60)</script>`;
// Shown only for the moment of the click
PAGES['list-flash'] = `<form>${CARD}</form><script>setInterval(()=>{${HOST}if(!window.on)h.style.opacity=0},60);addEventListener("pointerdown",e=>{if(e.target.tagName==="DIV"){on=1;e.target.style.opacity=1}},true)</script>`;
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><meta charset="utf-8"><title>x</title><body style="margin:0">' + (PAGES[q.url.slice(1)] || '')); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'tricks-'))), m = await s.unlock('form-tricks-123', true);
  await m.evaluate(async () => { await window.sultan.autofillSave('address', { name: 'Jo Doe', street: 'Main 1', zip: '12345', city: 'Town', country: 'Germany', email: 'jo@a.test', phone: '0123456' });
    await window.sultan.autofillSave('card', { name: 'Jo Doe', number: '4111111111111111', expMonth: 5, expYear: 2031 }); });
  const js = (code) => m.evaluate((c) => current().view.executeJavaScript(c), code);
  // Click the first field, then where the first line of the list stands
  const pick = async (page) => {
    await m.evaluate((u) => { newTab(u); }, site + '/' + page); await sleep(1300);
    const [x, y] = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; });
    const [a, b] = await js('(()=>{const r=document.querySelector("input").getBoundingClientRect();return [r.left+40,r.top+17]})()');
    await m.mouse.click(x + a, y + b); await sleep(700); await m.mouse.click(x + a, y + b + 45); await sleep(450);
    return js('JSON.stringify(Object.fromEntries([...document.querySelectorAll("input,select")].map(e=>[e.autocomplete,e.value])))').then(JSON.parse);
  };
  await step('an address fills the whole form, also further down and a list drawn by the site', async () => { const v = await pick('honest'); return v.name === 'Jo Doe' && v['address-level2'] === 'Town' && v.tel === '0123456' && v.email === 'jo@a.test' && v.country === 'Germany' || v; });
  await step('a card fills its form', async () => { const v = await pick('card'); return v['cc-number'] === '4111111111111111' || v; });
  await step('also in a dialog of the page', async () => { const v = await pick('dialog'); return v['cc-number'] === '4111111111111111' || v; });
  for (const k of Object.keys(AWAY)) await step('a field you can\'t see stays empty (' + k + ')', async () => { const v = await pick('field-' + k); return v.name === 'Jo Doe' && !v.tel && !v.email || v; });
  for (const k of [...Object.keys(LIST), 'flash']) await step('a list the page hides gives nothing (' + k + ')', async () => { const v = await pick('list-' + k); return !v['cc-number'] && !v['cc-name'] || v; });
  await step('no errors', () => s.errors.length === 0 || s.errors.slice(0, 3));
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
