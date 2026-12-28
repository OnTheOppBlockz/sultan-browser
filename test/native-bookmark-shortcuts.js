// Run from the repository with native Electron dependencies installed.
// Uses an isolated temporary profile and synthetic bookmark records; no guest network navigation.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
async function native(){
 const {start,sleep}=require('./app');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-bookmark-shortcuts-'));
 let s;
 try{
  s=await start(path.join(root,'data'),{env:{SULTAN_RESOURCES:path.join(__dirname,'local-test-resources.json')}});
  const m=await s.unlock('local-bookmark-fixture-only',true);
  await m.evaluate(()=>saveSetting({bookmarksBar:false}));await sleep(400);
  const target='http://127.0.0.1:1/local-bookmark-fixture';
  const seeded=await m.evaluate(async url=>{
   favorites=await window.sultan.vaultAdd({url,title:'Local Fixture Favorite'});
   const made=await window.sultan.changeBookmark({op:'folder',title:'Local Fixture Folder'});
   if(!made.ok)throw Error('fixture folder could not be saved');
   favorites=made.favorites;refreshStartPage();
   return {id:favorites.find(x=>x.type==='folder'&&x.title==='Local Fixture Folder').id,bookmark:favorites.find(x=>x.url===url)};
  },target);
  await m.evaluate(()=>HOTKEYS['palette']());await m.waitForSelector('.palette input',{timeout:3500});await sleep(400);
  const search=async text=>{
   await m.evaluate(text=>{const box=document.querySelector('.palette input');box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));},text);
   assert.equal(await m.evaluate(()=>{const box=document.querySelector('.palette input');return document.getElementById(box.getAttribute('aria-activedescendant'))?.firstElementChild.textContent}),await m.evaluate(()=>T('Bookmarks bar')),text);
  };
  await search('show bookmarks bar');await m.keyboard.press('Enter');
  await m.waitForFunction(()=>settings.bookmarksBar&&!document.getElementById('bookmark-bar').hidden,{timeout:3500});
  await search('hide bookmarks bar');await m.keyboard.press('Enter');
  await m.waitForFunction(()=>!settings.bookmarksBar&&document.getElementById('bookmark-bar').hidden,{timeout:3500});
  await m.keyboard.press('Escape');
  await m.evaluate(()=>document.getElementById('btn-favs').click());await m.waitForSelector('.bm-manager .fav',{timeout:3500});await sleep(400);
  const selector='.bm-manager .fav[data-url="'+target+'"] .open',menu='.bm-manager [role=menuitem]';
  const editor='.bm-manager .bm-editor:not([popover])';
  await m.click(selector,{button:'right'});await m.waitForSelector(menu,{visible:true,timeout:3500});await sleep(400);
  await m.click(menu);await m.waitForSelector(editor+' select',{visible:true,timeout:3500});await sleep(400);
  await m.select(editor+' select',seeded.id);
  const clickEditor=label=>m.evaluate(({editor,label})=>[...document.querySelectorAll(editor+' button')].find(b=>b.textContent===T(label)).click(),{editor,label});
  await clickEditor('Cancel');
  assert.equal(await m.evaluate(url=>favorites.find(f=>f.url===url).folderId||'',target),'');
  assert.equal(await m.evaluate(()=>document.activeElement?.classList.contains('open')),true);
  await m.click(selector,{button:'right'});await m.waitForSelector(menu,{visible:true,timeout:3500});await sleep(400);
  await m.click(menu);await m.waitForSelector(editor+' select',{visible:true,timeout:3500});await sleep(400);
  await m.select(editor+' select',seeded.id);await clickEditor('Save');
  await m.waitForFunction((url,id)=>favorites.find(f=>f.url===url)?.folderId===id,{timeout:3500},target,seeded.id);
  await m.waitForSelector(selector,{visible:true,timeout:3500});await sleep(400);
  const inFolder=await m.evaluate(url=>favorites.find(f=>f.url===url),target);
  assert.deepEqual(inFolder,{...seeded.bookmark,folderId:seeded.id});
  // A keyboard context menu gives access to the same folder picker.
  await m.focus(selector);await m.keyboard.down('Shift');await m.keyboard.press('F10');await m.keyboard.up('Shift');
  await m.waitForSelector(menu,{visible:true,timeout:3500});await sleep(400);
  await m.keyboard.press('Enter');await m.waitForSelector(editor+' select',{visible:true,timeout:3500});
  await m.select(editor+' select','');await clickEditor('Save');
  await m.waitForFunction(url=>favorites.some(f=>f.url===url&&!f.folderId),{timeout:3500},target);
  assert.deepEqual(await m.evaluate(url=>favorites.find(f=>f.url===url),target),{...seeded.bookmark,folderId:''});
  assert.deepEqual(s.errors,[]);
  console.log('PASS native bookmark bar on/off, right-click move, cancel, keyboard context and move to root.');
 }finally{if(s)await s.kill();fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv.includes('--child'))native().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
else{
 const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
 const timer=setTimeout(()=>{console.error('FAIL bookmark shortcut test exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL');}catch{}process.exitCode=1;},57000);
 child.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0);});child.on('error',error=>{clearTimeout(timer);console.error(error.stack||error);process.exitCode=1;});
}
