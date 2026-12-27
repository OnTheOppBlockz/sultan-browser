const assert = require('node:assert/strict');
const fs = require('node:fs'), path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.SETTINGS_SOURCE || path.join(__dirname,'../settings-layout.js'),'utf8');
const ui=fs.readFileSync(process.env.SETTINGS_UI || path.join(__dirname,'../ui-settings.js'),'utf8');
const ctx=vm.createContext({SULTAN_LANG:'en-US',T:s=>s});
vm.runInContext(source,ctx);
const raw=ui.slice(ui.indexOf('const TOGGLES ='),ui.indexOf('\nasync function saveSetting'));
vm.runInContext(raw,ctx);
const toggles=new Map(vm.runInContext('TOGGLES.filter(Array.isArray)',ctx).map(([key,l,h])=>[l,{key,text:l+' '+h}]));
// Non-toggle labels copied from current ui-settings.js, source checked below; download group
// is rendered by downloadLocationControls in download-folder-ui.js. DOM/section composition is modeled.
const data=[
 ['dark','Colours','look-shellTheme'],['font bigger','Size of buttons and menus','look-shellScale'],
 ['make text bigger','Size of buttons and menus','look-shellScale'],['change font','Font','look-shellFont'],
 ['round corners','Corner shape','look-cornerStyle'],['smaller rows','Spacing between controls','look-uiDensity'],
 ['move sidebar right','Sidebar position','look-sidebarPosition'],['show time','Clock on the Sultan page','look-clockLayout'],
 ['bigger tiles','Size of site shortcuts on the start page','look-tileSize'],
 ['mute clicks','Interface sounds'],['quieter clicks','Sound volume','ui-volume'],
 ['stop startup swords','Startup animation'],['wrong password attempts','Erase everything after 5 wrong passwords'],
 ['lock laptop lid','Lock when the PC sleeps or Windows locks'],['lock when minimized','Lock when minimised'],
 ['delete copied text','Clear the clipboard when locking'],['hide when switching apps','Blur when Sultan loses focus'],
 ['prevent screen recording','Block screenshots and screen sharing'],['change taskbar icon','Show as “Documents” in the taskbar'],
 ['https only','Always use secure connections'],['device tracking','Block fingerprinting'],
 ['too many ads','Block ads and trackers'],['phishing protection','Block scam sites and adult ads'],
 ['cname tracker protection','Unmask disguised trackers'],['drm protected video','Netflix, Disney+ and other protected streaming'],
 ['stop popups','Stop redirects to other sites'],['ask before downloading programs','Ask before risky downloads'],
 ['scan downloads','Check downloads for viruses'],['third party cookies','Block third-party cookies'],
 ['spell checker','Check spelling while I type'],['translate website','Offer to translate pages'],
 ['fill forms','Fill in addresses and cards'],['smaller tabs','Compact tabs'],['restore session','Reopen my tabs after unlocking'],
 ['stay logged in','Stay signed in to sites'],['forget browsing history','Keep history'],['password manager','Offer to save and fill logins'],
 ['automatic updates','Update Sultan automatically'],['stop videos when unplugged','Pause when headphones disconnect'],
 ['remember playback speed','Remember video, zoom and reader settings per site'],
 ['maximum volume','Volume limit'],['reset per site settings','Saved site settings'],['lock timeout','Auto-lock after'],
 ['change homepage','Start page'],['change default search provider','Search engine'],['site search keyword','My search shortcuts'],
 ['google sign in browser identity','Google sign-in shows Sultan as'],['change dns','Address lookups (DNS)'],
 ['make default browser','Default browser'],['change password','Change password'],['change master password','Change password'],
 ['forgot password','Recovery key'],['recovery code','Recovery key'],['sync between computers','Sync between your PCs'],
 ['export encrypted backup','Backup'],['factory reset','Erase Sultan'],['first time help','Welcome guide'],
 ['where are my downloads','Folder'],['download folder','Folder'],['scan downloads virus protection','Check downloads for viruses'],
];
assert.equal(data.length,60);
const node=(text,attrs={},children=[])=>({textContent:text,id:attrs.id||'',dataset:{setting:attrs.setting},getAttribute:n=>attrs[n]||null,querySelectorAll:()=>children});
const units=new Map();
for(const [,label,id] of data) {
 if(units.has(label))continue;
 const t=toggles.get(label);
 assert(t || label==='Folder' || ui.includes(label), 'actual label '+label);
 const text=label==='Folder'?'Folder… Reset to default Ask each time':t?.text||label;
 units.set(label,node(text,{},[node('',{id,setting:t?.key,'aria-label':label})]));
}
let passed=0;
for(const [query,label] of data) {
 ctx.query=query; ctx.rows=[...units];
 const hits=vm.runInContext(`
   (() => {
     const phrase=normalizeSettingsSearch(query).replace(/\\s+/g,' ');
     const exact=rows.some(([,row])=>normalizeSettingsSearch(settingsSearchText(row)).replace(/\\s+/g,' ').includes(phrase));
     const words=exact?[phrase]:settingsSearchWords(query);
     return rows.filter(([,row]) => settingsMatches(settingsSearchText(row),words)).map(([label])=>label);
   })()`,ctx);
 if(hits.includes(label))passed++;
 console.log(JSON.stringify({query,expected:label,observed:hits,pass:hits.includes(label)}));
}
console.log(passed+'/60 target rows present');
assert.equal(passed,60);
