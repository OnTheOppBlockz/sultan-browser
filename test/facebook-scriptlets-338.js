// JOBS-338: invented social-feed response compatibility, loopback only.
// CHROMIUM, SULTAN_336_LIST_DIR and SULTAN_336_RESOURCES as in youtube-scriptlets-336.js.
// PART=1 (JSON.parse), 2 (XHR text/JSON), 3 (interactive feed); --fixtures-only.
// A fresh control and script-enabled page per part. 57s watchdog.
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const {lists,engineCode,selectedRules,original}=require('./youtube-scriptlets-336');
const pad='x'.repeat(1200);
const viewer={id:'viewer',title:'Invented everyday post',comments:[{id:'comment',text:'Fictional comment'}],messages:[{id:'message',text:'Fictional message'}],video:{id:'video',title:'Synthetic clip'},login:{label:'Local sign-in'},photo:{label:'Local photo upload'}};
const ad={id:'sponsored-fixture',__typename:'MarketplaceFeedAdStory',sponsored_data:{ad_id:'invented'},tracking:{__typename:'SponsoredData'},description:pad};
const legit={id:'organic-fixture',__typename:'OrganicStory',viewer,description:pad};
const edge=(node,category='NORMAL')=>({category,node,cursor:null});
function data(){
 return {data:{viewer:{news_feed:{edges:[edge(legit),edge(ad,'SPONSORED')]},sideFeedUnit:{nodes:[{new_adverts:{nodes:[legit,ad]}}]}},category:'NORMAL',node:legit}};
}
function boot(){return {require:[['fixture',null,null,[{__bbox:{require:[['fixture',null,null,[null,{__bbox:{result:{data:{viewer:{marketplace_feed_stories:{edges:[edge({story:legit}),edge({story:ad})]}}}}}}]]]} }]]],viewer};}
const routes={'/api/graphql?case=feed':JSON.stringify(data()),'/api/graphql?case=separate':JSON.stringify({data:{category:'SPONSORED',node:ad}})+'\n'+JSON.stringify({data:{category:'NORMAL',node:legit}})};
const markup='<main><h1>Local feed</h1><div id="posts"></div><button id="comment">Comment</button><button id="message">Message</button><button id="video">Video</button><button id="login">Sign in</button><label>Photo <input id="photo" type="file"></label><input id="credential" value="invented" type="password"><div id="feedback"></div></main>';
function fixture(code=''){
 const server=http.createServer((q,r)=>{const u=new URL(q.url,'http://fixture');r.setHeader('Cache-Control','no-store');
  if(u.pathname==='/scripts.js'){r.setHeader('Content-Type','application/javascript');return r.end(code)}
  if(u.pathname==='/'){r.setHeader('Content-Type','text/html');return r.end('<!doctype html>'+(u.searchParams.get('active')==='1'?'<script src="/scripts.js"></script>':'')+markup+'<script id="boot" type="application/json">'+JSON.stringify(boot())+'</script><script id="feed" type="application/json">'+JSON.stringify(data())+'</script>')}
  if(q.url in routes){r.setHeader('Content-Type','application/json');return r.end(routes[q.url])}
  r.statusCode=404;r.end('not found');
 });return {async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});return server.address().port},close(){server.closeAllConnections();server.close()}};
}
async function inspect(part){
 const snap=x=>JSON.parse(JSON.stringify(x));
 const xhr=(url,type)=>new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('GET',url);x.responseType=type;x.onload=()=>ok(x.response);x.onerror=no;x.timeout=3000;x.ontimeout=no;x.send()});
 const root=JSON.parse(document.getElementById('boot').textContent);
 const feed=JSON.parse(document.getElementById('feed').textContent);
 const marketplace=root.require?.[0]?.[3]?.[0]?.__bbox?.require?.[0]?.[3]?.[1]?.__bbox?.result?.data?.viewer?.marketplace_feed_stories?.edges||[];
 if(part===1)return {feed:snap(feed),marketplace:snap(marketplace),viewer:snap(root.viewer)};
 const text=await xhr('/api/graphql?case=feed',''),json=await xhr('/api/graphql?case=feed','json'),lines=await xhr('/api/graphql?case=separate','');
 // JSONL transport: parse rows individually rather than parsing a whole multiline string.
 const separate=lines.split('\n').filter(Boolean).map(l=>JSON.parse(l));
 if(part===2)return {text:JSON.parse(text),json:snap(json),separate:snap(separate)};
 const result=JSON.parse(text),nodes=result.data.viewer.news_feed.edges.map(e=>e.node).filter(n=>n&&n.id);
 const posts=document.getElementById('posts');window.clicked=[];
 for(const n of nodes){const b=document.createElement('button');b.dataset.id=n.id;b.textContent=n.viewer?.title||n.id;b.addEventListener('click',()=>window.clicked.push(n.id));posts.appendChild(b)}
 for(const id of ['comment','message','video','login'])document.getElementById(id).addEventListener('click',()=>window.clicked.push(id));
 document.getElementById('photo').addEventListener('change',()=>window.clicked.push('photo'));
 return {nodes:snap(nodes),viewer:snap(nodes.find(n=>n.id==='organic-fixture')?.viewer)};
}
function marker(x,id){return JSON.stringify(x).includes('"'+id+'"')}
async function checks(part,control,active){
 if(part===1){
  assert(marker(control.marketplace,'sponsored-fixture'),'positive baseline marketplace');
  assert(!marker(active.marketplace,'sponsored-fixture'),'sponsored marketplace story remains');
  assert(marker(active.marketplace,'organic-fixture'),'ordinary marketplace story lost');
  assert.deepEqual(active.viewer,viewer);assert.deepEqual(active.feed.data.viewer.news_feed.edges.find(e=>e.node?.id==='organic-fixture')?.node,legit);
 }else if(part===2){
  assert(marker(control.text,'sponsored-fixture'),'positive baseline feed');
  assert(!marker(active.text.data.viewer.news_feed,'sponsored-fixture'),'sponsored feed story remains in text');
  assert(!marker(active.separate,'sponsored-fixture'),'sponsored JSONL story remains');
  const normal=active.text.data.viewer.news_feed.edges.find(e=>e.node?.id==='organic-fixture')?.node;
  assert.deepEqual(normal,legit);assert.deepEqual(active.separate.find(x=>x.data?.node?.id==='organic-fixture')?.data.node,legit);
  // Some rules only hook text response; JSON mode still must preserve the organic story.
  assert.deepEqual(active.json.data.viewer.news_feed.edges.find(e=>e.node?.id==='organic-fixture')?.node,legit);
 }else{
  assert(marker(control.nodes,'sponsored-fixture'),'positive baseline rendered feed');
  assert(!marker(active.nodes,'sponsored-fixture'),'sponsored rendered story remains');assert.deepEqual(active.viewer,viewer);
 }
}
async function selfcheck(){
 const f=fixture(),port=await f.listen();try{const url='http://127.0.0.1:'+port;assert((await (await fetch(url)).text()).includes('Local feed'));for(const [p,body] of Object.entries(routes)){assert.equal(await (await fetch(url+p)).text(),body)}assert(marker(boot(),'sponsored-fixture'));assert(marker(data(),'organic-fixture'));console.log('PASS invented boot, GraphQL text/JSONL routes and page controls (no browser execution)')}finally{f.close()}
}
async function run(){
 const part=Number(process.env.PART||1);assert(part>=1&&part<=3);
 const all=lists(),{rules}=selectedRules(all,'facebook'),compiled=engineCode(all,original(),process.env.SULTAN_336_RESOURCES,'facebook');assert(compiled.scripts>0);
 console.log('Facebook scoped literals='+rules.length+' runtime matches='+compiled.scripts+' resources sha256='+compiled.digest);
 const chromium=process.env.CHROMIUM;assert(chromium,'Set CHROMIUM');const puppeteer=require('puppeteer-core');const f=fixture(compiled.code),port=await f.listen();
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fb338-'));const image=path.join(tmp,'synthetic.png');fs.writeFileSync(image,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=','base64'));let b;try{b=await puppeteer.launch({executablePath:chromium,headless:true,args:['--disable-gpu','--no-proxy-server','--disable-background-networking',...(process.platform==='linux'&&process.getuid?.()===0?['--no-sandbox']:[])]});
 const p=await b.newPage();await p.setRequestInterception(true);p.on('request',req=>{const u=new URL(req.url());if(u.hostname==='127.0.0.1'&&u.port===String(port))req.continue().catch(()=>{});else req.abort().catch(()=>{})});
 const results=[];for(const active of [0,1]){await p.goto('http://127.0.0.1:'+port+'/?active='+active);results.push(await p.evaluate(inspect,part));
 if(part===3){await new Promise(r=>setTimeout(r,900));for(const selector of ['[data-id="organic-fixture"]','#comment','#message','#video','#login']){await p.click(selector);await new Promise(r=>setTimeout(r,500))}
 const file=await p.$('#photo');await file.uploadFile(image);assert.deepEqual(await p.evaluate(()=>window.clicked),['organic-fixture','comment','message','video','login','photo']);assert.equal(await p.$eval('#credential',e=>e.value),'invented');}}
 await checks(part,...results);console.log(JSON.stringify({part,result:'PASS',scripts:compiled.scripts}));
 }finally{if(b)await b.close();f.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--child'))run().catch(e=>{console.error(e.stack);process.exitCode=1});
else{const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{}process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});}
