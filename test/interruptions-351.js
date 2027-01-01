// Offline component model: executes the actual permission module and scoped renderer functions.
// Native NOT RUN. All URLs and credential values are invented.
'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path'), EventEmitter=require('node:events');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const range=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
let checks=0;
function ok(name,fn){fn();checks++;console.log('PASS '+name)}
async function main(){
 const handlers=new Map(), sent=[], callbacks=[], timers=new Map();let seq=0, saves=0;
 const ipcMain={on:(n,f)=>handlers.set(n,f),handle:(n,f)=>handlers.set(n,f)};
 const ctx={mode:'real',unlocked:Symbol(),videoPrefs:{},signInWins:new Set(),siteKey:x=>x,saveVault:()=>saves++,fromUI:()=>true,localAddress:()=>false,mainWin:{isDestroyed:()=>false,webContents:{send:(...a)=>sent.push(a)}}};
 const sandbox={module:{exports:{}},require:n=>n==='electron'?{BrowserWindow:{},ipcMain}:require(n.replace(/^\.\//,'../')),setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:n=>timers.delete(n),URL,Date};
 vm.runInNewContext(read('site-permissions.js'),sandbox);
 const p=sandbox.module.exports(ctx);
 const mk=(url='https://example.test/a')=>Object.assign(new EventEmitter(),{id:++seq,mainFrame:{url,origin:new URL(url).origin,get framesInSubtree(){return [this,...(this.kids||[])]}},getURL:()=>url,getType:()=> 'webview',isDestroyed:()=>false});
 const request=(w,tag,kind='geolocation',more={})=>p.permissionRequest(w,kind,y=>callbacks.push([tag,y]),{isMainFrame:true,requestingUrl:w.getURL(),...more});
 const asks=()=>sent.filter(x=>x[0]==='perm-ask').map(x=>x[1]);
 const answer=(q,yes=true,remember=false)=>handlers.get('perm:answer')({},q.id,yes,remember);
 let w=mk(); request(w,'a');request(w,'b');
 ok('two identical pending requests produce one question',()=>assert.equal(asks().length,1));
 answer(asks()[0]);answer(asks()[0]);
 ok('both callbacks settle exactly once',()=>assert.deepEqual(callbacks,[['a',true],['b',true]]));
 let prev=asks().length;request(w,'camera','media',{mediaTypes:['video']});request(w,'microphone','media',{mediaTypes:['audio']});
 ok('different permission kinds do not merge',()=>assert.equal(asks().length-prev,2));
 w.emit('did-start-navigation',{isMainFrame:true,isSameDocument:false});
 ok('navigation denies both questions',()=>assert.deepEqual(callbacks.slice(-2),[['camera',false],['microphone',false]]));
 prev=asks().length;const a=mk(),b=mk();request(a,'tab A');request(b,'tab B');
 ok('separate tabs are separate questions',()=>assert.equal(asks().length-prev,2));p.forgetAsks();
 prev=asks().length;w=mk();w.mainFrame.kids=[{url:w.getURL(),origin:w.mainFrame.origin}];request(w,'frame1','geolocation',{isMainFrame:false});request(w,'frame2','geolocation',{isMainFrame:false});
 ok('ambiguous/subframe requests do not merge',()=>assert.equal(asks().length-prev,2));p.forgetAsks();
 w=mk();request(w,'old');ctx.unlocked=null;answer(asks().at(-1),true,true);
 ok('lock invalidates answer and remember',()=>{assert.deepEqual(callbacks.at(-1),['old',false]);assert.equal(saves,0)});ctx.unlocked=Symbol();
 w=mk();for(let i=0;i<7;i++)request(w,'bounded'+i);answer(asks().at(-1),true,true);
 ok('callback bound and single remember write',()=>{assert(callbacks.some(x=>x[0]==='bounded6'&&!x[1]));assert.equal(callbacks.filter(x=>x[0].startsWith('bounded')&&x[1]).length,6);assert.equal(saves,1)});
 // Reset remembered setting and exercise timeout. A callback may throw without stranding siblings.
 ctx.videoPrefs={};w=mk();p.permissionRequest(w,'geolocation',()=>{throw Error('disposed')},{isMainFrame:true,requestingUrl:w.getURL()});request(w,'sibling');for(const f of [...timers.values()])f();
 ok('timeout fanout survives a throwing callback',()=>assert.deepEqual(callbacks.at(-1),['sibling',false]));
 // Execute notice logic in a renderer model, including real clock control.
 const shown=[],closed=[];let now=0;
 const n={URL,Date:{now:()=>now},notice:null,closeNotice:()=>{closed.push(n.notice.url);n.notice=null},sound:()=>{},stoppedNotice:(url)=>{shown.push(url);n.notice={url}}};
 vm.createContext(n);vm.runInContext(range(read('ui-menu.js'),"let lastBlockedPopup = '';","/* ---------- frozen pages"),n);
 const stop=(to,from,repeatable=true)=>n.showStoppedNotice(to,'Stopped ',from?{source:from,repeatable}:undefined);
 const x='https://target.test/x',y='https://target.test/y';
 stop(x,'https://source.test/a');stop(x,'https://source.test/b');
 ok('same source origin and exact target is silent within minute',()=>assert.equal(shown.length,1));
 stop(y,'https://source.test/a');stop(x,'https://source.test/a');
 ok('new target shows; repeated old target clears stale action and becomes latest',()=>{assert.equal(shown.length,2);assert.equal(closed.at(-1),y);assert.equal(vm.runInContext('lastBlockedPopup',n),x)});
 stop(x,'https://other.test');stop(x);stop(x,'https://source.test/a',false);
 ok('different source, missing metadata and nonrepeatable warning show',()=>assert.equal(shown.length,5));
 now=60000;stop(x,'https://source.test/a');ok('repeat after one minute shows again',()=>assert.equal(shown.length,6));
 // Actual login offer and dismissal renderer code, with fake elements and async lookup.
 const element=()=>({hidden:true,disabled:false,addEventListener(n,f){this[n]=f}}), els=Object.fromEntries(['savebar','savebar-text','savebar-save','savebar-no'].map(n=>[n,element()]));
 const active={};let get=async()=>[];
 const l={URL,document:{getElementById:n=>els[n]},window:{sultan:{loginsFor:(...a)=>get(...a)}},mode:'real',settings:{saveLogins:true},current:()=>({view:active}),setTimeout:()=>0,clearTimeout:()=>{}};
 vm.createContext(l);vm.runInContext(range(read('ui-logins.js'),'const savebar =','// "Add a site"'),l);
 const login=(u='user',o='https://example.test')=>({origin:o,username:u,password:'invented-password'});
 await l.offerSave(login(),active);assert.equal(els.savebar.hidden,false);els['savebar-no'].click();
 await l.offerSave(login(),active);ok('dismissed identity stays quiet',()=>assert.equal(els.savebar.hidden,true));
 await l.offerSave(login('another'),active);ok('another username remains eligible',()=>assert.equal(els.savebar.hidden,false));els['savebar-no'].click();
 await l.offerSave(login('user','https://example.test:8443'),active);ok('different origin remains eligible',()=>assert.equal(els.savebar.hidden,false));els['savebar-no'].click();
 let resolve;get=()=>new Promise(r=>resolve=r);const late=l.offerSave(login('late'),active);l.hideSavebar();resolve([]);await late;
 ok('late lookup cannot reopen dismissed bar',()=>assert.equal(els.savebar.hidden,true));
 ok('dismissed set contains only account identity',()=>{const keys=vm.runInContext('[...dismissedLogins]',l);assert.equal(keys.length,3);assert(!keys.some(k=>k.includes('invented-password')))});
 get=async()=>[];await l.offerSave(login('other-view'),{});ok('inactive view cannot present late offer',()=>assert.equal(els.savebar.hidden,true));
 console.log(checks+' component checks passed; native NOT RUN');
}
main().catch(e=>{console.error(e);process.exitCode=1});
