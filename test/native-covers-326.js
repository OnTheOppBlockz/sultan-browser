// JOBS-326-B / 329: original 25 cases and four named regression pages.
// node test/native-covers-326.js --fixtures-only (HTTP + pinned Ghostery selector check)
// PART=1..6 node test/native-covers-326.js (5 native pages per disposable profile).
// A safe-to-repair variant has the cover and backdrop together; separate visible backdrops remain locked.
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
for(const c of cases){c.repair=c.lock&&c.hide&&['cookie','newsletter','app'].includes(c.kind)}
for(const name of ['menu','photo','video','checkout','map','game','chat','never-scroll'])cases.push({name:'guard-'+name,kind:'cookie',id:'CookieBanner',cls:'',lock:true,hide:true,guard:name,repair:false});
cases.push({name:'separate-backdrop',kind:'cookie',id:'CookieBanner',cls:'',lock:true,hide:true,guard:'backdrop',repair:false});
cases.push({name:'late-dialog',kind:'cookie',id:'CookieBanner',cls:'',lock:true,hide:true,repair:true,late:true});
for(const [name,extra] of [
 ['fixed-header',{smallFixed:'header'}],['chat-button',{smallFixed:'chat'}],
 ['german-cookie',{german:true}],['absolute-cover',{guard:'absolute',repair:false}]
])cases.push({name,kind:'cookie',id:'CookieBanner',cls:'',lock:true,hide:true,repair:true,...extra});
const rules=['###CookieConsent','###CookieBanner','###NewsletterOverlay','###newsletter-exit-modal','###amp-smart-banner-download','##.android-smart-banner'];
const question={cookie:'Choose cookie preferences',newsletter:'Join the newsletter',app:'Open in our app',signin:'Sign in to continue',payment:'Confirm test payment',age:'Confirm test age'};
const essential=c=>['signin','payment','age'].includes(c.kind);
function html(c){
 return `<!doctype html><meta charset="utf-8"><title>${c.name}</title>
 <style>body{margin:0;min-height:${c.guard==='never-scroll'?'100vh':'2400px'};font:18px sans-serif;overflow:${c.lock?'hidden':'auto'}}#backdrop{position:fixed;inset:0;background:#0004;z-index:2}#backdrop.absolute{position:absolute}#small-fixed{position:fixed;z-index:4;background:white}#small-fixed.header{top:0;left:0;width:100vw;height:8vh}#small-fixed.chat{bottom:0;right:0;width:60px;height:60px}section{position:fixed;top:15vh;left:15vw;width:60vw;min-height:20vh;background:white;padding:22px;border:2px solid #444;z-index:3}#action{margin:12px}button{padding:10px}</style>
 <body><button id="action">Page action</button><main><p>Local page content</p></main>
 ${c.guard&&c.guard!=='never-scroll'?'<div id="backdrop" class="'+c.guard+'" role="'+(['checkout','chat'].includes(c.guard)?'dialog':'region')+'">'+c.guard+'</div>':''}
 ${c.smallFixed?'<div id="small-fixed" class="'+c.smallFixed+'">'+(c.smallFixed==='chat'?'<button>Chat</button>':'Header')+'</div>':''}
 <section id="${c.id}" class="${c.cls}" role="dialog" aria-label="${c.german?'Cookie-Einstellungen wählen':question[c.kind]}"><p>${c.german?'Cookie-Einstellungen wählen':question[c.kind]}</p>${c.kind==='signin'?'<input type="password" aria-label="Test password">':c.kind==='payment'?'<input autocomplete="cc-number" aria-label="Test card">':c.kind==='age'?'<select aria-label="Test age"><option>18 or older</option></select>':''}<button id="answer">${essential(c)?'Continue test':c.german?'Alle ablehnen':'Dismiss'}</button></section>
 <script>document.getElementById('action').onclick=()=>document.body.dataset.clicked='yes';document.getElementById('answer').onclick=()=>{document.body.dataset.answered='yes';document.getElementById(${JSON.stringify(c.id)}).remove();document.getElementById('backdrop')?.remove();document.body.style.overflow='auto'};${c.late?'document.getElementById("action").onclick=()=>{const d=document.createElement("dialog");d.id="late";d.textContent="A real question";document.body.append(d);d.showModal()}':''}</script></body>`;
}
const list='! Local copies of six generic selectors from the default cookie/newsletter/annoyance lists\n'+rules.join('\n')+'\n';
function serve(q,r){const p=new URL(q.url,'http://localhost').pathname;if(p==='/list'){r.setHeader('content-type','text/plain');return r.end(list)}
 if(p==='/bench'){r.setHeader('content-type','text/html');return r.end('<!doctype html><title>bench</title><style>body{overflow:hidden;min-height:2400px}#bench-cover{position:fixed;inset:10vh 10vw}</style><body><section id="bench-cover"><button>Dismiss</button></section>'+('<span>benchmark </span>'.repeat(5000))+'</body>')}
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
  console.log('29/29 local HTTP fixtures and isolated selector expectations passed');
  if(process.argv.includes('--fixtures-only'))return;
  const part=Number(process.env.PART||1);assert(Number.isInteger(part)&&part>=1&&part<=6);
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
   const out={name:c.name,essential:essential(c),expectedHidden:c.hide};
   try{
    const url=home+'/'+c.name;
    await m.evaluate(url=>{for(const t of [...tabs])if(tabs.length>1)closeTab(t.id);newTab(url)},url);
    await wait(()=>m.evaluate(url=>tabUrl(current())===url,url),'open');
    await wait(()=>guest('document.readyState==="complete"&&document.title==='+JSON.stringify(c.name)),'loaded');await sleep(700);
    // Give the late cosmetic scan time; never inject CSS or dismiss with DOM calls.
    await sleep(1000);
    out.hidden=!(await visible(c.id));
    const locked=()=>guest('/^(hidden|clip)$/.test(getComputedStyle(document.body).overflowY)||getComputedStyle(document.body).position==="fixed"');
    out.locked=await locked();
    const [x,y]=await origin();await m.mouse.move(x+150,y+200);await m.mouse.wheel({deltaY:600});await sleep(350);
    out.scroll=await guest('document.scrollingElement.scrollTop');
    out.pass=out.hidden===(c.hide&&!['signin','payment'].includes(c.kind)) && /* a window with a password or card field stays */ (c.repair ? !out.locked&&out.scroll>50 : c.lock ? out.locked&&out.scroll===0 : !out.locked&&out.scroll>50);
    if(c.late&&out.pass){
     await guest('window.scrollTo(0,0)');await sleep(350);await click('action');await sleep(400);
     out.dialog=await visible('late');out.restored=await locked();out.pass=out.dialog&&out.restored;
    }
   }catch(e){out.pass=false;out.error=e.stack||String(e)}
   results.push(out);console.log(JSON.stringify(out));
  }
  if(part===5){
   const url=home+'/bench';await m.evaluate(url=>newTab(url),url);
   await wait(()=>m.evaluate(url=>tabUrl(current())===url,url),'bench');await wait(()=>guest('document.readyState==="complete"&&document.title==="bench"'),'bench loaded');await sleep(700);
   const source=fs.readFileSync(path.join(__dirname,'../ad-hiding.js'),'utf8'),helper=source.slice(source.indexOf('function scrollRepair('),source.indexOf('module.exports ='));
   const bench=await guest(`(()=>{${helper};const css='#bench-cover{display:none!important}',start=performance.now();scrollRepair('before',css,1);const middle=performance.now();const el=document.createElement('style');el.textContent=css;document.head.append(el);const applied=performance.now();scrollRepair('after','',1);const end=performance.now(),unlocked=getComputedStyle(document.body).overflowY==='auto';scrollRepair('stop','',1);el.remove();return {unlocked,beforeMS:middle-start,afterMS:end-applied,totalMS:middle-start+end-applied}})()`);
   console.log(JSON.stringify({layoutBenchmark5000:bench}));assert(bench.unlocked,'benchmark repair');
  }
  console.log(JSON.stringify({part,results,rendererErrors:s.errors},null,2));
  assert(results.every(x=>x.pass)&&s.errors.length===0,'scroll-lock regression, unexpected selector or renderer error');
 }finally{if(s)await s.kill().catch(()=>{});srv.closeAllConnections();srv.close();if(root)fs.rmSync(root,{recursive:true,force:true})}
}
module.exports={cases,rules,html,matches,essential};
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
