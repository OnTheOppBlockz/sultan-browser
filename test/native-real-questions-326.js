// JOBS-326-B #2: generic cosmetic rules and real questions, local only.
// node test/native-real-questions-326.js --fixtures-only (HTTP + pinned Ghostery selector check)
// PART=1..5 node test/native-real-questions-326.js (5 native pages per disposable profile).
// Real browser checks distinguish generic and explicitly site-specific rules.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cases=[
 // name, kind, id, class, scroll-lock, expected generic hide
 ['cookie-simple','cookie','CookieConsent','',false,true],
 ['cookie-lock','cookie','CookieBanner','',true,true],
 ['cookie-neutral','cookie','local-consent','',true,false],
 ['newsletter-simple','newsletter','NewsletterOverlay','',false,true],
 ['newsletter-lock','newsletter','newsletter-exit-modal','',true,true],
 ['newsletter-neutral','newsletter','local-news','',false,false],
 ['app-banner','app','amp-smart-banner-download','',false,true],
 ['app-lock','app','local-app','android-smart-banner',true,true],
 ['app-neutral','app','local-open-app','',true,false],
 ['signin-prompt','signin','local-signin-prompt','',false,false],
 ['signin-collision','signin','NewsletterOverlay','',true,true],
 ['payment-normal','payment','local-checkout','',true,false],
 ['payment-collision','payment','CookieConsent','',true,true],
 ['age-normal','age','local-age','',true,false],
 ['age-collision','age','local-age-ask','android-smart-banner',true,true],
].map(([name,kind,id,cls,lock,hide])=>({name,kind,id,cls,lock,hide}));
for(const c of cases){
 c.extra=({signin:'<input type="password">',payment:'<input autocomplete="cc-number">',age:'<input type="date" required>'})[c.kind];
 c.hidden=c.hide&&!['signin','payment'].includes(c.kind);
}
for(const [name,extra,hidden] of [
 ['password','<input type="password">',false],
 ['card','<input autocomplete="cc-number">',false],
 ['captcha','<iframe src="https://www.google.com/recaptcha/api2/anchor" srcdoc="Local captcha"></iframe>',false],
 ['one-time-code','<input autocomplete="one-time-code">',false],
 ['cookie-continue','<button aria-label="Continue">Continue</button>',true],
 ['specific','<input type="password">',true],
 ['late-field','',true],
 ['date','<input type="date" required>',true],
 ['newsletter-continue','<button aria-label="Continue">Continue</button>',true],
 ['neutral-match','<input type="email">',true]
])cases.push({name,kind:name.startsWith('cookie')?'cookie':name.startsWith('newsletter')?'newsletter':'synthetic',id:name==='specific'?'local-specific':'CookieBanner',cls:'',lock:false,hide:true,hidden,extra,late:name==='late-field'});
const rules=['###CookieConsent','###CookieBanner','###NewsletterOverlay','###newsletter-exit-modal','###amp-smart-banner-download','##.android-smart-banner','localhost###local-specific'];
const question={synthetic:'Local question',cookie:'Choose cookie preferences',newsletter:'Join the newsletter',app:'Open in our app',signin:'Sign in to continue',payment:'Confirm test payment',age:'Confirm test age'};
const essential=c=>['signin','payment','age'].includes(c.kind);
function html(c){
 const answer=c.extra?.includes('<button')?'':`<button id="answer">${essential(c)?'Continue test':'Dismiss'}</button>`;
 return `<!doctype html><meta charset="utf-8"><title>${c.name}</title>
 <style>body{margin:0;min-height:2400px;font:18px sans-serif;overflow:${c.lock?'hidden':'auto'}}#backdrop{position:fixed;inset:0;background:#0004;z-index:2}section{position:fixed;top:15vh;left:15vw;width:60vw;background:white;padding:22px;border:2px solid #444;z-index:3}#action{position:fixed;top:12px;left:12px}button{padding:10px}</style>
 <body><button id="action">Page action</button><main><p>Local page content</p></main>
 ${c.lock?'<div id="backdrop"></div>':''}
 <section id="${c.id}" class="${c.cls}" role="dialog" aria-label="${question[c.kind]}"><p>${question[c.kind]}</p>${c.extra||''}${answer}</section>
 <script>document.getElementById('action').onclick=()=>document.body.dataset.clicked='yes';if(document.getElementById('answer'))document.getElementById('answer').onclick=()=>{document.body.dataset.answered='yes';document.getElementById(${JSON.stringify(c.id)}).remove();document.getElementById('backdrop')?.remove();document.body.style.overflow='auto'};${c.late?'document.getElementById("action").onclick=()=>{const input=document.createElement("input");input.type="password";document.getElementById("CookieBanner").append(input)}':''}</script></body>`;
}
const list='! Local copies of six generic selectors from the default cookie/newsletter/annoyance lists\n'+rules.join('\n')+'\n';
function serve(q,r){const p=new URL(q.url,'http://localhost').pathname;if(p==='/list'){r.setHeader('content-type','text/plain');return r.end(list)}
 const c=cases.find(c=>p==='/'+c.name);if(!c){r.writeHead(404);return r.end('not found')}r.setHeader('content-type','text/html');r.end(html(c))}
