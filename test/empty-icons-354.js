// Source/model test only; NOT RUN in the real Sultan app.
'use strict';
// Source colour model ONLY. Browser gamut mapping and computed CSS are tested
// separately by accent-matrix-349.js.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),theme=fs.readFileSync(path.join(root,'theme.js'),'utf8');
const vars={},store=new Map(),window={};vm.runInNewContext(theme,{window,document:{hidden:false,addEventListener(){},documentElement:{toggleAttribute(){},style:{setProperty:(k,v)=>vars[k]=v}}},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},matchMedia:()=>({matches:false})});
const names=window.SultanTheme.ACCENTS.map(a=>a.name);
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const lin=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const comp=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
const lum=rgb=>rgb.map(lin).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const mix=(a,b,t)=>a.map((x,i)=>x*t+b[i]*(1-t));
function clippedOklch(rgb,cap){
 const [r,g,b]=rgb.map(lin);
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 const L=Math.min(cap,.2104542553*l+.793617785*m-.0040720468*s),a=1.9779984951*l-2.428592205*m+.4505937099*s,z=.0259040371*l+.7827717662*m-.808675766*s;
 const ll=(L+.3963377774*a+.2158037573*z)**3,mm=(L-.1055613458*a-.0638541728*z)**3,ss=(L-.0894841775*a-1.291485548*z)**3;
 return [4.0767416621*ll-3.3077115913*mm+.2309699292*ss,-1.2684380046*ll+2.6097574011*mm-.3413193965*ss,-.0041960863*ll-.7034186147*mm+1.707614701*ss].map(x=>Math.max(0,Math.min(1,comp(x))));
}

const {test}=require('node:test');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
test('empty illustrations are CSS-only, bounded, and do not animate or decorate decoy',()=>{
 const css=read('styles-panels.css').split('/* Quiet empty collections')[1];
 assert(css);
 assert.match(css,/body:not\(\.plain\) :is\(\.panel-empty, \.quiet-empty:not\(\[hidden\]\)\)/);
 assert.match(css,/content: ""; display: block; flex: none/);
 for(const variant of ['search','saved','extensions']) assert(css.includes('.quiet-empty--'+variant));
 assert.equal((css.match(/data:image\/svg\+xml/g)||[]).length,3);
 assert(!/animation\s*:|transition\s*:|transform\s*:/.test(css));
 assert.match(css,/@media \(forced-colors: active\)/);
});
test('existing strings and status remain for owned lists',()=>{
 const b=read('bookmarks-ui.js'),h=read('history-ui.js'),d=read('downloads-ui.js');
 assert.match(b,/q \? 'empty quiet-empty quiet-empty--search' : 'empty', textContent: q \? T\('No matches\.'\)/);
 assert.match(h,/status.classList.toggle\('quiet-empty', mode === 'real' && history.length > 0 && !shown.length\)/);
 assert.match(h,/history.length \? T\('No matches\.'\) : T\('History'\)/);
 assert.match(d,/className: query \? 'empty quiet-empty quiet-empty--search' : 'empty', role: 'status', textContent: query \? T\('No matches\.'\)/);
});
test('icon refinements preserve existing motion and small hit-area geometry',()=>{
 const css=read('styles-pages.css').split('/* Icon family')[1];
 assert(css); assert(!/animation\s*:|transition\s*:|transform\s*:/.test(css));
 assert.match(css,/svg\[viewBox="0 0 24 24"\]/);
 assert.match(css,/stroke-width: 1.75/); assert.match(css,/width: 16px; height: 16px/);
 assert(!/button\s*\{/.test(css));
});
test('source contrast estimate across four looks and all current accents',()=>{
 let minText=Infinity,minIcon=Infinity;
 for (const look of ['trace','trace light','dark','light']) for (const name of names) {
   const a=window.SultanTheme.ACCENTS.find(a=>a.name===name);window.SultanTheme.apply(a);
   const full=rgb(a.color);
   const panel=rgb({'trace':'#080808','dark':'#1e1a26','light':'#f1f3f9','trace light':'#faf8ff'}[look]);
   const text=rgb({'trace':'#f5f5f5','dark':'#ece8f4','light':'#171b2a','trace light':'#17122a'}[look]);
   const icon=look==='trace light'?clippedOklch(full,.47):look==='light'?mix(full,rgb('#121322'),.3):rgb(vars['--accent-text']);
   for (const opacity of [0,.10]) {
     const bg=mix(full,panel,opacity),tc=ratio(text,bg),ic=ratio(icon,bg);
     minText=Math.min(minText,tc); minIcon=Math.min(minIcon,ic);
     assert(tc>=4.5,look+' '+name+' text '+tc);
     assert(ic>=3,look+' '+name+' icon '+ic);
   }
 }
 console.log(JSON.stringify({model:'RGB approximation, not browser; gradient endpoints',combinations:4*names.length,minText,minIcon}));
});
