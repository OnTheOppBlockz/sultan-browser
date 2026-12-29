// Source-model only; actual image decode, font fallback and GPU rendering require Chromium.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(process.env.START_SOURCE||path.join(root,'start.js'),'utf8');
const css=fs.readFileSync(process.env.START_HTML||path.join(root,'start.html'),'utf8');
const fn=src.slice(src.indexOf('function syncWallpaper()'),src.indexOf("window.addEventListener('sultan-appearance'"));
const ctx=vm.createContext({document:{documentElement:{toggleAttribute(){},dataset:{pattern:''}}},canvas:{width:300,height:150},cache:null,w:0,h:0,state:{},lastWallpaper:'mine',wallpaper:'none',dirty:true,needsResize:true,firstPaint:true,still:false,elapsed:0,displayed:true,resizes:0,paints:0,releases:0,kicks:0});
vm.runInContext(`function syncClock(){};function canAnimate(){return wallpaper!=='none'};function stopWallpaper(){};function pageDisplayed(){return displayed};function pageVisible(){return displayed};function clearStartPointer(){};function releaseWallpaper(){canvas.width=canvas.height=w=h=0;cache=null;dirty=needsResize=true;releases++}function resize(){resizes++;canvas.width=w=3840;canvas.height=h=2160}function paintWallpaper(){paints++;return true}function kick(){kicks++};`+fn,ctx);
function check(code){return vm.runInContext(code,ctx)}
check('syncWallpaper()');assert.equal(ctx.canvas.width,0);assert.equal(ctx.canvas.height,0);assert.equal(ctx.resizes,0);assert.equal(ctx.paints,0);
check('dirty=needsResize=true;syncWallpaper()');assert.equal(ctx.resizes,0);assert.equal(ctx.paints,0);
check("lastWallpaper='grid';wallpaper='grid';dirty=needsResize=true;syncWallpaper()");assert.equal(ctx.resizes,1);assert.equal(ctx.paints,1);
check("lastWallpaper='mine';wallpaper='none';dirty=needsResize=true;syncWallpaper()");assert.equal(ctx.canvas.width,0);assert.equal(ctx.resizes,1);
check('displayed=false;syncWallpaper();displayed=true;syncWallpaper()');assert.equal(ctx.canvas.width,0);assert.equal(ctx.paints,1);
for(const line of ['body.my-wallpaper { background-color: #0b0a0f; }','body.my-wallpaper #bg { display: none; }',':root[data-look~=trace] body.my-wallpaper { background-color: #000; }',':root[data-look~=light] body.my-wallpaper { background-color: #edf1f8; }'])assert(css.includes(line));
console.log('PASS personal still-picture canvas lifecycle: initial, resize, switching both ways, visibility, 4 fallback CSS rules');
