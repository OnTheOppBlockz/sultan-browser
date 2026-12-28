'use strict';
// Evaluate the actual injected page programs without Electron using minimal DOM/media doubles.
// Native fullscreen, cross-frame IPC, OS device changes and lock still need the native runner.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
let videos = [], selected;
const doc = {fullscreenElement:null,querySelectorAll:s=>s==='video'||s==='video, audio'?videos:[]};
const context = vm.createContext({setTimeout,document:doc,window:{},getComputedStyle:v=>({visibility:v.visibility||'visible'}),runInPage:s=>{selected=s;return vm.runInContext(s,context);}});
vm.runInContext(source('ui-video-tools.js').split('const videoPrefRuns')[0]+';this.shellRun=runInPage;runInPage=s=>eval(s);this.pick=FIND_VIDEO;this.rank=VIDEO_SCORE;this.skip=skip;this.playPause=playPause;',context);
const media = props => ({paused:true,ended:false,readyState:2,currentSrc:'local-a',currentTime:20,duration:Infinity,getRootNode:()=>doc,getBoundingClientRect:()=>({width:200,height:100}),contains:()=>false,pause(){this.paused=true;},play(){this.paused=false;return Promise.resolve();},...props});
(async()=>{
 const a=media({paused:false}), b=media({getBoundingClientRect:()=>({width:1,height:1})});
 videos=[a,b];doc.fullscreenElement=b;assert.equal(vm.runInContext(context.pick,context),b);
 const fullscreenScore=vm.runInContext(context.rank,context);doc.fullscreenElement=null;assert.equal(vm.runInContext(context.pick,context),a);assert(fullscreenScore>vm.runInContext(context.rank,context));
 a.visibility='hidden';assert.equal(vm.runInContext(context.pick,context),b);a.visibility='visible';
 videos=[b];b.seekable={length:1,start:()=>10,end:()=>25};b.currentTime=20;assert.equal(context.skip(-30),'Back 30 s  ·  0:10');assert.equal(b.currentTime,10);assert.equal(context.skip(-10),'Back 10 s  ·  0:10');assert.equal(context.skip(10),'Forward 10 s  ·  0:20');
 b.seekable={length:0};assert.equal(context.skip(10),'');
 b.play=()=>Promise.reject(Error('denied'));assert.equal(await context.playPause(),'');b.play=async()=>{};assert.equal(await context.playPause(),'');
 const notices=[];context.toast=x=>notices.push(x);context.current=()=>({view:{getWebContentsId:()=>1}});context.window.sultan={videoRun:async()=>({found:true,result:''})};
 await context.shellRun('');assert.deepEqual(notices,[]);context.window.sultan.videoRun=async()=>({found:false});await context.shellRun('');assert.deepEqual(notices,['No video found']);
 b.play=async()=>{b.paused=false;};assert.equal(await context.playPause(),'Playing');
 b.paused=true;b.play=()=>{b.paused=false;return new Promise(()=>{});};assert.equal(await context.playPause(),'Playing'); // still loading: the answer comes all the same
 const mini=source('ui-menu.js');vm.runInContext(mini.slice(mini.indexOf('const MINI_MEDIA'),mini.indexOf('function drawMini'))+';this.miniToggle=MEDIA_TOGGLE;this.miniScore=MEDIA_SCORE;',context);
 videos=[a,b];a.paused=false;b.paused=false;await vm.runInContext(context.miniToggle(false),context);assert(a.paused&&b.paused);
 b.currentSrc='local-b';assert.equal(await vm.runInContext(context.miniToggle(true),context),'playing');assert(!a.paused&&b.paused);
 a.paused=true;a.currentSrc='local-c';assert.equal(vm.runInContext(context.miniScore(true),context),-1);assert.equal(await vm.runInContext(context.miniToggle(true),context),'none');assert(a.paused&&b.paused);
 const manual=media({paused:true,currentSrc:'local-manual',currentTime:12});videos=[a,b,manual];assert.equal(vm.runInContext(context.miniScore(true),context),1);assert.equal(await vm.runInContext(context.miniToggle(true),context),'playing');assert(a.paused&&b.paused&&!manual.paused);
 console.log('PASS fullscreen/visibility ranking, seek boundaries, rejected play, silent rejected play, mini source replacement and manual resume');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
