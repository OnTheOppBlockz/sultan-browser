'use strict';
// Native: PART=1/4 node test/sign-in-forms-2.js (run each shard).
// Fixture checks only: node test/sign-in-forms-2.js --fixtures-only.
// All names, passwords and pages are invented. Never contact an external site.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const USER='riley@example.test',OLD='invented-old-123',NEW='invented-new-456';
const css='<style>body{margin:0;font:16px sans-serif}input,button,select{display:block;width:280px;height:32px;margin:0 0 8px}iframe{border:0;width:400px;height:240px}</style>';
const field=(id,attr='')=>'<input id="'+id+'" '+attr+'>';
const name=(attr='autocomplete="username"')=>field('u',attr);
const pass=(attr='type="password" autocomplete="current-password"')=>field('p',attr);
const submit='<button id="go">Sign in</button>';
const form=(html,button=submit)=>'<form id="f">'+html+button+'</form>';
const success='<script>f.onsubmit=e=>{e.preventDefault();f.remove();document.body.append("Welcome")}</script>';
const login=(id,html,why,over={})=>({id,html,why,fill:{u:USER,p:OLD},enter:{u:USER,p:NEW},offer:{username:USER,password:NEW},...over});
const no=(id,html,why,over={})=>login(id,html,why,{offer:null,...over});
const basic=()=>form(name()+pass())+success;
const lang=(word)=>form(name('name="account"')+pass('type="password" name="'+word+'"'))+success;
const cases=[
 no('01 rejected password',form(name()+pass())+'<script>f.onsubmit=e=>{e.preventDefault();document.body.append("Try again")}</script>','A persistent failed form must not offer a new credential.'),
 login('02 script-only button',form(name()+pass(),'<button type="button" id="go">Sign in</button>')+'<script>go.onclick=()=>f.remove()</script>','A successful click-driven sign-in is equivalent to submit.'),
 login('03 role button', '<div id="f">'+name()+pass()+'<div role="button" tabindex="0" id="go">Sign in</div></div><script>go.onclick=()=>f.remove()</script>','A framework role button may dispatch the request without submit.'),
 login('04 reset on submit',form(name()+pass())+'<script>f.onsubmit=e=>{e.preventDefault();f.reset();f.remove()}</script>','Capture must happen before the successful form clears.'),
 login('05 framework resets after fill',form(name()+pass())+'<script>let reset=false;p.oninput=e=>{if(!e.isTrusted&&!reset){reset=true;setTimeout(()=>f.reset(),100)}};f.onsubmit=e=>{e.preventDefault();f.remove()}</script>','A component can reset its controlled fields; do not loop-fill the reset fields.',{fill:{u:'',p:''},fillClick:'p'}),
 login('06 four-digit account PIN',form(name()+pass('type="password" autocomplete="current-password" inputmode="numeric" maxlength="4"'))+success,'A normal reusable login PIN is different from a one-time code.',{old:'2468',fill:{u:USER,p:'2468'},enter:{u:USER,p:'1357'},offer:{username:USER,password:'1357'}}),
 login('07 key enables submit',form(name()+pass(),'<button id="go" disabled>Sign in</button>')+'<script>p.onkeydown=()=>{go.disabled=false};f.onsubmit=e=>{e.preventDefault();f.remove()}</script>','Actual keyboard typing enables submit; filling must not fake a trusted key.'),
 login('08 reordered controls',form(name()+pass())+'<script>setTimeout(()=>f.insertBefore(p,u),100)</script>'+success,'Explicit username/current-password roles identify fields even when layout order changes.'),
 login('09 another form after login',basic()+form(field('q','type="search"'),'<button id="other">Search</button>').replace('id="f"','id="searchform"'),'Unrelated form must remain empty.',{fill:{u:USER,p:OLD,q:''}}),
 login('10 second login form',basic()+'<form id="second">'+field('u2','autocomplete="username"')+field('p2','type="password" autocomplete="current-password"')+'<button id="other">Sign in</button></form>','Only the chosen form is filled; second remains alone.',{fill:{u:USER,p:OLD,u2:'',p2:''}}),
 login('11 signup alongside login',basic()+'<form id="signup">'+field('s','autocomplete="username"')+field('n','type="password" autocomplete="new-password"')+'<button id="other">Register</button></form>','Existing login should not fill sign-up inputs.',{fill:{u:USER,p:OLD,s:'',n:''}}),
 login('12 password beside registration confirmation',basic()+form(field('n','type="password" autocomplete="new-password"')+field('c','type="password" autocomplete="new-password"'),'<button id="other">Register</button>').replace('id="f"','id="signup"'),'New-password pair remains untouched.',{fill:{u:USER,p:OLD,n:'',c:''}}),
 login('13 Spanish field names',lang('contraseña'),'Input type still identifies a password without English text.'),
 login('14 German field names',lang('Passwort'),'Input type still identifies a password without English text.'),
 login('15 Russian field names',lang('пароль'),'Input type still identifies a password without English text.'),
 login('16 Chinese field names',lang('密码'),'Input type still identifies a password without English text.'),
 login('17 autocomplete off',form(name('name="user" autocomplete="off"')+pass('type="password" autocomplete="off"'))+success,'A normal explicit login remains usable.'),
 no('18 four-digit OTP',form(field('p','type="password" autocomplete="one-time-code" inputmode="numeric" maxlength="4"'))+success,'One-time code is not an account password.',{fill:{p:''},enter:{p:'1234'}}),
 no('19 split password boxes',form([0,1,2,3].map(i=>field('d'+i,'type="password" inputmode="numeric" maxlength="1"')).join(''))+success,'Do not fill one partial password or offer a truncated credential.',{fill:{d0:'',d1:'',d2:'',d3:''},enter:{d0:'1',d1:'2',d2:'3',d3:'4'}}),
 login('20 readonly known account',form(name('readonly value="'+USER+'" autocomplete="username"')+pass())+success,'Keep the fixed account, fill and capture only its password.',{fill:{u:USER,p:OLD},enter:{p:NEW}}),
 login('21 account dropdown',form('<select id="u" autocomplete="username"><option>'+USER+'</option><option>other@example.test</option></select>'+pass())+success,'The selected known account must be preserved and associated with the password.',{fill:{u:USER,p:OLD},enter:{p:NEW}}),
 login('22 late modal','<div id="mount"></div><script>setTimeout(()=>mount.innerHTML='+JSON.stringify(form(name()+pass()))+',400);document.addEventListener("submit",e=>{e.preventDefault();e.target.remove()})</script>','The newly inserted form must be recognized.'),
 login('23 large form neighborhood',Array.from({length:300},(_,i)=>field('other'+i,'type="hidden" value="dummy"')).join('')+basic(),'A 300-field page must still recognize the visible login.',{fill:{u:USER,p:OLD,other299:'dummy'}}),
 login('24 detached external name and password', '<form id="f">'+submit+'</form>'+name('form="f" autocomplete="username"')+pass('form="f" type="password" autocomplete="current-password"')+'<script>f.onsubmit=e=>{e.preventDefault();document.body.textContent="Welcome"}</script>','HTML form ownership, not tree position, identifies the login.'),
 login('25 password dialog opened on demand','<button id="open" onclick="dlg.showModal()">Open sign in</button><dialog id="dlg">'+form(name()+pass())+'</dialog><script>f.onsubmit=e=>{e.preventDefault();dlg.close();dlg.remove()}</script>','A dialog opened by a user should work like a form.',{prepare:'open'}),
 login('26 form with disabled extra field',form(name()+field('x','disabled value="unchanged"')+pass())+success,'Disabled fields cannot be modified by a login.',{fill:{u:USER,p:OLD,x:'unchanged'}}),
 login('27 password visibility switched twice',form(name()+pass()+'<button type="button" id="eye">Show</button>')+'<script>eye.onclick=()=>p.type=p.type==="password"?"text":"password"</script>'+success,'Visibility toggle must not reclassify the password as a username.',{after:'eye'}),
 login('28 username chosen before password appears',form(name())+'<script>f.onsubmit=e=>{e.preventDefault();e.stopPropagation();f.innerHTML='+JSON.stringify(pass()+submit)+';f.onsubmit=e=>{e.preventDefault();f.remove()}}</script>','The first-step user is remembered until the password step.',{steps:true,fill:{p:OLD}}),
 no('29 embedded same-origin login','<iframe id="frame" src="/embedded"></iframe>','Current top-frame-only policy: embedded sign-ins are not autofilled or offered.',{frame:'same',fill:{u:'',p:''}}),
 no('30 embedded cross-origin login','<iframe id="frame" src="CROSS_URL"></iframe>','Current top-frame-only policy: embedded sign-ins are not autofilled or offered.',{frame:'cross',fill:{u:'',p:''}}),
];
function verify(){
 assert.equal(cases.length,30);assert.equal(new Set(cases.map(c=>c.id)).size,30);
 for(const c of cases){assert(c.why&&c.html&&c.enter&&c.fill);const html=c.frame?basic():c.html;
  for(const id of Object.keys({...c.enter,...c.fill}))assert(html.includes('id="'+id+'"')||html.includes('id=\\"'+id+'\\"'),c.id+' '+id);
  if(c.offer)assert.equal(c.offer.password,c.enter.p);
 }
 console.log('30 fixture definitions validated; not a native pass count.');
}
async function native(){
 const {start,sleep,step,done}=require('./app');const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-signin2-'));
 const servers=[];let s;
 const embedded=css+form(name()+pass())+'<script>f.onsubmit=e=>{e.preventDefault();f.remove()};window.addEventListener("message",e=>{if(e.source===parent&&e.data==="fixture-read")parent.postMessage({fixture:true,u:document.getElementById("u")?.value??null,p:document.getElementById("p")?.value??null},e.origin)})</script>';
 const listen=async handler=>{const server=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset=utf-8>'+handler(req))});await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'localhost',ok)});servers.push(server);return 'http://localhost:'+server.address().port};
 try{
  s=await start(profile);const m=await s.unlock('local-forms-two-123',true);
  const guest=js=>m.evaluate(js=>current().view.executeJavaScript(js),js);
  const cross=await listen(()=>embedded);
  const [part,parts]=(process.env.PART||'1/1').split('/').map(Number);assert(Number.isInteger(part)&&Number.isInteger(parts)&&part>=1&&part<=parts);
  const open=async url=>{await m.evaluate(u=>{hideSavebar();newTab(u)},url);await sleep(2100)};
  const click=async(c,id)=>{
   const r=c.frame?await guest('(()=>{const r=document.getElementById("frame").getBoundingClientRect();return {x:r.x+100,y:r.y+'+({u:16,p:56,go:96}[id])+'}})()'):await guest('(()=>{const r=document.getElementById('+JSON.stringify(id)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
   const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return [b.x,b.y]});await m.mouse.click(x+r.x,y+r.y);
  };
  const type=async(c,id,value)=>{await click(c,id);await m.keyboard.down('Control');await m.keyboard.press('A');await m.keyboard.up('Control');await m.keyboard.type(value)};
  const stage=async(c,fill)=>{
   if(c.prepare){await click(c,c.prepare);await sleep(600)}
   if(c.steps){await type(c,'u',USER);await click(c,'go');await sleep(500)}
   if(fill){const id=c.fillClick||Object.keys(c.fill).find(k=>c.fill[k]===(c.old||OLD))||Object.keys(c.fill)[0];await click(c,id);await sleep(850);}
   else{for(const [id,value] of Object.entries(c.enter)){if(c.steps&&id==='u')continue;await type(c,id,value)}if(c.after)await click(c,c.after);await click(c,'go')}
  };
  const offer=async()=>{await sleep(2600);return m.evaluate(()=>pendingLogin?{username:pendingLogin.username,password:pendingLogin.password}:null)};
  const values=async c=>c.frame?guest('new Promise(resolve=>{const f=document.getElementById("frame"),origin=new URL(f.src,location.href).origin;const timer=setTimeout(()=>{removeEventListener("message",recv);resolve(null)},1500);function recv(e){if(e.source!==f.contentWindow||e.origin!==origin||!e.data?.fixture)return;clearTimeout(timer);removeEventListener("message",recv);resolve({u:e.data.u,p:e.data.p})}addEventListener("message",recv);f.contentWindow.postMessage("fixture-read",origin)})'):guest('Object.fromEntries('+JSON.stringify(Object.keys(c.fill))+'.map(id=>[id,document.getElementById(id)?.value??null]))');
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const c of cases.filter((_,i)=>i%parts===part-1)){
   const url=await listen(req=>req.url==='/embedded'?embedded:css+c.html.replace('CROSS_URL',cross+'/embedded'));
   await step(c.id+' / offer: '+c.why,async()=>{await open(url);await stage(c,false);return same(await offer(),c.offer)||'offer differs: '+JSON.stringify(await m.evaluate(()=>[pendingLogin&&pendingLogin.username,!!pendingCapture,savebar.hidden]))+await guest('document.body.innerText.slice(0,80)+"|"+(document.getElementById("go")?.disabled)')});
   await step(c.id+' / fill: '+c.why,async()=>{await m.evaluate(async (u,p)=>window.sultan.loginsSave({url:u,username:'riley@example.test',password:p}),url,c.old||OLD);await open(url);await stage(c,true);return same(await values(c),c.fill)||'field values differ'});
  }
 }finally{if(s)await s.kill();for(const server of servers){server.closeAllConnections();server.close()}fs.rmSync(profile,{recursive:true,force:true})}
 done();
}
verify();if(!process.argv.includes('--fixtures-only'))native().catch(e=>{console.error('FAIL '+require('./error-detail').errorDetail(e));process.exit(1)});
