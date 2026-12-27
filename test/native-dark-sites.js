// node test/native-dark-sites.js --fixtures-only | node test/native-dark-sites.js
// Local invented pages, disposable profile, no real sites or real credentials.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cases=[
 ['news','<article><h1>Local headline</h1><p>News copy</p></article>',true],
 ['shop','<div class="tile"><h2>Product</h2><button>Buy</button></div>',true],
 ['forum','<blockquote>Reply</blockquote><textarea>Draft</textarea>',true],
 ['mail','<nav>Inbox</nav><div>Message</div>',true],
 ['table','<table><tr><th>Month</th><th>Total</th></tr><tr><td>June</td><td>42</td></tr></table>',true],
 ['form','<label>Name <input value="Sample"></label><select><option>Choice</option></select>',true],
 ['code','<pre><code>const item = 42;</code></pre>',true],
 ['map','<svg width="160" height="70" viewBox="0 0 160 70"><path d="M0 10L160 65" stroke="#1469aa" stroke-width="8"/><text x="20" y="35" fill="#222">River</text></svg>',false],
 ['logo','<img alt="Black mark" src="/logo.svg">',false],
 ['pictures','<img alt="Colour patches" src="/picture.svg">',false],
 ['video','<video controls poster="/picture.svg" width="160" height="90"></video>',false],
 ['charts','<svg width="160" height="70"><rect x="15" y="20" width="25" height="50" fill="#2b85c1"/><rect x="55" y="5" width="25" height="65" fill="#d54941"/></svg>',true],
 ['already-dark','<p>Always dark</p>',false],
 ['print','<article>Print view</article>',false],
 ['frame','<iframe src="/news" title="Local embedded page"></iframe>',true]
];
function html(name,body,adaptive){
 const base=name==='already-dark'?'#151515':'#fff',ink=name==='already-dark'?'#eee':'#171717';
 return '<!doctype html><meta charset="utf-8"><title>'+name+'</title><style>html{background:'+base+';color:'+ink+'}body{font:16px sans-serif}button,input,textarea,select{font:inherit}table{border-collapse:collapse}td,th{border:1px solid currentColor;padding:8px}img{width:160px;height:90px}'+(adaptive?'@media(prefers-color-scheme:dark){html{background:#181818;color:#efefef;color-scheme:dark}}':'')+'@media print{html{background:white;color:black}}</style><main>'+body+'</main>';
}
function serve(req,res){
 const u=new URL(req.url,'http://127.0.0.1'); const c=cases.find(x=>'/'+x[0]===u.pathname);
 if(c){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});return res.end(html(...c))}
 if(u.pathname==='/logo.svg'||u.pathname==='/picture.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect x="10" y="10" width="55" height="55" fill="'+(u.pathname==='/logo.svg'?'black':'#e83b32')+'"/><rect x="80" y="10" width="55" height="55" fill="#307bd3"/></svg>')}
 res.writeHead(404);res.end();
}
async function run(){
 const srv=http.createServer(serve);await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+srv.address().port;
 let root,s;
 try {
  for(const [name,body,adaptive] of cases){const r=await fetch(origin+'/'+name);assert.equal(r.status,200);assert.equal(await r.text(),html(name,body,adaptive))}
  for(const n of ['logo.svg','picture.svg']) assert.equal((await fetch(origin+'/'+n)).status,200);
  assert.equal(new Set(cases.map(c=>c[0])).size,15);
  const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  assert.match(main,/nativeTheme\.themeSource = settings\.darkSites \? 'dark' : 'system'/);
  console.log('PASS 15 local page fixtures, 2 assets and theme-source contract');
  if(process.argv.includes('--fixtures-only')){console.log('Native rendering, first-frame flash and screenshots NOT RUN');return}
  const {start,sleep}=require('./app');root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-dark-'));s=await start(root);const m=await s.unlock('fixture-dark-324!',true);
  await m.evaluate(()=>saveSetting({darkSites:true,pageFilter:'none'}));
  for(const [name,,adaptive] of cases){
   await m.evaluate(u=>newTab(u),origin+'/'+name);
   const get=()=>m.evaluate(()=>current().view.executeJavaScript(`(()=>{const h=document.documentElement,s=getComputedStyle(h);return {title:document.title,state:document.readyState,dark:matchMedia('(prefers-color-scheme:dark)').matches,background:s.backgroundColor,color:s.color,filter:s.filter,media:[...document.querySelectorAll('img,video,svg')].map(e=>getComputedStyle(e).filter),frame:document.querySelector('iframe')?.contentWindow?.matchMedia('(prefers-color-scheme:dark)').matches}})()`,true));
   let state;for(let i=0;i<80;i++){try{state=await get();if(state.title===name&&state.state==='complete')break}catch{} await sleep(250)}
   assert.equal(state?.title,name);assert(state.dark,name+' dark preference');assert.equal(state.background,adaptive?'rgb(24, 24, 24)':name==='already-dark'?'rgb(21, 21, 21)':'rgb(255, 255, 255)',name);assert.equal(state.filter,'none');assert(state.media.every(f=>f==='none'));if(name==='frame')assert.equal(state.frame,true);
   console.log(JSON.stringify({name,...state}));
  }
  await m.evaluate(()=>saveSetting({darkSites:false}));await sleep(700);
  console.log('PASS 15 native settled-style cases; first-frame flash, actual video playback, print output and contrast remain visual checks');
 } finally {if(s)await s.kill();srv.closeAllConnections();srv.close();if(root)fs.rmSync(root,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
