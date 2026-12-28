// Thirty invented local sign-in and sign-up pages. Native: node test/sign-in-forms.js
// Fixture consistency only (no Electron): node test/sign-in-forms.js --fixtures-only
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const USER = 'riley@example.test', OLD = 'invented-old-123', NEW = 'invented-new-456';
const field = (id, attrs = '') => '<input id="' + id + '" ' + attrs + '>';
const name = (attrs = 'name="username" autocomplete="username"') => field('u', attrs);
const pw = (attrs = 'type="password" autocomplete="current-password"') => field('p', attrs);
const next = field('n', 'type="password" autocomplete="new-password"');
const confirm = field('c', 'type="password" autocomplete="new-password"');
const button = '<button id="go">Continue</button>';
const form = (html) => '<form id="f">' + html + button + '</form>';
const css = '<style>body{margin:0;font:16px sans-serif}input,button{display:block;width:280px;height:32px;margin:0 0 7px}label{display:block}input[hidden]{display:none}</style>';
const finish = '<script>document.addEventListener("submit",e=>{e.preventDefault();document.body.textContent="Welcome";});</script>';
const login = (id, html, extra = {}) => ({ id, html, fill: {u:USER,p:OLD}, enter: {u:USER,p:NEW}, offer: {username:USER,password:NEW}, ...extra });
const create = (id, html, extra = {}) => ({ id, html, fill: {u:'',p:'',c:''}, enter: {u:USER,p:NEW,c:NEW}, offer: {username:USER,password:NEW}, ...extra });
const neutral = (id, html, enter) => ({ id, html, fill: Object.fromEntries(Object.keys(enter).map(k=>[k,''])), enter, offer:null });
const cases = [
  login('01 username/password', form(name()+pw())),
  login('02 email/password', form(name('type="email" name="email" autocomplete="username"')+pw())),
  login('03 telephone account', form(name('type="tel" name="phone" autocomplete="username"')+pw())),
  login('04 no autocomplete', form(name('name="login"')+pw('type="password" name="pass"'))),
  login('05 explicit labels', form('<label for="u">Email</label>'+name()+'<label for="p">Password</label>'+pw())),
  login('06 wrapping labels', form('<label>Account'+name()+'</label><label>Secret'+pw()+'</label>')),
  login('07 floating labels', form('<div class="floating">'+name('placeholder=" " autocomplete="username"')+'<label for="u">Account</label></div><div class="floating">'+pw()+'<label for="p">Password</label></div>')),
  login('08 search outside form', field('s','type="search" placeholder="Search"')+form(name()+pw()), {fill:{s:'',u:USER,p:OLD}}),
  login('09 search within form', form(name()+field('s','type="search" placeholder="Search"')+pw()), {fill:{s:'',u:USER,p:OLD}}),
  login('10 hidden input before login', form(field('h','type="hidden" value="opaque"')+name()+pw()), {fill:{h:'opaque',u:USER,p:OLD}}),
  login('11 remember checkbox', form(name()+pw()+field('r','type="checkbox" name="remember"'))),
  login('12 optional OTP alongside sign-in', form(name()+pw()+field('o','autocomplete="one-time-code" inputmode="numeric"')), {fill:{u:USER,p:OLD,o:''}}),
  login('13 show password before submit', form(name()+pw()+'<button type="button" id="eye">Show</button>')+'<script>eye.onclick=()=>p.type="text"</script>', {show:true}),
  login('14 late fields', '<div id="mount"></div><script>setTimeout(()=>mount.innerHTML='+JSON.stringify(form(name()+pw()))+',400)</script>'),
  login('15 form attributes', '<form id="f">'+button+'</form>'+name('form="f" autocomplete="username"')+pw('form="f" type="password" autocomplete="current-password"')),
  login('16 component with open root', '<x-login></x-login><script>customElements.define("x-login",class extends HTMLElement{connectedCallback(){this.attachShadow({mode:"open"}).innerHTML='+JSON.stringify(css+form(name()+pw()))+';this.shadowRoot.querySelector("form").onsubmit=e=>{e.preventDefault();this.remove()}}})</script>'),
  login('17 separate field components', '<x-box></x-box><script>customElements.define("x-box",class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:"open"});r.innerHTML='+JSON.stringify(css+'<x-u></x-u><x-p></x-p>'+button)+';r.querySelector("button").onclick=()=>this.remove()}});for(const [tag,html] of '+JSON.stringify([['x-u',name()],['x-p',pw()]])+'){customElements.define(tag,class extends HTMLElement{connectedCallback(){this.attachShadow({mode:"open"}).innerHTML='+JSON.stringify(css)+'+html}})}</script>'),
  login('18 two step same page', form(name())+'<script>f.onsubmit=e=>{e.preventDefault();e.stopPropagation();f.innerHTML='+JSON.stringify(pw()+button)+';f.onsubmit=null}</script>', {steps:true,fill:{p:OLD}}),
  login('19 two URLs', form(name())+'<script>f.onsubmit=e=>{e.preventDefault();e.stopPropagation();location.href="/password"}</script>', {steps:true,second:form(pw()),fill:{p:OLD}}),
  login('20 password-only with existing account', form(pw()), {known:true,fill:{p:OLD},enter:{p:NEW}}),
  create('21 registration double password', form(name()+pw('type="password" autocomplete="new-password"')+confirm)),
  create('22 registration single password', form(name()+pw('type="password" autocomplete="new-password"')), {fill:{u:'',p:''},enter:{u:USER,p:NEW}}),
  create('23 email registration', form(name('type="email" autocomplete="username"')+pw('type="password" autocomplete="new-password"')+confirm)),
  login('24 change password', form(name()+pw()+next+confirm), {fill:{u:USER,p:OLD,n:'',c:''},enter:{u:USER,p:OLD,n:NEW,c:NEW},offer:{username:USER,password:NEW}}),
  create('25 reset password', form(pw('type="password" autocomplete="new-password"')+confirm), {fill:{p:'',c:''},known:true,enter:{p:NEW,c:NEW}}),
  neutral('26 one-time code', form(field('o','autocomplete="one-time-code" inputmode="numeric"')), {o:'123456'}),
  neutral('27 card checkout', form(field('card','autocomplete="cc-number"')+field('cv','autocomplete="cc-csc"')), {card:'4111111111111111',cv:'123'}),
  neutral('28 search only', form(field('s','type="search" name="q"')), {s:'invented query'}),
  neutral('29 contact email', form(field('contact','type="email" autocomplete="email"')), {contact:USER}),
  login('30 keyboard submission', form(name()+pw()), {enterKey:true}),
];

