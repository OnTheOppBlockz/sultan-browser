'use strict';
// Deterministic model of startup marker and settings projection, not a native launch.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const marker=range('const START_NOTE =','function readyStartup')+range('function readyStartup','\n}',)+ '\n}';
const projection=range('const shownSettings =','ipcMain.handle(\'init\'');
function fixture(previous,args=[]){
 const files=new Map(previous?[['startup-pending','pending\n']]:[]), timers=new Map();let seq=0;
 const win={isDestroyed:()=>false};
 const ctx=vm.createContext({fs:{existsSync:f=>files.has(f),writeFileSync:(f,v)=>files.set(f,v),unlinkSync:f=>files.delete(f)},userFile:n=>n,process:{argv:['sultan',...args]},setTimeout:(fn,delay)=>{assert.equal(delay,20000);timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id),mainWin:win,win,windowReady:true,mode:'real',settings:{wallpaper:'grid',startPage:'google',restoreTabs:true,extensions:true},DEFAULT_SETTINGS:{wallpaper:'grid',startPage:'google'},DECOY_KEEPS:[]});
 vm.runInContext(marker+'\n'+projection,ctx);
 const run=code=>vm.runInContext(code,ctx);
 run('beginStartup()');
 return {files,timers,run,ctx};
}
let f=fixture(false);
assert.equal(f.run('startOffer'),false);
assert.equal(f.files.get('startup-pending'),'pending\n');
f.run('readyStartup(win)');assert.equal(f.timers.size,1);
f.run('readyStartup(win)');assert.equal(f.timers.size,1);
for(const fn of f.timers.values())fn();
assert.equal(f.files.has('startup-pending'),false);
f=fixture(true);assert.equal(f.run('startOffer'),true);assert.equal(f.run('reducedStart'),false);
f=fixture(true,['--sultan-start-with-less']);
assert.equal(f.run('reducedStart'),true);assert.equal(f.run('startOffer'),false);
assert.equal(f.ctx.process.argv.includes('--sultan-start-with-less'),false);
assert.equal(f.run('shownSettings().wallpaper'),'none');assert.equal(f.run('shownSettings().startPage'),'sultan');
assert.equal(f.run('settings.wallpaper'),'grid');assert.equal(f.run('settings.startPage'),'google');assert.equal(f.run('settings.restoreTabs'),true);assert.equal(f.run('settings.extensions'),true);
f.run('readyStartup(win);stopStartupTimer();startupFailed=true');assert.equal(f.timers.size,0);assert.equal(f.files.has('startup-pending'),true);
f=fixture(false,['--sultan-start-with-less']);assert.equal(f.run('reducedStart'),false);
console.log('PASS startup marker lifecycle, one-process recovery and non-durable projection (model)');
