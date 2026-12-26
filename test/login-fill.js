// A saved password only reaches a page when you use its sign-in form, never a script that waits for it: xvfb-run -a node test/login-fill.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const FORM = '<form METHOD style="margin:60px;width:300px"><input name="u" type="email" autocomplete="username"><br><input name="p" type="password"><br><button>Sign in</button></form>';
const SPY = '<script>window.seen=[];setInterval(()=>{for(const e of document.querySelectorAll("[type=password]"))if(e.value)seen.push(e.value)},20)</script>';
const PAGES = {
  plain: FORM.replace('METHOD', ''),
  hidden: '<p>An ordinary page</p>' + ['opacity:0', 'position:absolute;left:-900px;top:0', 'position:absolute;left:0;top:0;width:3px;height:3px;overflow:hidden'].map((s) => `<div style="${s}">${FORM.replace('METHOD', '')}</div>`).join(''),
  covered: '<div style="position:relative">' + FORM.replace('METHOD', '') + '<div style="position:absolute;inset:0;background:#fff">Nothing to see</div></div>',
  elsewhere: FORM.replace('METHOD', 'action="https://other.example/take"'),
  open: FORM.replace('METHOD', 'action="http://shop.example/take"'),
  change: '<form style="margin:60px"><input name="u" type="email"><input name="p" type="password" autocomplete="new-password"></form>',
};
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>x</title><body style="margin:0">' + SPY + (PAGES[q.url.slice(1)] || '')); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'fill-'))), m = await s.unlock('login-fill-123', true);
  await m.evaluate(async (o) => { await window.sultan.loginsSave({ origin: o, username: 'old@a.test', password: 'secret-0' }); await window.sultan.loginsSave({ origin: o, username: 'jo@a.test', password: 'secret-1' }); }, site);
  const js = (code) => m.evaluate((c) => current().view.executeJavaScript(c), code);
  const open = async (p) => { await m.evaluate((u) => { newTab(u); }, site + '/' + p); await sleep(1500); };
  const box = () => m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; });
  const at = async (sel) => { const [x, y] = await box(), r = await js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); return [x + r[0], y + r[1]]; };
  const rest = async () => { const [x, y] = await box(); await m.mouse.move(x + 600, y + 420); };
  const state = () => js('({ user: (document.querySelector("[name=u]")||{}).value, pass: [...document.querySelectorAll("[type=password]")].map(e=>e.value).join(), seen: seen.length })');
  const is = (x, pass, user) => (x.pass === pass && (user === undefined || x.user === user) && (!!x.seen === !!pass)) || x;

  await step('opening the page gives its scripts nothing', async () => { await rest(); await open('plain'); return is(await state(), ''); });
  await step('moving over the rest of the page neither', async () => { const [x, y] = await box(); await m.mouse.move(x + 640, y + 440, { steps: 4 }); await sleep(200); return is(await state(), ''); });
  await step('moving onto the form fills in the account used last', async () => { await m.mouse.move(...await at('[name=u]'), { steps: 4 }); await sleep(300); return is(await state(), 'secret-1', 'jo@a.test'); });
  await step('a click on "Sign in" is enough', async () => { await rest(); await open('plain'); await js('document.querySelector("form").onsubmit=e=>{e.preventDefault();window.sent=document.querySelector("[type=password]").value};0'); await m.mouse.click(...await at('button')); await sleep(300); return (await js('window.sent')) === 'secret-1' || await state(); });
  await step('a script can\'t pretend to be you', async () => { await rest(); await open('plain'); await js('for(const t of ["pointerdown","pointermove","keydown","click"])document.querySelector("[type=password]").dispatchEvent(new Event(t,{bubbles:true}));document.querySelector("[type=password]").focus();0'); await sleep(300); return is(await state(), ''); });
  for (const [p, what] of [['hidden', 'forms you can\'t see get nothing, even when you click and type'], ['covered', 'nor does one that is covered'], ['open', 'nor one that would send it unprotected'], ['change', 'nor the box for a new password']]) await step(what, async () => {
    await rest(); await open(p); const [x, y] = await box(); await m.mouse.click(x + 90, y + 80); await m.mouse.click(x + 30, y + 10); await m.keyboard.press('a'); await sleep(300); const got = await state(); return (!got.pass.replaceAll(',', '') && !got.seen) || got; });
  await step('a form that sends to another site waits for a click in its field', async () => {
    await rest(); await open('elsewhere'); await m.mouse.move(...await at('[name=p]'), { steps: 3 }); await sleep(200); const before = await state(); if (before.pass) return before; await m.mouse.click(...await at('[name=p]')); await sleep(300); return is(await state(), 'secret-1', 'jo@a.test'); });
  await step('another account you typed doesn\'t get this password', async () => { await rest(); await open('plain'); await js('document.querySelector("[name=u]").value="else@a.test";0'); await m.mouse.move(...await at('[name=p]'), { steps: 3 }); await sleep(300); return is(await state(), '', 'else@a.test'); });
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