function verifyFixtures() {
  assert.equal(cases.length,30);
  assert.equal(new Set(cases.map(c=>c.id)).size,30);
  for(const c of cases) {
    assert(c.html.includes('id="go"') || c.html.includes('id=\\"go\\"'), c.id);
    for(const id of Object.keys({...c.fill,...c.enter})) {
      const fixture=c.html+(c.second||'');
      assert(fixture.includes('id="'+id+'"') || fixture.includes('id=\\"'+id+'\\"'), c.id+' '+id);
    }
    assert.equal(typeof c.fill,'object'); assert.equal(typeof c.enter,'object');
    if(c.offer) assert(c.offer.password===NEW);
  }
  console.log('30 fixture definitions validated; no guest-preload execution in fixtures-only mode.');
}

async function native() {
  const {sleep,start,step,done}=require('./app');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-signin-matrix-'));
  let s, server; const servers=[];
  try {
    s=await start(profile); const m=await s.unlock('matrix-profile-123',true);
    const guest=(code)=>m.evaluate(code=>current().view.executeJavaScript(code),code);
    const find='function find(id,root=document){const direct=root.getElementById?.(id);if(direct)return direct;for(const e of root.querySelectorAll("*"))if(e.shadowRoot){const hit=find(id,e.shadowRoot);if(hit)return hit}return null}';
    const open=async(url)=>{await m.evaluate(u=>{hideSavebar();newTab(u)},url);await sleep(2100)};
    const click=async(id)=>{
      const rect=await guest('('+find+')( '+JSON.stringify(id)+').getBoundingClientRect().toJSON()');
      const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return [b.x,b.y]});
      await m.mouse.click(x+rect.x+rect.width/2,y+rect.y+rect.height/2);
    };
    const type=async(id,value)=>{await click(id);await m.keyboard.down('Control');await m.keyboard.press('A');await m.keyboard.up('Control');await m.keyboard.type(value)};
    const values=async(ids)=>guest('(()=>{'+find+';return Object.fromEntries('+JSON.stringify(ids)+'.map(id=>[id,find(id)?.value??null]))})()');
    const offer=async()=>{await sleep(2600);return m.evaluate(()=>pendingLogin?{username:pendingLogin.username,password:pendingLogin.password}:null)};
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const stage=async(c,fill)=>{
      if(c.steps){await type('u',USER);await click('go');await sleep(1600)}
      if(fill){const id=Object.keys(c.fill).find(k=>c.fill[k]===OLD)||Object.keys(c.fill)[0];await click(id);await sleep(850);}
      else{for(const [id,value] of Object.entries(c.enter)){if(c.steps&&id==='u')continue;await type(id,value)}if(c.show)await click('eye');if(c.enterKey)await m.keyboard.press('Enter');else await click('go')}
    };
    // PART=1/4 runs every fourth form, so that four runs can share the work
    const [part,parts]=(process.env.PART||'1/1').split('/').map(Number);
    const save=(u)=>m.evaluate(async u=>window.sultan.loginsSave({url:u,username:'riley@example.test',password:'invented-old-123'}),u);
    for(const c of cases.filter((_,i)=>i%parts===part-1)) {
      // Separate origin per fixture; no real website, account or network service.
      server=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset=utf-8><title>Local form</title>'+css+(req.url==='/password'&&c.second?c.second:c.html)+finish)});
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'localhost',resolve)});
      servers.push(server); const url='http://localhost:'+server.address().port;
      await step(c.id+' / offer',async()=>{if(c.known)await save(url);await open(url);await stage(c,false);return same(await offer(),c.offer)||'offered '+JSON.stringify(await m.evaluate(()=>pendingLogin&&{username:pendingLogin.username,password:pendingLogin.password}))});
      await step(c.id+' / fill and leave alone',async()=>{
        await save(url);
        await open(url);await stage(c,true);const got=await values(Object.keys(c.fill));return same(got,c.fill)||'got '+JSON.stringify(got);
      });
      server=null;
    }
  } finally {for(const x of servers){x.closeAllConnections();x.close()} if(server&&!servers.includes(server)){server.closeAllConnections();server.close()} if(s)await s.kill();fs.rmSync(profile,{recursive:true,force:true})}
  done();
}
verifyFixtures();
if(!process.argv.includes('--fixtures-only')) native().catch(e=>{console.error('FAIL '+require('./error-detail').errorDetail(e));process.exit(1)});
