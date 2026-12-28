// JOBS-336: local, invented player responses. Never visits YouTube.
// SULTAN_336_LIST_DIR: current public uAssets text sources (filters, yearly parts,
// quick-fixes, privacy, annoyances-cookies/others, etc). SULTAN_336_RESOURCES: authentic
// Ghostery/uBlock resources.json. CHROMIUM: sandbox-capable local Chromium executable.
// PART=1 (combined); PART=2..N (one matched rule per shard; --inventory prints N).
// COST=1: all six cases (or PART=1..6 for one), baseline from local git tag v3.2.0.
// Optional SULTAN_336_BASE_SOURCE overrides that file; each child has a 57s watchdog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const BASE='https://ublockorigin.github.io/uAssets/filters/',URL_YT='https://www.youtube.com/watch?v=fixture';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const original=()=>fs.readFileSync(path.join(__dirname,'..','ad-blocking.js'),'utf8');
function lists(){
 const root=process.env.SULTAN_336_LIST_DIR;assert(root,'Set SULTAN_336_LIST_DIR');const {clean}=require('../filter-lists');
 const names=fs.readdirSync(root).filter(n=>/^(filters(?:-(?:20\d\d|general))?|privacy|quick-fixes|unbreak|badware|annoyances-cookies|annoyances-others)(?:\.min)?\.txt$/.test(n));
 assert(names.some(n=>n.startsWith('filters'))&&names.some(n=>n.startsWith('quick-fixes')),'Incomplete list snapshot');
 const texts=names.map(n=>{const b=fs.readFileSync(path.join(root,n),'utf8'),key=n.replace(/^filters-[^.]+\.txt$/,'filters.min.txt').replace(/^(filters|privacy|quick-fixes|unbreak|badware)\.txt$/,'$1.min.txt');return clean(b,BASE+key);});
 (process.env.COST==='1'?console.error:console.log)('List snapshot '+hash(texts.join('\n'))+' ('+names.length+' files)');return texts.join('\n');
}
function selectedRules(text,host='youtube'){
 const accepts=h=>[host+'.com','www.'+host+'.com',host+'.*','www.'+host+'.*'].includes(h.trim());
 const records=new Set(),except=[];
 for(const line of text.split('\n')){const m=/^([^#]+)(##|#@#)\+js\((.*)\)$/.exec(line);if(!m||!m[1].split(',').some(accepts)||m[1].split(',').some(x=>x==='~www.'+host+'.com'||x==='~'+host+'.com'))continue;
  const normalized='www.'+host+'.com'+m[2]+'+js('+m[3]+')';if(m[2]==='#@#')except.push(normalized);else records.add(normalized);
 }
 return {rules:[...records],except:[...new Set(except)]};
}
function engineCode(text,source=original(),resourceFile=process.env.SULTAN_336_RESOURCES,host='youtube'){
 const G=require('@ghostery/adblocker');assert(resourceFile,'Set SULTAN_336_RESOURCES');
 const bytes=fs.readFileSync(resourceFile,'utf8'),engine=G.FiltersEngine.parse(text,{loadCosmeticFilters:true,loadNetworkFilters:false,loadExtendedSelectors:true});
 engine.updateResources(bytes,hash(bytes));let handler;const old=G.CosmeticFilter.prototype.getScript;
 // Load the *actual* production code section and synchronous IPC handler, not a copied join/encoding implementation.
 const start=source.indexOf('/* ---------- uBlock Origin\'s anti-ad scripts'),end=source.indexOf('/* ---------- whole ad pages',start);assert(start>=0&&end>start);
 try{vm.runInNewContext(source.slice(start,end),{vm,require:n=>{assert.equal(n,'@ghostery/adblocker');return G},ipcMain:{on:(n,fn)=>{assert.equal(n,'sultan:begin');handler=fn}},ctx:{isPage:()=>true,settings:{adblock:true},blocker:engine,blockingPausedFor:()=>false,siteOf:()=>host+'.com'},disguiseFor:()=>null,URL});
  assert.equal(typeof handler,'function');let scripts=0;const actual=engine.getCosmeticsFilters.bind(engine);engine.getCosmeticsFilters=o=>{const r=actual(o);scripts=r.scripts?.length||0;return r};const event={sender:{}};handler(event,host==='youtube'?URL_YT:'https://www.'+host+'.com/');const {code}=event.returnValue;assert.equal(typeof code,'string');return {code,scripts,digest:hash(bytes)};
 }finally{G.CosmeticFilter.prototype.getScript=old}
}
function obj(kind='normal'){
 const data={playabilityStatus:{status:'OK'},streamingData:{formats:[{itag:18,url:'/fake-video'}],adaptiveFormats:[{itag:140,url:'/fake-audio'}]},captions:{playerCaptionsTracklistRenderer:{captionTracks:[{baseUrl:'/captions'}]}},videoDetails:{videoId:'fixture',title:'Invented title',isLive:false},nextVideo:{id:'next'},comments:{count:7},auxiliaryUi:{messageRenderers:{upsellDialogRenderer:{ad:true},viewerNotice:{message:'fictional'}}},adPlacements:[{adSlotRenderer:{kind:'ad'}}],adSlots:[{ad:'A'}],playerAds:[{ad:'B'}],adBreakHeartbeatParams:'synthetic'};
 if(kind==='live'){data.videoDetails.isLive=true;data.streamingData.hlsManifestUrl='/made-up.m3u8'}
 if(kind==='age')data.playabilityStatus={status:'AGE_CHECK_REQUIRED',reason:'Synthetic age prompt'};
 if(kind==='error'){delete data.streamingData;data.playabilityStatus={status:'ERROR',reason:'Synthetic player error'};}
 return data;
}
const clone=x=>JSON.parse(JSON.stringify(x));
function desired(x){
 if(Array.isArray(x))return x.map(desired);if(x===null||typeof x!=='object')return x;
 return Object.fromEntries(Object.entries(x).filter(([k])=>!['adPlacements','adSlots','playerAds','no_ads','upsellDialogRenderer','adBreakHeartbeatParams'].includes(k)).map(([k,v])=>[k,desired(v)]));
}
const routes=['/player?mode=normal','/player?mode=live','/player?mode=age','/player?mode=error','/player?mode=empty','/player?mode=nonjson','/playlist?list=fixture','/resolve_url?x=1','/get_watch?x=1','/reel_watch_sequence?x=1','/comments?x=1'];
function response(url){
 const u=new URL(url,'http://fixture'),kind=u.searchParams.get('mode')||'normal';
 if(kind==='nonjson')return 'not JSON – synthetic';if(kind==='empty')return '{}';
 const data=obj(kind);
 if(u.pathname==='/playlist')return JSON.stringify({playerResponse:data,viewer:{next:'next'}});
 if(u.pathname==='/resolve_url')return JSON.stringify({endpoint:{watchEndpoint:{unserializedPrefetchData:{playerResponse:data}}},viewer:{next:'next'}});
 if(u.pathname==='/reel_watch_sequence')return JSON.stringify({entries:[{command:{reelWatchEndpoint:{adClientParams:{isAd:true},videoId:'ad'}}},{command:{reelWatchEndpoint:{videoId:'viewer'}}}]});
 if(u.pathname==='/comments')return JSON.stringify({comments:{count:7},next:'next'});
 return JSON.stringify(data);
}
function pageJS(){return String(async function(){
 const output={};
 window.ytcfg={data_:{INNERTUBE_CONTEXT:{client:{userAgent:'Mozilla/5.0 (Fixture)'}}}};
 const initial=JSON.parse(document.querySelector('#initial').textContent);window.ytInitialPlayerResponse=initial;window.playerResponse=JSON.parse(document.querySelector('#initial').textContent);
 const snap=value=>{try{return JSON.parse(JSON.stringify(value))}catch(e){return {error:String(e)}}};
 output.initial=snap(window.ytInitialPlayerResponse);output.playerResponse=snap(window.playerResponse);
 const ordinary={click:0,timer:0,interval:0};document.querySelector('#play').addEventListener('click',()=>ordinary.click++);document.querySelector('#play').click();await new Promise(ok=>setTimeout(()=>{ordinary.timer++;ok()},25));
 await new Promise(ok=>{const i=setInterval(()=>{ordinary.interval++;clearInterval(i);ok()},25)});output.ordinary=ordinary;
 output.fetch={};output.xhr={};output.xhrJson={};
 for(const p of JSON.parse(document.querySelector('#routes').textContent)){
  try{const r=await fetch(p);output.fetch[p]=await r.text()}catch(e){output.fetch[p]='ERR:'+e.name}
  for(const [name,type] of [['xhr',''],['xhrJson','json']])try{output[name][p]=await new Promise(ok=>{const x=new XMLHttpRequest();x.open('GET',p);x.responseType=type;x.onload=()=>ok(type?snap(x.response):x.responseText);x.onerror=()=>ok('ERR:XHR');x.timeout=2000;x.ontimeout=()=>ok('ERR:TIMEOUT');x.send()})}catch(e){output[name][p]='ERR:'+e.name}
 }
 output.parsed={};for(const p of JSON.parse(document.querySelector('#routes').textContent)){try{output.parsed[p]=JSON.parse(output.fetch[p])}catch{output.parsed[p]=null}}
 window.fixtureResult=output;
})}
function fixture(code='',options={}){
 let port;const seen=[];const server=http.createServer((q,r)=>{
 const u=new URL(q.url,'http://fixture');seen.push(u.pathname);r.setHeader('Cache-Control','no-store');
 if(u.pathname==='/api/stats/atr')return r.end('synthetic telemetry response');
 if(u.pathname==='/effect-control')return r.end('ordinary response');
 if(u.pathname==='/effect'){r.setHeader('Content-Type','text/html');return r.end('<!doctype html>'+(u.searchParams.get('active')==='1'?'<script src="/scripts.js"></script>':'')+require('./scriptlet-effects-338').markup)}
 if(u.pathname==='/scripts.js'){r.setHeader('Content-Type','application/javascript');return r.end(code)}
 if(u.pathname==='/frame'){r.setHeader('Content-Type','text/html');return r.end('<!doctype html>'+(u.searchParams.get('matched')==='1'?'<script src="/scripts.js"></script>':'')+'<script>window.firstScriptMs=performance.now();</script>')}
 if(u.pathname==='/cost'){const count=+u.searchParams.get('n'),same=u.searchParams.get('same')==='1';r.setHeader('Content-Type','text/html');return r.end('<!doctype html><script src="/scripts.js"></script><script>window.firstScriptMs=performance.now()</script>'+Array.from({length:count},(_,i)=>'<iframe src="http://'+(same?'127.0.0.1':'localhost')+':'+port+'/frame?matched='+(same?1:0)+'&i='+i+'"></iframe>').join(''))}
 if(u.pathname==='/'){r.setHeader('Content-Type','text/html');return r.end('<!doctype html><script src="/scripts.js"></script><script id="initial" type="application/json">'+JSON.stringify(obj())+'</script><script id="routes" type="application/json">'+JSON.stringify(routes)+'</script><button id="play">Play fixture</button><script>('+pageJS()+')()</script>')}
 r.setHeader('Content-Type',u.searchParams.get('mode')==='nonjson'?'text/plain':'application/json');r.end(response(q.url));
 });return {seen,async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;return port;},close(){server.closeAllConnections();server.close()}};
}
function parsed(x){if(typeof x!=='string')return x;try{return JSON.parse(x)}catch{return x}}
function assertPreserve(got,expected){
 if(Array.isArray(expected)) {if(expected.length&&expected[0]?.command?.reelWatchEndpoint?.adClientParams?.isAd)expected=expected.filter(x=>!x.command?.reelWatchEndpoint?.adClientParams?.isAd);assert.deepEqual(desired(got),desired(expected));return}
 if(expected?.entries?.[0]?.command?.reelWatchEndpoint?.adClientParams?.isAd){assert(got&&Array.isArray(got.entries));assert(got.entries.some(e=>e.command?.reelWatchEndpoint?.videoId==='viewer'));assert.deepEqual(got.entries.find(e=>e.command?.reelWatchEndpoint?.videoId==='viewer'),expected.entries[1]);return}
 assert.deepEqual(desired(got),desired(expected));
}
function verify(result,combined,rule=''){
 const match=rule.match(/\+js\(([^,)]*)/),name=match?.[1]||'';
 const r=(family,p)=>parsed(result[family][p]);
 const missing=(o,k)=>assert(o&&!(k in o),name+' target '+k+' remains');
 const effect=[];
 if(!combined){
  if(/^(set|set-constant)$/.test(name)){const target=rule.match(/(?:ytInitialPlayerResponse|playerResponse)\.(playerAds|adPlacements|adSlots)/);if(target){missing(rule.includes('ytInitialPlayerResponse')?result.initial:result.playerResponse,target[1]);effect.push('initial '+target[1]);}}
  if(/^(json-prune-fetch-response|json-prune-xhr-response)$/.test(name)){const family=name.includes('fetch')?'fetch':'xhr';
   if(rule.includes('reelWatchSequenceResponse')||rule.includes('reel_watch_sequence')){const a=r(family,'/reel_watch_sequence?x=1');assert(!a.entries.some(e=>e.command?.reelWatchEndpoint?.adClientParams?.isAd),'ad entry remains');effect.push('reel');}
   else if(rule.includes('resolve_url')){const a=r(family,'/resolve_url?x=1').endpoint.watchEndpoint.unserializedPrefetchData.playerResponse;for(const k of ['playerAds','adPlacements','adSlots'])missing(a,k);effect.push('prefetch');}
   else if(rule.includes('playlist?')){const a=r(family,'/playlist?list=fixture').playerResponse;for(const k of ['adPlacements','adSlots'])missing(a,k);effect.push('playlist');}
   else if(rule.includes('adPlacements')||rule.includes('adSlots')){const a=r(family,'/player?mode=normal');for(const k of ['adPlacements','adSlots'])if(rule.includes(k))missing(a,k);effect.push('player');}
  }
  if(/^(trusted-rpfr|trusted-replace-fetch-response)$/.test(name)){const k=rule.includes('adPlacements')?'adPlacements':rule.includes('adSlots')?'adSlots':'';if(k&&rule.includes('player?')){missing(r('fetch','/player?mode=normal'),k);effect.push('fetch rename');}else if(k&&rule.includes('get_watch?')){missing(r('fetch','/get_watch?x=1'),k);effect.push('watch rename');}}
  if(name==='json-prune'&&rule.includes('entries.[-]')){const x=result.parsed['/reel_watch_sequence?x=1'];assert(x.entries.every(e=>!e.command?.reelWatchEndpoint?.adClientParams?.isAd),'parse ad entry remains');effect.push('parse reel');}
  if(name==='json-prune'&&rule.includes('upsellDialogRenderer')){missing(result.initial.auxiliaryUi.messageRenderers,'upsellDialogRenderer');effect.push('parse upsell');}
 }

 assert.deepEqual(result.ordinary,{click:1,timer:1,interval:1});
 assertPreserve(result.initial,obj());assertPreserve(result.playerResponse,obj());
 for(const p of routes){const want=parsed(response(p));for(const family of ['fetch','xhr','xhrJson']){
  const value=parsed(result[family][p]);if(p.includes('nonjson')&&family==='xhrJson'){assert.equal(value,null);continue}
  assertPreserve(value,want);
 }}
 if(combined){
  for(const k of ['adPlacements','adSlots','playerAds'])assert(!(k in result.initial),'initial '+k+' remains');
  for(const p of routes.filter(x=>x.startsWith('/player?')&&!/empty|nonjson/.test(x))){for(const family of ['fetch','xhr','xhrJson']){const a=parsed(result[family][p]);for(const k of ['adPlacements','adSlots'])assert(!(k in a),family+' '+p+' '+k+' remains')}}
  assert(!('adSlots'in parsed(result.fetch['/playlist?list=fixture']).playerResponse),'playlist ad slot remains');
  assert(!('playerAds'in parsed(result.fetch['/resolve_url?x=1']).endpoint.watchEndpoint.unserializedPrefetchData.playerResponse),'prefetch ad remains');
  const reel=parsed(result.fetch['/reel_watch_sequence?x=1']);assert(!reel.entries.some(x=>x.command?.reelWatchEndpoint?.adClientParams?.isAd),'reel ad entry remains');
 }
 return effect;
}
async function selfcheck(){
 const f=fixture(),port=await f.listen();try{const base='http://127.0.0.1:'+port;const page=await (await fetch(base)).text();for(const m of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);for(const p of routes){let r=await fetch(base+p);assert(r.ok);assert.equal(await r.text(),response(p))}assert.deepEqual(desired(obj()).videoDetails,obj().videoDetails);console.log('PASS '+routes.length+' local synthetic responses; first page script parse; no native script execution claimed.')}finally{f.close()}
}
async function browserRun(){
 const part=+process.env.PART||1,all=lists(),{rules,except}=selectedRules(all);
 (process.env.COST==='1'?console.error:console.log)('Literal scoped candidates: '+rules.length+'; exceptions: '+except.length);
 if(process.argv.includes('--inventory')){const r=engineCode(all);console.log('Combined scripts='+r.scripts+'; PART=1..'+(rules.length+1));return}
 const chromium=process.env.CHROMIUM;assert(chromium,'Set CHROMIUM to a sandbox-capable local executable');
 const puppeteer=require('puppeteer-core'),cost=process.env.COST==='1';
 assert(cost?part>=1&&part<=6:part>=1&&part<=rules.length+1);
 const selected=cost||part===1?all:[rules[part-2],...except].join('\n');
 const after=engineCode(selected);assert(after.scripts>0,'No engine-matched scripts; rule could be overridden or absent');(cost?console.error:console.log)('Engine scripts='+after.scripts+'; resource sha256='+after.digest);
 const baseSource=process.env.SULTAN_336_BASE_SOURCE;
 const baseline=()=>{if(baseSource)return fs.readFileSync(baseSource,'utf8');const r=spawnSync('git',['show','v3.2.0:ad-blocking.js'],{cwd:path.join(__dirname,'..'),encoding:'utf8'});assert.equal(r.status,0,'Local repository must contain tag v3.2.0: '+r.stderr);return r.stdout};
 const versions=cost?[['before',engineCode(selected,baseline())],['after',after]]:[['after',after]];
 const costRows=[];
 for(const [version,compiled] of versions){
 const f=fixture(compiled.code),port=await f.listen(),url='http://127.0.0.1:'+port;let b;
 try{b=await puppeteer.launch({executablePath:chromium,headless:true,args:['--disable-gpu','--no-proxy-server','--disable-background-networking',...(process.platform==='linux'&&process.getuid?.()===0?['--no-sandbox']:[])]});const p=await b.newPage();await p.setRequestInterception(true);p.on('request',req=>{const u=new URL(req.url());if(['127.0.0.1','localhost'].includes(u.hostname)&&u.port===String(port))req.continue().catch(()=>{});else req.abort().catch(()=>{})});
  if(cost){
   const count=[1,8,30][(part-1)%3],same=part<=3;const rows=[];
   for(let i=0;i<5;i++){await p.goto(url+'/cost?n='+count+'&same='+(same?1:0),{waitUntil:'load'});for(let phase of ['first','reload']){if(phase==='reload')await p.reload({waitUntil:'load'});const sample=await Promise.all(p.frames().map(fr=>fr.evaluate(()=>({first:window.firstScriptMs??null,heap:performance.memory?.usedJSHeapSize??null}))));const metrics=await p.metrics();rows.push({version,count,same,phase,frameSamples:sample,mainHeap:metrics.JSHeapUsedSize})}}
   const median=a=>{a=a.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?a[Math.floor(a.length/2)]:null};
   const summary={version,bytes:Buffer.byteLength(compiled.code),count,same};for(const phase of ['first','reload']){const a=rows.filter(x=>x.phase===phase);assert(a.every(x=>x.frameSamples.length===count+1&&x.frameSamples.every(y=>Number.isFinite(y.first))), 'missing frame timestamp');summary[phase]={mainMs:median(a.map(x=>x.frameSamples[0].first)),childMedianMs:median(a.map(x=>median(x.frameSamples.slice(1).map(y=>y.first)))),childMaxMs:median(a.map(x=>Math.max(...x.frameSamples.slice(1).map(y=>y.first)))),mainHeapBytes:median(a.map(x=>x.mainHeap)),frameHeapMedianBytes:median(a.map(x=>median(x.frameSamples.slice(1).map(y=>y.heap))))}}costRows.push(summary);
  }else{
   await p.goto(url,{waitUntil:'load'});await p.waitForFunction(()=>window.fixtureResult,{timeout:15000});const observed=await p.evaluate(()=>window.fixtureResult);
   const effects=verify(observed,part===1,rules[part-2]);const rule=rules[part-2]||'',extra=require('./scriptlet-effects-338'),k=extra.kind(rule);if(k&&!effects.length){await p.goto(url+'/effect?active=0');const control=await p.evaluate(extra.probe,k,rule);await p.goto(url+'/effect?active=1');const seen=f.seen.length;const active=await p.evaluate(extra.probe,k,rule);extra.verify(control,active);if(k==='xhr-block')assert(!f.seen.slice(seen).includes('/api/stats/atr'),'blocked synthetic request reached fixture server');effects.push(k+' positive control')};console.log(JSON.stringify({part,script:part===1?'combined':rules[part-2].split('(')[1].split(',')[0].replace(')',''),result:'PASS',positiveEffects:effects,proof:effects.length||part===1?'content preserved and targeted checks passed':'preservation only: '+extra.reason(rule)}));
  }
 }finally{if(b)await b.close();f.close()}
 }
 if(cost)console.log(JSON.stringify({case:part,frames:costRows[0].count,same:costRows[0].same,before:costRows[0],after:costRows[1]}));
}
if(require.main!==module){module.exports={lists,selectedRules,engineCode,original};}
else if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--inventory')||process.argv.includes('--child'))browserRun().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.env.COST==='1'&&!process.env.PART){for(let part=1;part<=6;part++){const r=spawnSync(process.execPath,[__filename],{stdio:'inherit',env:{...process.env,PART:String(part)}});if(r.status!==0)process.exitCode=1}}
else{const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{}process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});c.on('error',e=>{clearTimeout(timer);console.error(e.stack);process.exitCode=1});}
