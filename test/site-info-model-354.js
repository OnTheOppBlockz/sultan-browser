'use strict';
// Local UI model using ordinary synthetic URLs and mocked display data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../site-info.js'),'utf8');
function element(tag, props={}, ...children) {
 return {tag,style:{},dataset:{},children,hidden:false,disabled:false,textContent:'',...props,
 append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args},
 get lastElementChild(){return this.children.at(-1)},setAttribute(){},addEventListener(){},matches(){return false},hidePopover(){},focus(){},remove(){this.removed=true;},getBoundingClientRect(){return {bottom:25,left:10,right:25}}};
}
function fixture(url,{own=false,paused=false,adblock=true,workspace=false,certificateError=false}={}){
 const view={getWebContentsId:()=>1,reload(){this.reloaded=true;},url};
 const tab={view,ws:workspace?1:0};
 const panel=element('section'),button=element('button');
 const writes=[];
 const sultan={ownCertificate:async()=>{if(certificateError)throw Error('fixture');return own},adblockSiteGet:async()=>paused,adblockSite:async(host,value)=>{writes.push([host,value]);return value;},permList:async()=>[],permSet:async()=>true};
 const ctx=vm.createContext({document:{getElementById:id=>id==='site-info'?panel:button,documentElement:{},body:{},hasFocus:()=>false},
 window:{sultan,innerWidth:1000,innerHeight:800,addEventListener(){}},getComputedStyle:()=>({getPropertyValue:()=>1}),URL,
 current:()=>tab,safeUrl:v=>v.url,failedPage:u=>u.startsWith('file:///error.html'),hostOfTab:t=>new URL(t.view.url).hostname,
 blockedCounts:{1:12},workspaces:[{id:1,own:true}],settings:{adblock},mode:'real',PERM_NAMES:{camera:'Camera'},pageZoom:()=>null,el:element,T:s=>s,updateShield(){}});
 vm.runInContext(source+'\nrenderSiteInfo();',ctx);
 const flat=()=>{const out=[];const walk=e=>{out.push(e);for(const child of e.children)walk(child)};walk(panel);return out;};
 return {panel,view,tab,writes,sultan,ctx,flat,by:klass=>flat().find(e=>e.className===klass),text:()=>flat().map(e=>e.textContent).join(' | ')};
}
const settle=()=>new Promise(setImmediate);
(async()=>{
 let f=fixture('https://alpha.test:8443/path',{workspace:true});
 assert.equal(f.flat().find(e=>e.tag==='h3').textContent,'https://alpha.test:8443');
 assert.equal(f.by('site-state ').textContent,'Checking connection…');
 await settle();assert.ok(f.text().includes('HTTPS connection'));assert.ok(f.text().includes('Own sign-ins'));
 assert.ok(f.text().includes('No certificate exception reported'));
 assert.ok(f.text().includes('Ads and trackers blocked'));assert.ok(f.text().includes('12'));
 let pause=f.by('btn small ghost site-blocking');
 assert.equal(pause.textContent,'Try this site without blocking');
 await pause.onclick();assert.deepEqual(f.writes,[['alpha.test',true]]);assert.equal(f.view.reloaded,true);
 f=fixture('https://beta.test/',{paused:true,own:true});await settle();
 assert.ok(f.text().includes('Encrypted, but not verified'));assert.ok(f.text().includes('Certificate exception for this site'));
 assert.ok(f.text().includes('Shared sign-ins'));assert.ok(f.text().includes('paused on beta.test'));
 pause=f.by('btn small ghost site-blocking');assert.equal(pause.textContent,'Turn blocking back on here');
 await pause.onclick();assert.deepEqual(f.writes,[['beta.test',false]]);
 f=fixture('http://alpha.test/',{adblock:false});await settle();assert.ok(f.text().includes('HTTP — not encrypted'));assert.ok(f.text().includes('Ad & tracker blocker: off'));assert.equal(f.by('btn small ghost site-blocking'),undefined);
 f=fixture('https://alpha.test/',{certificateError:true});await settle();assert.ok(f.text().includes('Connection status unavailable'));
 f=fixture('file:///start.html');await settle();assert.ok(f.text().includes('Local page'));assert.equal(f.flat().some(e=>e.tag==='select'),false);
 f=fixture('file:///error.html');await settle();assert.ok(f.text().includes('Can’t reach this page'));
 console.log('PASS site info model: committed origin, connection status, workspace scope, counter, blocking state and controls, ordinary local/error pages');
})().catch(e=>{console.error(e);process.exitCode=1;});
