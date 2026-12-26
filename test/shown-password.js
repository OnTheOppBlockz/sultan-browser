// Signing in after "show password", and on sites whose fields live inside page components, works like anywhere else: Sultan offers
// to save the login, never takes the password for the name, and fills it in the next time. Run: node test/shown-password.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const STYLE = '<style>body{margin:0;font:16px sans-serif}input,button{display:block;width:300px;height:40px;margin:0 0 10px}</style>';
const PAGES = {
  // one form, with a button that shows the password
  '/shown': `${STYLE}<form id="f"><input id="user" name="user"><input id="pw" type="password" name="pw"><button type="button" id="eye" onclick="pw.type='text'">show</button><button id="go">Sign in</button></form><script>f.onsubmit=(e)=>{e.preventDefault();f.remove();document.body.append('welcome')}</script>`,
  // the second page of a two-step sign-in: the name was typed before, and the field's name says "login"
  '/step': `${STYLE}<form id="f"><input id="email" name="email" autocomplete="username"><button id="go">Next</button></form><script>f.onsubmit=(e)=>{e.preventDefault();f.innerHTML='<input id="login-password" type="password"><button type="button" id="eye">show</button><button id="go">Sign in</button>';eye.onclick=()=>{document.getElementById('login-password').type='text'};f.onsubmit=(e)=>{e.preventDefault();f.remove();document.body.append('welcome')}}</script>`,
  // every field in a component of its own
  '/parts': `${STYLE}<x-form></x-form><script>
    customElements.define('x-field', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<style>input{display:block;width:300px;height:40px;margin:0 0 10px}</style><input type="' + this.getAttribute('type') + '" name="' + this.getAttribute('name') + '">'; } });
    customElements.define('x-form', class extends HTMLElement { connectedCallback() { const r = this.attachShadow({ mode: 'open' }); r.innerHTML = '<style>button{width:300px;height:40px}x-field{display:block}</style><x-field type="text" name="user"></x-field><x-field type="password" name="pw"></x-field><button>Sign in</button>'; r.querySelector('button').onclick = () => { this.remove(); document.body.append('welcome'); }; } });</script>`,
};
(async () => {
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<title>Sign in</title>' + (PAGES[req.url] || '')); });
  const servers = [server, http.createServer(server.listeners('request')[0]), http.createServer(server.listeners('request')[0]), http.createServer(server.listeners('request')[0])], port = {};
  for (const [i, name] of ['plain', 'shown', 'two', 'parts'].entries()) { await new Promise((r) => servers[i].listen(0, 'localhost', r)); port[name] = servers[i].address().port; } // (passwords are only filled in on secure addresses and on localhost; each port is a site of its own)
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-shown-'))), m = await s.unlock('shown-pass-123', true);
  const open = async (host, p) => { await m.evaluate((u) => { newTab(u); }, 'http://localhost:' + port[host] + p); await sleep(1800); return m.evaluate(() => { const b = current().view.getBoundingClientRect(); return [b.x, b.y]; }); };
  const click = async (at, y) => { await m.mouse.click(at[0] + 100, at[1] + y); await sleep(250); };
  const offered = async () => { await sleep(2600); return m.evaluate(() => pendingLogin && { username: pendingLogin.username, password: pendingLogin.password }); };
  const same = (got, u, p) => (got && got.username === u && got.password === p) || JSON.stringify(got);

  let at = await open('plain', '/shown');
  await click(at, 20); await m.keyboard.type('kim'); await click(at, 70); await m.keyboard.type('plain-secret-0'); await click(at, 170);
  await step('an ordinary sign-in is offered for saving', async () => same(await offered(), 'kim', 'plain-secret-0'));

  at = await open('shown', '/shown');
  await click(at, 20); await m.keyboard.type('jo'); await click(at, 120); await click(at, 70); await m.keyboard.type('shown-secret-1'); await click(at, 170);
  await step('shown first, typed after: the login is offered for saving', async () => same(await offered(), 'jo', 'shown-secret-1'));

  at = await open('two', '/step');
  await click(at, 20); await m.keyboard.type('jo@two.test'); await click(at, 70); await sleep(300);
  await click(at, 70); await click(at, 20); await m.keyboard.type('step-secret-2'); await click(at, 120);
  await step('a shown password is never taken for the name', async () => same(await offered(), 'jo@two.test', 'step-secret-2'));

  at = await open('parts', '/parts');
  await click(at, 20); await m.keyboard.type('ann'); await click(at, 70); await m.keyboard.type('parts-secret-3'); await click(at, 120);
  await step('fields inside page components: the login is offered for saving', async () => same(await offered(), 'ann', 'parts-secret-3'));
  await m.evaluate((o) => window.sultan.loginsSave({ url: o, username: 'ann', password: 'parts-secret-3' }), 'http://localhost:' + port.parts);
  at = await open('parts', '/parts'); await m.mouse.move(at[0] + 400, at[1] + 300); await m.mouse.move(at[0] + 100, at[1] + 70); await sleep(700);
  await step('and filled in the next time', async () => { const v = await m.evaluate(() => current().view.executeJavaScript('[...document.querySelector("x-form").shadowRoot.querySelectorAll("x-field")].map((e) => e.shadowRoot.querySelector("input").value).join("|")')); return v === 'ann|parts-secret-3' || v; });

  // two accounts on one site
  const over = async (y, id) => { await click(at, y); await m.evaluate((i) => current().view.executeJavaScript('document.getElementById(' + JSON.stringify(i) + ').select()'), id); };
  const plain = 'http://localhost:' + port.plain, values = () => m.evaluate(() => current().view.executeJavaScript('user.value + "|" + pw.value'));
  await m.evaluate(async (u) => { await window.sultan.loginsSave({ url: u, username: 'work@me.test', password: 'work-pass-1' }); await new Promise((r) => setTimeout(r, 30)); await window.sultan.loginsSave({ url: u, username: 'home@me.test', password: 'home-pass-2' }); }, plain);
  at = await open('plain', '/shown'); await m.mouse.move(at[0] + 100, at[1] + 70); await m.mouse.move(at[0] + 110, at[1] + 72); await sleep(500);
  await step('two accounts: the one saved last is filled in', async () => { const v = await values(); return v === 'home@me.test|home-pass-2' || v; });
  await over(20, 'user'); await m.keyboard.type('work@me.test'); await sleep(400);
  await step('typing the other name brings its password', async () => { const v = await values(); return v === 'work@me.test|work-pass-1' || v; });
  await over(70, 'pw'); await m.keyboard.type('typed-by-me'); await over(20, 'user'); await m.keyboard.type('home@me.test'); await sleep(400);
  await step('a password you typed yourself stays', async () => { const v = await values(); return v === 'home@me.test|typed-by-me' || v; });
  await s.kill(); for (const x of servers) { x.closeAllConnections(); x.close(); } done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
