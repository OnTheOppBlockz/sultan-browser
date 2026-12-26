// Video sites put traps around their player: the film starts with the first click, and no ad opens. xvfb-run -a node test/click-traps.js
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path');const {sleep,start,step,done}=require('./app');(async()=>{let p;const at=(h,q)=>`http://${h}.localhost:${p}${q}`;
const PLAYER=(trap)=>`<title>player</title><body style="margin:0;background:#222"><button id=play style="width:300px;height:150px" onclick="window.played=(window.played||0)+1">play</button><script>${trap}</script>`;
const traps={
 none:'',
 first:`let n=0;document.addEventListener('click',()=>{if(!n++)window.open('AD')},true)`,
 behind:`document.addEventListener('mousedown',()=>{const w=window.open('AD','_blank','width=300,height=200');window.focus()},{once:true})`,
 link:`document.addEventListener('click',()=>{const a=document.createElement('a');a.href='AD';a.target='_blank';document.body.append(a);a.click()},{once:true,capture:true})`,
 top:`document.addEventListener('click',()=>{top.location.href='AD'},{once:true,capture:true})`,
 blank:`document.addEventListener('click',()=>{const w=window.open('about:blank');if(w)w.location='AD'},{once:true,capture:true})`,
 form:`document.addEventListener('click',()=>{const f=document.createElement('form');f.action='AD';f.target='_blank';document.body.append(f);f.submit()},{once:true,capture:true})`};
const sv=http.createServer((q,r)=>{const h=q.headers.host.split('.')[0];r.setHeader('Content-Type','text/html');if(h==='lists')return r.end('');const k=q.url.slice(1);
if(h==='ad')return r.end('<title>AD</title>ad');if(h==='player')return r.end(PLAYER((traps[k]||'').replaceAll('AD',at('ad','/x'))));
r.end(`<title>Tube</title><style>body{margin:0}</style><iframe src="${at('player','/'+k)}" width=300 height=150 style="border:0" allowfullscreen></iframe>${'<p>About this film</p>'.repeat(20)}`)});await new Promise(r=>sv.listen(0,r));p=sv.address().port;
const s=await start(fs.mkdtempSync(path.join(os.tmpdir(),'tr-')),{env:{SULTAN_FILTER_LISTS:at('lists','/')}}),m=await s.unlock('traps-123456',true);
for(const k of Object.keys(traps)){await m.evaluate(u=>{for(const t of tabs.slice(1))closeTab(t.id);newTab(u)},at('tube','/'+k));await sleep(1500);const r=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});
for(let i=0;i<2;i++){await m.mouse.click(r[0]+100,r[1]+70);await sleep(900)}
const urls=await m.evaluate(()=>tabs.slice(1).map(t=>{try{return t.view.getURL().replace(/^file.*c=/,'stopped ')}catch{return''}}));const f=s.browser.targets().filter(t=>t.url().includes('player.localhost')).at(-1);let played='?';try{const c=await f.createCDPSession();played=(await c.send('Runtime.evaluate',{expression:'window.played||0'})).result.value}catch(e){played=e.message.slice(0,40)}
const ads=s.browser.targets().filter(t=>t.url().includes('ad.localhost')).length;await step('trap: '+k,()=>(played===2&&!ads&&urls.length===1)||{played,ads,urls})}
await s.kill();sv.closeAllConnections();sv.close();done()})().catch(e=>{console.log('FAIL  '+e.stack);process.exit(1)})
