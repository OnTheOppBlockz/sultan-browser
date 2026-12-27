'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.env.SMALL_FIX_SOURCE || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
// Actual Watch later rendering section, no external sites, no real user data.
const source = read('start.js');
const from = source.indexOf('/* ---------------- watch later ---------------- */');
const to = source.indexOf('/* ---------------- search engine ---------------- */',from);
assert(from>=0&&to>from);
const node = tag => ({tag,children:[],textContent:'',translate:true,append(...x){this.children.push(...x)},prepend(x){this.children.unshift(x)}});
const later = node('section');
const title = 'عنوان موقع Example — '.repeat(15);
const over = '長いタイトル'.repeat(100);
const bound = [];
vm.runInNewContext(source.slice(from,to),{URL,data:{l:[{url:'https://example.test/a',title},{url:'http://www.example.test/b',title:over},{url:'https://example.test/c'},{url:'javascript:alert(1)',title:'unsafe fixture'}]},document:{createElement:node,getElementById:()=>later},bindBackgroundLink:(a,u)=>bound.push([a,u])});
assert.equal(later.children.length,4);assert.equal(bound.length,3);assert.equal(later.children[0].textContent,'Watch later');
const links = later.children.slice(1);
assert(links.every(a=>a.translate===false));assert.equal(links[0].title,title);assert.equal(links[0].children[0].textContent,title);assert.equal(links[0].children[0].dir,'auto');assert.equal(links[0].children[1].dir,'ltr');
assert.equal(links[1].title.length,500);assert.equal(links[1].children[0].textContent,links[1].title);assert.equal(links[1].children[1].textContent,'example.test');assert.equal(links[2].title,'example.test');assert.equal(bound[0][1],'https://example.test/a');
assert(/#later a span\s*\{[^}]*text-overflow:\s*ellipsis/.test(read('start.html')),'visual ellipsis already available');
console.log('PASS Watch later: complete bounded title, website language, direction, fallback, existing ellipsis, URL guard');
// Test all 17×4 explicit token mappings independently on plain translated-label stand-ins.
// IDs/data-setting must actually exist in source; none of the labels contain the synonyms.
const settingsSource = read('settings-layout.js');
const ui = read('ui-settings.js');
const expectations = {
 'look-shellScale':['schrift größer','تكبير الخط','文字を大きく','suurempi teksti'],
 'look-shellTheme':['nachtmodus','الوضع الليلي','ダークモード','yötila'],
 'look-shellFont':['schriftart','نوع الخط','フォント変更','vaihda fontti'],
 'look-uiDensity':['abstand','تباعد','行間','riviväli'],
 'look-sidebarPosition':['seitenleiste rechts','الشريط الجانبي','サイドバー 右','sivupalkki oikealle'],
 'look-tabPosition':['vertikale tabs','علامات تبويب عمودية','縦型タブ','pystysuuntaiset välilehdet'],
 'ui-volume':['klickgeräusche leiser','خفض صوت النقر','クリック音','napsautusäänet'],
 'customise-toolbar':['werkzeugleiste anpassen','تخصيص شريط الأدوات','ツールバー カスタマイズ','muokkaa työkalurivi'],
 'search-engine':['standardsuche','محرك البحث الافتراضي','既定の検索','oletushakukone'],
 'site-search':['suchkürzel','اختصارات البحث','検索ショートカット','haun pikavalinnat'],
 'settings-new-password':['hauptpasswort ändern','كلمة المرور الرئيسية','マスターパスワード変更','vaihda pääsalasana'],
 adblock:['werbeblocker','مانع الإعلانات','広告ブロック','mainosesto'],
 wipeOnFailures:['falsche passwortversuche','كلمة المرور الخاطئة','パスワード失敗回数','väärät salasanayritykset'],
 saveLogins:['passwortmanager','مدير كلمات المرور','パスワード管理','salasananhallinta'],
 restoreTabs:['sitzung wiederherstellen','استعادة الجلسة','セッション復元','palauta istunto'],
 translateOffer:['webseite übersetzen','ترجمة الموقع','ウェブページ翻訳','käännä verkkosivu'],
 virusCheck:['virenscanner','فحص التنزيلات','ウイルススキャン','virustarkistus'],
};
function element(id='',setting=''){return {id,dataset:{setting},textContent:'Fixture label',value:'PRIVATE-DO-NOT-INDEX',getAttribute:()=>null,querySelectorAll:()=>[]}}
let passed=0;
const langs=['de-DE','ar','ja','fi-FI'];
for(const [key,words] of Object.entries(expectations)){
 const isSetting=!key.includes('-');
 if(isSetting)assert(ui.includes("['"+key+"',")&&ui.includes('box.dataset.setting = key'),key);
 else if(key.startsWith('look-'))assert(ui.includes("'"+key.slice(5)+"'")&&ui.includes("id: 'look-' + key"),key);
 else assert(ui.includes("id: '"+key+"'"),key);
 for(let i=0;i<langs.length;i++){
  const ctx=vm.createContext({SULTAN_LANG:langs[i],row:element(isSetting?'':key,isSetting?key:''),wrong:element('not-a-setting'),query:words[i]});
  vm.runInContext(settingsSource,ctx);
  assert(vm.runInContext('settingsMatches(settingsSearchText(row),settingsSearchWords(query))',ctx),`${key} ${langs[i]} ${words[i]}`);
  assert(!vm.runInContext('settingsMatches(settingsSearchText(wrong),settingsSearchWords(query))',ctx),`${key} leaked to unrelated control`);
  assert(!vm.runInContext("settingsSearchText(row).includes('PRIVATE-DO-NOT-INDEX')",ctx));
  passed++;
 }
}
assert.equal(passed,68);console.log('PASS 68/68 locale-specific stable-key target matches + 68 unrelated-control negatives + 68 private-value exclusions; source model only');
