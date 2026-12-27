'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const menu = fs.readFileSync(path.join(__dirname,'../ui-menu.js'),'utf8');
const palette = fs.readFileSync(path.join(__dirname,'../palette.js'),'utf8');
const menuCode = menu.slice(menu.indexOf('function menuEntries('),menu.indexOf('function openGxMenu('));
const paletteCode = palette.slice(0,palette.indexOf('  function open()')) + 'return {commands};})();';
function model(mode) {
  const calls = [];
  const context = vm.createContext({mode, URL, T:x=>x, el:()=>({addEventListener(){}}),
    settings:{panicKey:'CommandOrControl+Shift+X'}, prettyKey:x=>x,
    pageToCopy:()=>false, openTabSearch(){}, openSavedTabs(){}, pasteAndGo(){}, openTour(){},
    manualLock:()=>calls.push('lock'), newTab:()=>calls.push('new'),
    HOTKEYS:{}, commandPalette:{}, pageSnapshot:{}, toolbarEditor:{open(){}},
    SETTINGS_PAGES:{}, TOGGLES:[], QUICK_SWITCHES:[], SIDEBAR_ITEMS:[],
    favorites:[], history:[], tabs:[], document:{getElementById:()=>({click(){}})}, window:{sultan:{}}});
  vm.runInContext(menuCode+'\n'+paletteCode+'\nthis.entries=[];menuEntries((title,detail,run)=>entries.push({title,detail,run}));this.commands=commandPaletteImpl.commands();',context);
  return { entries:context.entries, commands:context.commands, calls };
}
test('ordinary lock has no misleading global accelerator in menu or palette',()=>{
  const {entries,commands,calls}=model('real');
  const menu=entries.find(x=>x.title==='Lock Sultan'), palette=commands.find(x=>x.title==='Lock Sultan');
  assert.equal(menu.detail,''); assert.equal(palette.detail,'');
  menu.run(); palette.run(); assert.deepEqual(calls,['lock','lock']);
});
test('menu-backed palette actions retain ordinary shortcut labels',()=>{
  const {entries,commands}=model('real');
  for(const entry of entries.filter(x=>x.title!=='Command palette')){
    assert.equal(commands.find(x=>x.title===entry.title)?.detail,entry.detail,entry.title);
  }
  assert.equal(commands.find(x=>x.title==='New tab').detail,'Ctrl+T');
  assert.equal(commands.find(x=>x.title==='Print…').detail,'Ctrl+P');
});
test('palette excludes already open palette and private commands in decoy',()=>{
  const {commands}=model('decoy');
  for(const title of ['Command palette','Saved tabs','Private videos','Saved logins','Sultan Control','Settings','Favorites','History'])
    assert.equal(commands.some(x=>x.title===title),false,title);
  assert.equal(commands.some(x=>x.title==='New tab'),true);
});
