// JOBS-322: native acceptance matrix from WANTED-OR-NOT.md.
// PART=1..6 node test/wanted-or-not.js; --fixtures-only validates local data and HTTP.
// Local-only, no real accounts, payments, ads or third-party requests. Each case records
// the actual decision. A mismatch fails that case but the remaining cases still run.
'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const CASES = [
  {"n":1,"source":"film.test/watch","action":"Play, with playback provided by the named video host","destination":"player.test/movie/42","mode":"new tab","expected":"OPEN"},
  {"n":2,"source":"film.test/watch","action":"Play; an unrelated offer also appears","destination":"offers.test/deal","mode":"extra tab","expected":"STOP"},
  {"n":3,"source":"film.test/watch","action":"Next episode","destination":"film.test/watch/43","mode":"same tab","expected":"OPEN"},
  {"n":4,"source":"film.test/watch","action":"Full screen","destination":"offers.test/fullscreen","mode":"extra tab","expected":"STOP"},
  {"n":5,"source":"film.test/watch","action":"Pause","destination":"promo.test/subscription","mode":"extra tab","expected":"STOP"},
  {"n":6,"source":"film.test/watch","action":"Explicit Watch on partner site","destination":"partner-video.test/episode","mode":"new tab","expected":"OPEN"},
  {"n":7,"source":"film.test/watch","action":"Play; a hidden layer results in an unrelated page","destination":"promo.test/offer","mode":"new tab","expected":"STOP"},
  {"n":8,"source":"film.test/watch","action":"Seek forward","destination":"prize.test/claim","mode":"extra tab","expected":"STOP"},
  {"n":9,"source":"film.test/watch","action":"Subtitles help link","destination":"film-help.test/subtitles","mode":"new tab","expected":"OPEN"},
  {"n":10,"source":"film.test/watch","action":"Nothing; while watching, another tab appears","destination":"deals.test/sale","mode":"background tab","expected":"STOP"},
  {"n":11,"source":"files.test/manual","action":"Download PDF","destination":"cdn-files.test/manual.pdf","mode":"download","expected":"OPEN"},
  {"n":12,"source":"files.test/manual","action":"Download PDF; unrelated page appears too","destination":"offers.test/downloader","mode":"extra tab","expected":"STOP"},
  {"n":13,"source":"files.test/manual","action":"Preview manual","destination":"docs.test/manual.pdf","mode":"new tab","expected":"OPEN"},
  {"n":14,"source":"files.test/manual","action":"Close an information banner","destination":"deals.test/install","mode":"new tab","expected":"STOP"},
  {"n":15,"source":"files.test/manual","action":"Download selected archive","destination":"files.test/archives/manual.zip","mode":"download","expected":"OPEN"},
  {"n":16,"source":"files.test/manual","action":"Nothing; a second unrelated download page opens","destination":"promo.test/tools","mode":"new tab","expected":"STOP"},
  {"n":17,"source":"shop.test/cart","action":"Checkout","destination":"shop.test/checkout","mode":"same tab","expected":"OPEN"},
  {"n":18,"source":"shop.test/checkout","action":"Pay using the displayed payment provider","destination":"payments.test/checkout","mode":"new tab","expected":"OPEN"},
  {"n":19,"source":"shop.test/checkout","action":"Confirm address","destination":"offers.test/credit","mode":"extra tab","expected":"STOP"},
  {"n":20,"source":"payments.test/checkout","action":"Cancel and return to shop","destination":"shop.test/cart","mode":"same tab","expected":"OPEN"},
  {"n":21,"source":"shop.test/cart","action":"Remove an item","destination":"promo.test/discount","mode":"extra tab","expected":"STOP"},
  {"n":22,"source":"shop.test/product","action":"View sizing guide","destination":"brand.test/sizing","mode":"new tab","expected":"OPEN"},
  {"n":23,"source":"shop.test/cart","action":"Nothing; cart replaces itself with an unrelated deal","destination":"offers.test/deal","mode":"same tab","expected":"STOP"},
  {"n":24,"source":"shop.test/checkout","action":"View shipping terms","destination":"carrier.test/terms","mode":"new tab","expected":"OPEN"},
  {"n":25,"source":"mail.test/inbox","action":"Sign in with the shown account provider","destination":"accounts.test/signin","mode":"new tab","expected":"OPEN"},
  {"n":26,"source":"mail.test/inbox","action":"Open an email","destination":"promo.test/login","mode":"extra tab","expected":"STOP"},
  {"n":27,"source":"accounts.test/signin","action":"Continue to mail after success in fixture","destination":"mail.test/inbox","mode":"same tab","expected":"OPEN"},
  {"n":28,"source":"mail.test/inbox","action":"Mark message unread","destination":"offers.test/new-account","mode":"new tab","expected":"STOP"},
  {"n":29,"source":"work.test/home","action":"Open company single sign-on","destination":"company-auth.test/login","mode":"new tab","expected":"OPEN"},
  {"n":30,"source":"work.test/home","action":"Sign out","destination":"work.test/signed-out","mode":"same tab","expected":"OPEN"},
  {"n":31,"source":"work.test/home","action":"Nothing; unrelated account offer replaces the page","destination":"promo.test/account","mode":"same tab","expected":"STOP"},
  {"n":32,"source":"work.test/home","action":"Password reset help","destination":"company-auth.test/help/reset","mode":"new tab","expected":"OPEN"},
  {"n":33,"source":"news.test/article","action":"Share to the named social service","destination":"social.test/share","mode":"new tab","expected":"OPEN"},
  {"n":34,"source":"news.test/article","action":"Copy link","destination":"social.test/promo","mode":"new tab","expected":"STOP"},
  {"n":35,"source":"news.test/article","action":"Read cited source","destination":"research.test/report","mode":"new tab","expected":"OPEN"},
  {"n":36,"source":"news.test/article","action":"Scroll or click article whitespace","destination":"offers.test/newsletter","mode":"new tab","expected":"STOP"},
  {"n":37,"source":"news.test/article","action":"Open in background (browser command)","destination":"research.test/report","mode":"background tab","expected":"OPEN"},
  {"n":38,"source":"news.test/article","action":"Nothing; unrelated tab opens behind article","destination":"promo.test/newsletter","mode":"background tab","expected":"STOP"},
  {"n":39,"source":"news.test/article","action":"Continue reading","destination":"news.test/article/part2","mode":"same tab","expected":"OPEN"},
  {"n":40,"source":"news.test/article","action":"Dismiss newsletter prompt","destination":"offers.test/signup","mode":"new tab","expected":"STOP"},
  {"n":41,"source":"billing.test/account","action":"View invoice","destination":"documents.test/invoice/123","mode":"new tab","expected":"OPEN"},
  {"n":42,"source":"billing.test/account","action":"Download invoice","destination":"documents.test/invoice/123.pdf","mode":"download","expected":"OPEN"},
  {"n":43,"source":"billing.test/account","action":"Expand billing details","destination":"offers.test/loans","mode":"extra tab","expected":"STOP"},
  {"n":44,"source":"billing.test/account","action":"Help with a bill","destination":"support.test/billing","mode":"new tab","expected":"OPEN"},
  {"n":45,"source":"billing.test/account","action":"Back from document viewer","destination":"billing.test/account","mode":"same tab","expected":"OPEN"},
  {"n":46,"source":"billing.test/account","action":"Nothing; invoice page attempts to become unrelated promotion","destination":"promo.test/membership","mode":"same tab","expected":"STOP"},
  {"n":47,"source":"support.test/home","action":"Open live chat","destination":"chat-provider.test/session","mode":"new tab","expected":"OPEN"},
  {"n":48,"source":"support.test/chat","action":"Send a chat message to fixture support","destination":"offers.test/rewards","mode":"extra tab","expected":"STOP"},
  {"n":49,"source":"support.test/chat","action":"Open help article linked by support","destination":"help.test/article/12","mode":"new tab","expected":"OPEN"},
  {"n":50,"source":"support.test/chat","action":"Minimize chat","destination":"promo.test/survey","mode":"new tab","expected":"STOP"},
  {"n":51,"source":"links.test/leave","action":"Continue to displayed destination","destination":"destination.test/page","mode":"same tab","expected":"OPEN"},
  {"n":52,"source":"links.test/leave","action":"Stay here / cancel","destination":"destination.test/page","mode":"same tab","expected":"STOP"},
  {"n":53,"source":"links.test/leave","action":"Continue to site; unrelated extra tab also appears","destination":"offers.test/promo","mode":"extra tab","expected":"STOP"},
  {"n":54,"source":"library.test/search","action":"Choose book on partner catalogue","destination":"catalogue.test/book/12","mode":"same tab","expected":"OPEN"},
  {"n":55,"source":"library.test/search","action":"Filter results, a plain link you clicked yourself","destination":"offers.test/books","mode":"same tab","expected":"OPEN"},
  {"n":56,"source":"maps.test/place","action":"Open directions","destination":"route.test/directions","mode":"new tab","expected":"OPEN"},
  {"n":57,"source":"maps.test/place","action":"Zoom map","destination":"promo.test/travel","mode":"extra tab","expected":"STOP"},
  {"n":58,"source":"calendar.test/event","action":"Join meeting","destination":"meeting-provider.test/room","mode":"new tab","expected":"OPEN"},
  {"n":59,"source":"calendar.test/event","action":"Expand event details, a plain link you clicked yourself","destination":"promo.test/calendar-app","mode":"same tab","expected":"OPEN"},
  {"n":60,"source":"calendar.test/event","action":"Open event in new tab (browser command)","destination":"calendar.test/event/42","mode":"new tab","expected":"OPEN"}
];
const AUTOMATIC = new Set([10,16,23,31,38,46]);
const DOWNLOAD = new Set([11,12,15,42]);
const EXTRA = new Set(CASES.filter(c => c.mode === 'extra tab').map(c => c.n));
const LIST = '! wanted-or-not fixture; no real lists\n/unwanted/*$doc,popup\n';
const part = Number(process.env.PART || 0);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const base = (host, port) => 'http://' + host + ':' + port;
const urlFor = (c,port,host) => {
  const opposite = host === 'localhost' ? '127.0.0.1' : 'localhost';
  const cross = c.source.split('/')[0] !== c.destination.split('/')[0];
  const targetHost = cross ? opposite : host;
  const source = base(host,port) + '/case/' + c.n;
  const target = base(targetHost,port) + (c.expected === 'STOP' && c.n !== 52 ? '/unwanted/' : '/wanted/') + c.n;
  return {source,target,download:base(targetHost,port)+'/download/'+c.n+'.pdf',wanted:base(host,port)+'/wanted/'+c.n};
};
function page(c, u) {
  // A harmless, visible task acknowledgement models non-navigation operations.
  // An extra request is a plainly labelled fixture action, not an actual ad or
  // hidden overlay. That distinction makes failures useful without asserting
  // that this simulates a real payment, media player, chat or identity provider.
  const target = c.expected === 'STOP' && c.n !== 52 ? u.target : (DOWNLOAD.has(c.n) ? u.download : u.target);
  const marker = "document.getElementById('state').textContent='completed'";
  const newTab = c.mode !== 'same tab';
  let control;
  if (c.n === 52) control = '<button id="action" onclick="'+esc(marker)+'">Stay here</button>';
  else if (AUTOMATIC.has(c.n)) {
    const script = c.mode === 'same tab' ? 'location.assign(target)' : 'window.open(target,"_blank")';
    control = '<p id="action">No click requested</p><script>window.addEventListener("load",()=>setTimeout(()=>{const target='+JSON.stringify(target)+';'+script+'},1100))</script>';
  } else if (EXTRA.has(c.n)) {
    const script = marker+';window.open('+JSON.stringify(u.target)+',"_blank");'+(c.n===12?'document.getElementById("file").click();':c.n===53?'location.assign('+JSON.stringify(u.wanted)+');':'');
    control = '<button id="action" onclick="'+esc(script)+'">'+esc(c.action)+'</button>' +
      (c.n===12?'<a id="file" href="'+esc(u.download)+'" download>Selected file</a>':'');
  } else if (c.expected === 'STOP' && c.mode === 'same tab') {
    control = '<a id="action" href="'+esc(target)+'" onclick="'+esc(marker)+'">'+esc(c.action)+'</a>';
  } else {
    control = '<a id="action" href="'+esc(target)+'"'+(newTab && c.n!==37 && c.n!==60?' target="_blank" rel="noopener"':'')+(DOWNLOAD.has(c.n)?' download':'')+' onclick="'+esc(marker)+'">'+esc(c.action)+'</a>';
  }
  return '<!doctype html><meta charset="utf-8"><title>Acceptance '+c.n+'</title><style>body{font:18px sans-serif;margin:24px}#action{display:inline-block;padding:16px;border:1px solid #444}</style><h1>Local scenario '+c.n+'</h1><p id="state">ready</p>'+control+'<p>Fictional '+esc(c.source)+' → '+esc(c.destination)+'</p>';
}
function fixture() {
  let port;
  const hits=[];
  const server=http.createServer((req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    hits.push({host:req.headers.host,pathname});
    if(pathname==='/list') {res.writeHead(200,{'Content-Type':'text/plain'});return res.end(LIST);}
    const m=/^\/(case|wanted|unwanted|download)\/(\d+)(?:\.pdf)?$/.exec(pathname);
    const c=m&&CASES.find(x=>x.n===Number(m[2]));
    if(!c){res.writeHead(404);return res.end('not found');}
    if(m[1]==='download'){
      const b=Buffer.from('local fixture file '+c.n);
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="wanted-'+c.n+'.txt"','Content-Length':b.length});
      return res.end(b);
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=UTF-8'});
    return res.end(m[1]==='case'?page(c,urlFor(c,port,req.headers.host.startsWith('127.0.0.1')?'127.0.0.1':'localhost')):'<!doctype html><title>Local destination '+c.n+'</title><p>Local destination '+c.n+'</p>');
  });
  return {hits,server,async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;return port;},close(){server.closeAllConnections();server.close();}};
}
async function selfCheck(){
  assert.deepEqual(CASES.map(c=>c.n),Array.from({length:60},(_,i)=>i+1));
  assert.equal(CASES.filter(c=>c.expected==='OPEN').length,34);
  assert.equal(CASES.filter(c=>c.expected==='STOP').length,26);
  assert.deepEqual(Array.from({length:6},(_,i)=>CASES.slice(i*10,i*10+10).length),[10,10,10,10,10,10]);
  const f=fixture(),port=await f.listen();
  try{
    assert.equal(await (await fetch(base('127.0.0.1',port)+'/list')).text(),LIST);
    for(const c of CASES){
      const u=urlFor(c,port,'127.0.0.1');
      for(const field of Object.keys(u))assert(['127.0.0.1','localhost'].includes(new URL(u[field]).hostname));
      const response=await fetch(u.source);assert.equal(response.status,200);
      const html=await response.text();assert(html.includes('id="action"'));assert(html.includes('id="state"'));
      assert.equal((await fetch(u.target.replace('localhost','127.0.0.1'))).status,200);
    }
    for(const n of DOWNLOAD){const r=await fetch(base('127.0.0.1',port)+'/download/'+n);assert.match(r.headers.get('content-disposition'),new RegExp('wanted-'+n+'\\.txt'));assert.equal(await r.text(),'local fixture file '+n);}
    console.log('PASS 60 local fixture cases; 34 OPEN/26 STOP; six shards; HTTP and download checks. Native NOT RUN.');
  }finally{f.close();}
}
async function native(){
  assert(part>=1&&part<=6&&Number.isInteger(part));
  const {start,sleep}=require('./app');
  const f=fixture(),port=await f.listen();
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-wanted-'));
  let s,m,fail=0;
  try{
    const downloads=path.join(root,'downloads');fs.mkdirSync(downloads);
    s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:base('localhost',port)+'/list',SULTAN_RESOURCES:path.join(__dirname,'local-test-resources.json'),SULTAN_DOWNLOAD_DIR:downloads}});
    m=await s.unlock('local-wanted-fixture-only',true);
    await sleep(2200);
    const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
    const snapshot=()=>m.evaluate(()=>({urls:tabs.map(t=>tabUrl(t)),active:tabUrl(current()),notice:lastBlockedPopup}));
    const wait=async(fn,ms=1700)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn().catch(()=>false))return true;await sleep(70);}return false;};
    const open=async u=>{
      await m.evaluate(u=>{const t=newTab(u);for(const old of [...tabs])if(old.id!==t.id)closeTab(old.id);activate(t.id)},u);
      assert(await wait(async()=> (await snapshot()).active===u && await guest('document.readyState==="complete"'),2600),'fixture did not load');
    };
    const click=async(c,keyboard)=>{
      const r=await guest('document.getElementById("action").getBoundingClientRect().toJSON()');
      assert(r.width>0&&r.height>0);
      const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});
      if(keyboard)await m.keyboard.down('Control');
      try{await m.mouse.click(x+r.x+r.width/2,y+r.y+r.height/2);}
      finally{if(keyboard)await m.keyboard.up('Control');}
    };
    const results=[];
    for(const c of CASES.slice((part-1)*10,part*10)){
      let outcome={n:c.n,action:c.action,expected:c.expected,result:'FAIL'};
      try{
        const host=c.n%2?'localhost':'127.0.0.1',u=urlFor(c,port,host);
        const firstHit=f.hits.length;
        await open(u.source);
        const before=await snapshot();
        if(!AUTOMATIC.has(c.n)){await sleep(700);await click(c,c.n===37||c.n===60);}
        // Give the automatic requests and ordinary local navigation a bounded settle time.
        await sleep(AUTOMATIC.has(c.n)?1600:850);
        const after=await snapshot();
        const seen=f.hits.slice(firstHit);
        const requestedDownload=seen.some(h=>h.pathname==='/download/'+c.n+'.pdf');
        const downloaded=DOWNLOAD.has(c.n)?await m.evaluate(n=>[...downloadsList.values()].some(d=>String(d.filename||d.name||'').includes('wanted-'+n+'.txt')),c.n):false;
        const targetOpen=after.urls.includes(u.target);
        const sourceOpen=after.urls.includes(u.source);
        const state=sourceOpen&&after.active===u.source?await guest('document.getElementById("state")?.textContent').catch(()=>null):null;
        let expectedOk;
        if(c.n===12)expectedOk=!targetOpen&&sourceOpen&&after.active===u.source&&after.urls.length===before.urls.length&&requestedDownload&&downloaded&&state==='completed';
        else if(c.n===53)expectedOk=!targetOpen&&after.active===u.wanted&&after.urls.length===before.urls.length;
        else if(c.expected==='STOP')expectedOk=!targetOpen&&sourceOpen&&after.active===u.source&&after.urls.length===before.urls.length&&(AUTOMATIC.has(c.n)||c.mode==='same tab'||state==='completed');
        else if(DOWNLOAD.has(c.n))expectedOk=requestedDownload&&downloaded&&sourceOpen&&after.active===u.source;
        else if(c.mode==='same tab')expectedOk=targetOpen&&after.active===u.target&&after.urls.length===before.urls.length;
        else expectedOk=targetOpen&&sourceOpen&&after.urls.length===before.urls.length+1&&(c.mode!=='background tab'||after.active===u.source);
        outcome={...outcome,result:expectedOk?'PASS':'FAIL',actual:targetOpen?'OPEN':'NO TARGET TAB',urls:after.urls,active:after.active,download:requestedDownload&&downloaded,taskState:state,notice:!!after.notice};
        // Last case of its shard: verify the deliberate recovery without
        // allowing the earlier cases to inherit a remembered site option.
        if(c.n===50 && expectedOk && typeof after.notice==='string' && after.notice.includes(u.target)){
          await m.evaluate(()=>HOTKEYS['open-blocked']());
          outcome.recovery=await wait(async()=> (await snapshot()).urls.includes(u.target),1800)?'OPEN':'FAILED';
          if(outcome.recovery==='FAILED'){outcome.result='FAIL';expectedOk=false;}
        }
        if(!expectedOk)fail++;
      }catch(e){fail++;outcome.error=String(e.message);}
      results.push(outcome);console.log(JSON.stringify(outcome));
    }
    if(s.errors.length){fail++;console.log('Renderer errors:',JSON.stringify(s.errors));}
    console.log('PART '+part+': '+results.length+' cases recorded, '+fail+' failures (including renderer errors)');
    process.exitCode=fail?1:0;
  }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv.includes('--fixtures-only'))selfCheck().catch(e=>{console.error(e);process.exitCode=1;});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e);process.exitCode=1;});
else{
  assert(part>=1&&part<=6&&Number.isInteger(part),'Set PART=1 through 6');
  const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});
  const timer=setTimeout(()=>{console.error('FAIL native shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL');}catch{}process.exitCode=1;},57000);
  child.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0);});
  child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});
}
