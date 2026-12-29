const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const root = process.env.PALETTE_ROOT || path.join(__dirname, '..');
const source = fs.readFileSync(process.env.PALETTE_SOURCE || path.join(root, 'palette.js'), 'utf8').replace(/\r\n/g, '\n');
const read = name => fs.readFileSync(path.join(process.env.PALETTE_FIXTURE_ROOT || root, name), 'utf8').replace(/\r\n/g, '\n');
const declaration = (name, file) => read(file).match(new RegExp('const '+name+' = [\\s\\S]*?;(?=\\n)'))[0];
const menu = read('ui-menu.js').split('function menuEntries(collect) {')[1].split('\nfunction openGxMenu(')[0];
const today = new Date();
today.setHours(12, 0, 0, 0);
const yesterday = new Date(today);
yesterday.setDate(yesterday.getDate()-1);
const old = new Date(yesterday);
old.setDate(old.getDate()-2);
const history = Array.from({length: 19997}, (_, i) => ({ title: 'Archive article '+i, url: 'https://archive.example/item/'+i, at: +today-i*100 }));
history.push(
  {title:'Lemon recipe',url:'https://food.example/lemon',at:+yesterday},
  {title:'Lemon recipe today',url:'https://food.example/today',at:+today},
  {title:'Train timetable',url:'https://rail.example/route/berlin',at:+old});
