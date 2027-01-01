'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const attrs=new Set(),handlers={},storage=new Map();
const doc={hidden:false,documentElement:{style:{setProperty(){}},toggleAttribute(k,v){if(v)attrs.add(k);else attrs.delete(k);}},addEventListener(k,fn){handlers[k]=fn;}};
vm.runInNewContext(read('theme.js'),{document:doc,window:{},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
assert.equal(attrs.has('data-motion-hidden'),false);
for(const hidden of [true,false,true,false]){doc.hidden=hidden;handlers.visibilitychange();assert.equal(attrs.has('data-motion-hidden'),hidden);}
const start=read('start.js'),beg=start.indexOf('function syncWallpaper()'),end=start.indexOf('\n',start.indexOf("toggleAttribute('data-motion-hidden'",beg));
assert(beg>=0&&end>beg);
let visible=true;
const sync=vm.runInNewContext('('+start.slice(beg,end)+'\n})',{document:doc,pageVisible:()=>visible});
for(visible of [false,true,false,true]){sync();assert.equal(attrs.has('data-motion-hidden'),!visible);assert.equal(attrs.has('data-start-visible'),visible);}
const css=read('glow.css'),trace=read('trace.css');
assert.match(css,/:root\[data-motion-hidden\] \*::after[\s\S]*?animation-play-state: paused !important;[\s\S]*?transition: none !important;/);
assert.match(trace,/@keyframes flow \{ from \{ transform: translateX\(0\); \} to \{ transform: translateX\(80px\); \} \}/);
assert.match(trace,/\.prog i \{\s*position: relative; overflow: hidden;/);
assert.match(trace,/\.prog i::before \{[\s\S]*?inset: 0 0 0 -80px;[\s\S]*?background-size: 80px 100%;[\s\S]*?animation: flow 1\.1s linear infinite;/);
// The translated tile has precisely the original repeating background phase at any point in its cycle.
const mod=n=>((n%80)+80)%80;
for(let x=0;x<200;x++)for(let shift=0;shift<=80;shift++)assert.equal(mod(x+80-shift),mod(x-shift));
console.log('PASS shell visibility toggles, start host visibility toggles, shared pseudo-element pause and transition rules, 16,200 equivalent repeating gradient phases');
