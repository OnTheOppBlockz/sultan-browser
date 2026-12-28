'use strict';
// Native update-bar and About checks in an isolated synthetic profile.
// PART=1 upgrade+failed write+retry+reopen; PART=2 first install; PART=3 ready update precedence.
// Run at 3.3.0 with the bundled 3.3.0 notes; no network and no installation.
const {spawn,spawnSync}=require('node:child_process');
if(!process.argv.includes('--child')){
  const p=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
  const timer=setTimeout(()=>{console.error('57s installed-note deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(p.pid),'/T','/F']);else try{process.kill(-p.pid,'SIGKILL');}catch{}process.exitCode=1;},57000);
  p.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0);});p.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});return;
}
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {start,sleep}=require('./app');
const part=Number(process.env.PART||1);assert([1,2,3].includes(part));
const version=require('../package.json').version;
assert.equal(version,'3.3.0','run with the 3.3.0 version or extend the fixture for a new bundled note');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-whats-new-344-')),library=path.join(dir,'library.json'),pw='fixture-release-notes-344!';
fs.writeFileSync(library,JSON.stringify({scriptlets:[],redirects:[]}));
fs.writeFileSync(path.join(dir,'settings.json'),JSON.stringify({idleMinutes:0,language:'en-US',langV:1,seenVersion:part===2?'':'3.2.0',tourDone:part!==2,settingsCategory:'about',recoveryNagOff:true,autoUpdate:false}));
let app,m;
async function boot(first){app=await start(dir,{env:{SULTAN_SKIP_TOUR:'',SULTAN_RESOURCES:library,...(part===3?{SULTAN_FAKE_UPDATE:'3.3.1'}:{})}});await app.find('lock.html');await sleep(900);m=await app.unlock(pw,first);await sleep(900);}
const visible=()=>m.$eval('#updatebar',e=>!e.hidden);
(async()=>{
  try{
    await boot(true);
    if(part===1){
      assert(await visible());assert.equal(await m.$eval('#updatebar-text',e=>e.textContent),'Sultan 3.3.0 is installed.');
      assert(await m.$eval('#modal',e=>e.hidden),'must not open notes automatically');
      const obstruction=path.join(dir,'settings.json.tmp');fs.mkdirSync(obstruction);
      try{
        await m.click('#updatebar-later');await m.waitForFunction(()=>!document.getElementById('updatebar-later').disabled,{timeout:4000});
        assert(await visible(),'failed write leaves bar');assert.equal(await m.evaluate(()=>settings.seenVersion),'3.2.0');
      }finally{fs.rmdirSync(obstruction);}
      await m.click('#updatebar-go');await m.waitForSelector('#modal .whatsnew',{visible:true,timeout:4000});assert(/3\.3\.0/.test(await m.$eval('#modal-title',e=>e.textContent)));
      assert(!await visible());await m.keyboard.press('Escape');
      await m.click('#btn-settings');await m.waitForSelector('#settings-about',{visible:true,timeout:4000});await sleep(900);
      const note=await m.evaluate(()=>[...document.querySelectorAll('#settings-about button')].find(b=>b.textContent===T('What’s new'))?.textContent);
      assert(note);await m.evaluate(()=>[...document.querySelectorAll('#settings-about button')].find(b=>b.textContent===T('What’s new')).click());
      await m.waitForSelector('#modal .whatsnew',{visible:true,timeout:4000});
      await app.kill();app=null;await boot(false);assert(!await visible());assert.equal(await m.evaluate(()=>settings.seenVersion),'3.3.0');
    }else if(part===2){
      assert(!await visible(),'first install gets no installed update bar');
      assert(!await m.$('.whatsnew'),'first install gets welcome only');
    }else{
      assert(await visible());assert.equal(await m.$eval('#updatebar-go',e=>e.textContent),'Restart now');
      await m.click('#updatebar-later');assert(!await visible());assert.equal(await m.evaluate(()=>settings.seenVersion),'3.2.0');assert(!await m.$('.whatsnew'));
    }
    assert.equal(app.errors.length,0,app.errors.join('; '));console.log('PASS native release note part '+part);
  }finally{if(app)await app.kill().catch(()=>{});fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