const favorites = [{title:'Café notes',url:'https://notes.example/cafe'}, {title:'Unsafe fixture',url:'https://user:pass@hidden.example/'},{title:'File fixture',url:'file:///hidden'}];
const baseline = process.env.PALETTE_BASELINE === '1';
const german = JSON.parse(read('i18n/de.json'));
function fixture(mode='real', language='en', muted=false) {
  const T = value => language==='de' ? german[value] || value : value;
  const tabs = [{id:1,title:'Project Atlas',url:'https://atlas.example/board',tabMuted:muted},{id:2,title:'Weather forecast',url:'https://weather.example/today'}];
  let active=tabs[0], clicks=0;
  for (const tab of tabs) tab.tab={querySelector:s=>({click(){if(s==='.audio'){tab.tabMuted=!tab.tabMuted;clicks++;}},focus(){}})};
  const env = {
    mode,T,tabs,history,favorites,settings:{},limiterLast:{},toolbarEditor:{open(){}},
    el:()=>({addEventListener(){}}),pageToCopy:()=>true,prettyKey:k=>k,openTabSearch(){},openSavedTabs(){},pasteAndGo(){},showPageQR(){},manualLock(){},
    current:()=>active,knownTabUrl:t=>t.url,inWs:()=>true,activate(){},newTab(){},
  };
  const exposed = source.replace('return { open, close };', baseline
    ? 'return { commands, score, fold, recentRank };' : 'return { commands, rankEntries };');
  assert.notEqual(exposed,source,'test must expose actual implementation');
  const implementation = new Function(...Object.keys(env),[
    declaration('TOGGLES','ui-settings.js'),declaration('QUICK_SWITCHES','ui-look.js'),
    declaration('SETTINGS_PAGES','settings-layout.js'),declaration('SIDEBAR_ITEMS','ui-sidebar.js'),
    'function menuEntries(collect) {'+menu, exposed,'return commandPaletteImpl;'
  ].join('\n'))(...Object.values(env));
  const entries = implementation.commands();
  const rank = baseline ? query => {
    query=implementation.fold(query.trim()).replace(/^ctrl\s*\+\s*([1-9])$/,'ctrl+$1');
    return !query ? [...entries].sort((a,b)=>implementation.recentRank(a)-implementation.recentRank(b)) :
      entries.map(item=>{const label=implementation.score(item.label,query);return {item,rank:label<=2?label:Math.min(label,2+implementation.score(item.extra,query))}})
        .filter(m=>Number.isFinite(m.rank)).sort((a,b)=>a.rank-b.rank||implementation.recentRank(a.item)-implementation.recentRank(b.item)).map(m=>m.item);
  } : query=>implementation.rankEntries(entries,query,+today);
  return {entries,rank,tabs,get clicks(){return clicks},switchTab(){active=tabs[1]}};
}
const cases = [
 ['downloads','menu:Downloads'],['download','menu:Downloads'],['downlaods','menu:Downloads'],['Ctrl + J','menu:Downloads'],
 ['dark','toggle:darkSites'],['dark theme','settings-page:look'],['mute','mute-tab'],
 ['that recipe from yesterday','Lemon recipe'],['recipe today','Lemon recipe today'],['rail.example/route','Train timetable'],
 ['Project Atlas','Project Atlas'],['Weather','Weather forecast'],['atlas.example','Project Atlas'],['Ctrl+2','Weather forecast'],
 ['cafe','Café notes'],['notes.example/cafe','Café notes'],['archive.example/item/19996','Archive article 19996'],
 ['train timetable','Train timetable'],['new tab','menu:New tab'],['reopen closed tab','menu:Reopen closed tab'],
 ['search in tabs','menu:Search in tabs'],['saved tabs','menu:Saved tabs'],['paste and open','menu:Paste and open'],
 ['page snapshot','menu:Page snapshot'],['QR code','menu:QR code'],['copy title and URL','menu:Copy title and URL'],
 ['translate page','menu:Translate page'],['reader mode','menu:Reader mode'],['print','menu:Print…'],['theater','menu:Theater'],
 ['favorites','menu:Favorites'],['history','menu:History'],['private videos','menu:Private videos'],['saved logins','menu:Saved logins'],
 ['Sultan Control','menu:Sultan Control'],['settings','menu:Settings'],['welcome guide','menu:Welcome guide'],['lock Sultan','menu:Lock Sultan'],
 ['close Sultan','menu:Close Sultan'],['customise toolbar','toolbar'],['RAM limiter','limiter:ramLimitMB'],['CPU limiter','limiter:cpuLimit'],
 ['Network limiter','limiter:netLimit'],['bookmarks bar','toggle:bookmarksBar'],['block ads and trackers','toggle:adblock'],
 ['interface sounds','toggle:uiSounds'],['shortcuts','settings-page:shortcuts'],['einstellungen','menu:Settings','de'],
 ['lesezeichenleiste','toggle:bookmarksBar','de'],['dunkle seiten','toggle:darkSites','de'],
];
test('50 everyday queries use real palette ranking and actual command declarations',()=>{
  const models={en:fixture(),de:fixture('real','de')};
  let pass=0;
  for(const [query,expected,language='en'] of cases){
    const first=models[language].rank(query)[0];
    const actual=first?.id || first?.title || '(none)';
    console.log(JSON.stringify({query,actual,expected,language}));
    if (actual===expected) pass++;
    if (!baseline) assert.equal(actual,expected,query);
  }
  assert.equal(cases.length,50);
  console.log('MATCH',pass,'/ 50');
});
test('large history search stays bounded, no credential/file destinations, decoy ignores history and settings',()=>{
  if (baseline) return;
  const start=performance.now(), f=fixture(), indexed=performance.now()-start;
  assert.equal(f.entries.filter(e=>e.kind==='history').length,20000);
  assert(!f.entries.some(e=>e.title==='Unsafe fixture'||e.title==='File fixture'));
  const decoy=fixture('decoy');assert(!decoy.entries.some(e=>e.kind==='history'||e.kind==='favorite'||e.id?.startsWith('toggle:')));
  assert.equal(f.rank('archive').length,80);
  assert.equal(f.rank('').length,80);
  const timings=[];
  for(let i=0;i<5;i++) for(const [q] of cases)f.rank(q);
  for(let i=0;i<5;i++) for(const q of [...cases.map(c=>c[0]),'archive','a','']) {
    const t=performance.now(); f.rank(q);timings.push(performance.now()-t);
  }
  timings.sort((a,b)=>a-b);
  const p95=timings[Math.ceil(timings.length*.95)-1],max=timings.at(-1);
  console.log(JSON.stringify({indexMs:indexed,p95Ms:p95,maxMs:max,samples:timings.length}));
  assert(p95<20,'p95 of warmed rank calls must be <20 ms');
});
test('mute only acts on the still-current tab, and next open offers unmute',()=>{
  if (baseline) return;
  const f=fixture();f.rank('mute')[0].run();assert.equal(f.clicks,1);assert.equal(f.tabs[0].tabMuted,true);
  assert.equal(f.rank('mute')[0].run(),false); // state changed since the palette opened
  f.tabs[0].tabMuted=false;f.switchTab();assert.equal(f.rank('mute')[0].run(),false);assert.equal(f.clicks,1);
  const m=fixture('real','en',true);assert.equal(m.rank('unmute')[0].id,'mute-tab');m.rank('unmute')[0].run();assert.equal(m.tabs[0].tabMuted,false);
});
