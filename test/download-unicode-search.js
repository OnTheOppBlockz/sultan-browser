// Node-only model executing the actual download filter from drawDownloads.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../downloads-ui.js'),'utf8');
const at=src.indexOf('function downloadSearchText');
const helper=at<0?'':src.slice(at,src.indexOf('function drawDownloads',at));
const code=src.slice(src.indexOf('  const query = container.querySelector')<0?src.indexOf('  const query = downloadSearchText'):src.indexOf('  const query = container.querySelector'),src.indexOf('  const rows =',src.indexOf('function drawDownloads')));
const rows=[
 {id:1,name:'Cafe\u0301.pdf',started:1},
 {id:2,name:'Résumé.pdf',started:2},
 {id:3,name:'C:/downloads/Renamed.bin',filename:'A\u030Angstro\u0308m.txt',started:3},
 {id:4,name:'other.bin',pageTitle:'Crème brûlée',started:4},
 {id:5,name:'last.bin',title:'Cafe\u0301 Notes',started:5},
 {id:6,name:'İSTANBUL.txt',started:6},
 {id:7,name:'Istanbul.txt',started:7},
 {id:8,name:'ＡＢＣ.txt',started:8},
 {id:9,name:'notes',pageTitle:null,title:3,started:9}
];
const cases=[
 ['en-US','café',[5,1]],['en-US','CAFE\u0301',[5,1]],
 ['en-US','Re\u0301sume\u0301',[2]],['en-US','résumé',[2]],['en-US','resume',[]],
 ['en-US','ÅNGSTRÖM',[3]],['en-US','RENAMED',[3]],['en-US','cre\u0300me bru\u0302le\u0301e',[4]],
 ['tr','I\u0307STANBUL',[6]],['tr','istanbul',[6]],['tr','ıstanbul',[7]],
 ['en-US','abc',[]],['en-US','ＡＢＣ',[8]],['en-US','  ',[9,8,7,6,5,4,3,2,1]]
];
for(const [lang,query,expected] of cases){
 const cx=vm.createContext({SULTAN_LANG:lang,container:{querySelector:()=>({value:query})},downloadsList:new Map(rows.map(d=>[d.id,d]))});
 const actual=vm.runInContext(helper+code+'\nJSON.stringify(items.map(d=>d.id))',cx);
 assert.deepEqual(JSON.parse(actual),expected,lang+' '+query);
}
assert.equal(rows[0].name,'Cafe\u0301.pdf');
console.log('PASS '+cases.length+'/14 canonical Unicode download search cases');
