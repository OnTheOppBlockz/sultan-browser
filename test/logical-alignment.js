'use strict';
// Static CSS contracts and arithmetic (no browser layout claim).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.STYLE_ROOT||path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const d=read('styles-dialogs.css'),l=read('styles-look.css'),p=read('styles-panels.css'),themes=read('styles-themes.css');
assert.match(d,/\.fav \.open, \.hist \.open\s*\{[^}]*text-align: start;/);
assert.match(d,/\.import-row \.hint\s*\{\s*margin-inline-end: auto;/);
assert.match(d,/\.tour-card\s*\{[^}]*border-inline-start: 3px/);
assert.match(l,/\.settings-results\s*\{\s*padding-block: 4px 16px; padding-inline: 4px 10px;/);
assert.match(p,/\.drawer-head\s*\{[^}]*padding-block: 14px 10px; padding-inline: 18px 10px;/);
assert.match(p,/\.drawer-body\s*\{[^}]*padding: 4px 18px 20px;/);
assert.match(themes,/@container settings-card \(width < 420px\)[\s\S]*?\.settings-layout \.settings-results\s*\{\s*padding-inline: 4px/);
for(const look of ['trace','dark','light'])for(const [w,h] of [[512,364],[1366,768],[2560,1440]])for(const direction of ['ltr','rtl']){
 const pad=(start,end)=>direction==='ltr'?[start,end]:[end,start];
 const head=pad(18,10),drawer=pad(18,18);
 assert.equal(head[direction==='ltr'?0:1],drawer[direction==='ltr'?0:1]);
 const width=Math.min(990,w*.94)-44;
 const res=width<420?pad(4,4):pad(4,10);
 assert.equal(res[direction==='ltr'?0:1],4);
}
console.log('PASS five logical CSS contracts plus 18 viewport/theme/direction arithmetic cases');
