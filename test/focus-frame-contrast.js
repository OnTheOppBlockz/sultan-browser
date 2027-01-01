'use strict';
// Static contrast for source-defined solid surfaces, not a screenshot/cascade test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FOCUS_ROOT||path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function rule(css,name){const m=css.match(new RegExp(esc(name)+'\\s*\\{([^}]*)\\}'));assert.ok(m,name);return m[1];}
function val(block,k){const m=block.match(new RegExp('(?:^|[;\\s])'+esc(k)+'\\s*:\\s*([^;]+)'));assert.ok(m,k);return m[1].trim();}
function rgb(v){if(v==='white')v='#fff';if(v==='black')v='#000';if(v.length===4)v='#'+[...v.slice(1)].map(c=>c+c).join('');assert.match(v,/^#[0-9a-f]{6}$/i);return [1,3,5].map(i=>parseInt(v.slice(i,i+2),16));}
function mix(a,b,p){return '#'+rgb(a).map((n,i)=>Math.round(n*p+rgb(b)[i]*(1-p)).toString(16).padStart(2,'0')).join('');}
function accentMix(spec,accent){const m=spec.match(/color-mix\(in srgb, var\(--accent\) (\d+)%, (#[0-9a-f]+|white)\)/i);assert.ok(m,spec);return mix(accent,m[2],Number(m[1])/100);}
function lum(s){return rgb(s).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);}
function ratio(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const shell=read('styles.css'),themes=read('styles-themes.css'),trace=read('trace.css'),look=read('styles-look.css'),lock=read('lock.html'),start=read('start.html'),error=read('error.html');
const dark=rule(shell,':root'),light=rule(themes,'html[data-shell-theme~=light]'),tr=rule(trace,'html[data-shell-theme~=trace]');
const props=new Map(),storage=new Map(),ctx={window:{},document:{hidden:false,addEventListener(){},documentElement:{toggleAttribute(){},style:{setProperty:(k,v)=>props.set(k,v)}}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
vm.runInNewContext(read('theme.js'),ctx);const theme=ctx.window.SultanTheme;
assert.equal(theme.ACCENTS.length,14);let failures=[],checks=0,worst=Infinity;
function check(name,fg,bg){let r=ratio(fg,bg);checks++;worst=Math.min(worst,r);if(r<3)failures.push(name+' '+fg+' against '+bg+': '+r.toFixed(2));}
const surfaceKeys=['--ink','--chrome','--panel','--panel-2','--panel-3'];
const lockLight=rule(lock,':root[data-look~=light]');
const startDark=rule(start,':root[data-look=dark]'),startLight=rule(start,':root[data-look~=light]');
const startRoot=rule(start,':root'),errLight=rule(error,':root[data-look~=light]');
const errFocus=rule(error,':root button:focus-visible');
const startSpec=val(startRoot,'--control-accent');
const errSpec=val(errFocus,'outline').slice('2px solid '.length);
const lockDark=rule(lock,':root'),lockTr=rule(lock,':root[data-look~=trace]');
for(const a of theme.ACCENTS){
 theme.apply(a);const color=a.color,accentText=props.get('--accent-text');
 for(const [name,b,fg] of [['Dark',dark,accentText],['Trace',tr,accentText],['Light',light,accentMix(val(light,'--accent-text'),color)]])for(const k of surfaceKeys)check(a.name+' Shell '+name+' '+k,fg,val(b,k));
 for(const [name,b,fg] of [['Dark',lockDark,accentText],['Trace',lockTr,accentText],['Light',lockLight,accentMix(val(lockLight,'--accent-text'),color)]])for(const k of ['--ink','--panel'])check(a.name+' Lock '+name+' '+k,fg,val(b,k));
 for(const [name,fg,bg] of [['Dark',accentMix(startSpec,color),val(startDark,'--dark-surface')],['Trace',accentMix(startSpec,color),'#000'],['Light',accentMix(val(startLight,'--light-accent'),color),val(startLight,'--paper')],['Light control',accentMix(val(startLight,'--light-accent'),color),val(startLight,'--surface')]])check(a.name+' Start '+name,fg,bg);
 for(const [name,fg,bg] of [['Dark',accentMix(errSpec,color),'#0d0a14'],['Trace',accentMix(errSpec,color),'#000'],['Light',accentMix(val(errLight,'--light-accent'),color),'#edf1f8']])check(a.name+' Error '+name,fg,bg);
}
assert.equal(failures.length,0,failures.join('\n'));
// Source guards: the central rule wins; no theme-specific important override
// of Highlight. Lock auto-light must use the same accessible mixing policy.
assert.match(look,/outline:\s*2px solid var\(--accent-text\) !important/);
assert.match(look,/outline-color:\s*Highlight !important/);
assert.doesNotMatch(trace,/[^{}]*:focus-visible[^{}]*\{[^{}]*outline-color:\s*var\(--accent-text\) !important/);
assert.match(lock,/:root\[data-look=""\]\s*\{\s*--accent-text:\s*color-mix\(in srgb, var\(--accent\) 30%, #121322\)/);
assert.match(lock,/\.field:focus-within:has\(:focus-visible\)\s*\{\s*background:\s*var\(--edge\); box-shadow:\s*none/);
assert.match(start,/:root\[data-look~=trace\] form:focus-within\s*\{\s*outline:\s*2px solid var\(--control-accent\)/);
console.log('PASS '+checks+' static focus contrast pairs across 14 accent entries, lowest '+worst.toFixed(2)+':1; source focus guards. Wallpaper/gradient, rendered cascade, clipping and OS forced colors require native verification.');