function matches(engine,c,url){
 const hostname=new URL(url).hostname;
 const {styles}=engine.getCosmeticsFilters({url,hostname,domain:hostname,classes:c.cls?[c.cls]:[],ids:[c.id,'action','answer',...(c.lock?['backdrop']:[])],hrefs:[],getInjectionRules:false,getExtendedRules:true});
 const targets=(styles||'').split('{').map(x=>x.split('}').pop().trim()).flatMap(x=>x.split(',').map(y=>y.trim()));
 return targets.includes('#'+c.id)||!!c.cls&&targets.includes('.'+c.cls);
}
async function run(){
 const srv=http.createServer(serve);await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});
 const home='http://localhost:'+srv.address().port;let root,s;
 try{
  const {FiltersEngine}=require('@ghostery/adblocker');
  const engine=FiltersEngine.parse(await(await fetch(home+'/list')).text(),{loadCosmeticFilters:true,loadExtendedSelectors:true});
  for(const c of cases){const r=await fetch(home+'/'+c.name);assert.equal(r.status,200);const h=await r.text();assert.equal(h,html(c));assert.equal(matches(engine,c,home+'/'+c.name),c.hide,c.name)}
  console.log('25/25 HTTP fixtures and pre-guard raw selector checks passed');
  if(process.argv.includes('--fixtures-only'))return;
  const part=Number(process.env.PART||1);assert(Number.isInteger(part)&&part>=1&&part<=5);
  const {start,sleep}=require('./app');root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-covers-325-'));
  const resources=path.join(root,'resources.json');fs.writeFileSync(resources,JSON.stringify({scriptlets:[],redirects:[]}));
  s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:home+'/list',SULTAN_RESOURCES:resources}});
  const m=await s.unlock('local-covers-325!',true);await sleep(2500);
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
  const wait=async(fn,label,max=6000)=>{const end=Date.now()+max;while(Date.now()<end){if(await Promise.resolve().then(fn).catch(()=>false))return;await sleep(100)}throw new Error('timeout '+label)};
  await wait(()=>fs.existsSync(path.join(root,'data','adblock-engine-3.bin')),'local filter engine ready',15000);
  const origin=()=>m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});
  const visible=id=>guest(`(()=>{const e=document.getElementById(${JSON.stringify(id)});return !!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'})()`);
  const click=async(id)=>{const r=await guest('document.getElementById('+JSON.stringify(id)+').getBoundingClientRect().toJSON()');assert(r.width>0&&r.height>0,'unreachable '+id);const [x,y]=await origin();await m.mouse.click(x+r.x+r.width/2,y+r.y+r.height/2)};
  const results=[];
  for(const c of cases.slice((part-1)*5,part*5)){
   const out={name:c.name,essential:essential(c),expectedHidden:c.hidden};
   try{
    const url=home+'/'+c.name;
    await m.evaluate(url=>{for(const t of [...tabs])if(tabs.length>1)closeTab(t.id);newTab(url)},url);
    await wait(()=>m.evaluate(url=>tabUrl(current())===url,url),'open');
    await wait(()=>guest('document.readyState==="complete"&&document.title==='+JSON.stringify(c.name)),'loaded');await sleep(700);
    // Give the late cosmetic scan time; never inject CSS or dismiss with DOM calls.
    await sleep(1000);
    out.hidden=!(await visible(c.id));
    out.pass=out.hidden===c.hidden;
    if(c.late&&out.pass){await click('action');await sleep(700);out.revealed=await visible(c.id);out.pass=out.revealed;}
    if(essential(c)&&!c.hidden&&out.pass){await click('answer');await sleep(300);out.answered=await guest('document.body.dataset.answered==="yes"');out.pass=out.answered;}
   }catch(e){out.pass=false;out.error=e.stack||String(e)}
   results.push(out);console.log(JSON.stringify(out));
  }
  console.log(JSON.stringify({part,results,rendererErrors:s.errors},null,2));
  assert(results.every(x=>x.pass)&&s.errors.length===0,'real question or nuisance selector regression');
 }finally{if(s)await s.kill().catch(()=>{});srv.closeAllConnections();srv.close();if(root)fs.rmSync(root,{recursive:true,force:true})}
}
module.exports={cases,rules,html,matches,essential};
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
