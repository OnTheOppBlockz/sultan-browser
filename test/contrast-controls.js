'use strict';
// Static WCAG contrast regression. Reads actual CSS/HTML declarations and the
// production theme implementation. Does not replace visual/cascade testing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.env.CONTRAST_ROOT || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = file => read(file).replace(/\/\*[\s\S]*?\*\//g, '');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rule(source, selector) {
  const match = source.match(new RegExp(escape(selector) + '\\s*\\{([^}]*)\\}'));
  assert.ok(match, 'Missing selector: ' + selector);
  return match[1];
}
function value(block, token) {
  const match = block.match(new RegExp('(?:^|[;\\s])' + escape(token) + '\\s*:\\s*([^;]+)'));
  assert.ok(match, 'Missing property: ' + token);
  return match[1].trim();
}
function rgb(s) {
  if (s === 'white') s = '#fff';
  if (s === 'black') s = '#000';
  assert.match(s, /^#(?:[\da-f]{3}|[\da-f]{6})$/i);
  if (s.length === 4) s = '#' + [...s.slice(1)].map(c => c+c).join('');
  return [1,3,5].map(i => parseInt(s.slice(i,i+2),16));
}
function lum(s) {
  return rgb(s).map(c => c/255).map(c => c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
    .reduce((n,c,i) => n+c*[.2126,.7152,.0722][i],0);
}
function ratio(a,b) { const x=lum(a),y=lum(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
let checks=0, failures=[];
function check(label, fg, bg, minimum) {
  const r=ratio(fg,bg); checks++;
  if (r < minimum) failures.push(label+': '+fg+'/'+bg+' = '+r.toFixed(2)+' < '+minimum);
}
const shell=css('styles.css'), themes=css('styles-themes.css'), trace=css('trace.css');
const start=css('start.html'), lock=css('lock.html'), error=css('error.html');
const dark=rule(shell,':root'), light=rule(themes,'html[data-shell-theme~=light]'), tr=rule(trace,'html[data-shell-theme~=trace]');
const surfaces=['--ink','--chrome','--panel','--panel-2','--panel-3'];
for (const [name,block,edge] of [
  ['Dark',dark,value(rule(themes,'html[data-shell-theme=dark] body:not(.plain)'),'--control-edge')],
  ['Light',light,value(rule(themes,'html[data-shell-theme~=light] body:not(.plain)'),'--control-edge')],
  ['Trace',tr,value(tr,'--control-edge')]
]) {
  for (const surface of surfaces) {
    const bg=value(block,surface);
    check(name+' edge '+surface,edge,bg,3);
    for(const text of ['--text','--muted','--faint']) check(name+' '+text,value(block,text),bg,4.5);
  }
}
const prefix='html[data-shell-theme~=trace] body:not(.plain) ';
for (const selector of ['.url-wrap .url-frame','.btn.ghost',':is(.field, select, .recovery-key)'])
  assert.match(rule(trace,prefix+selector),/var\(--control-edge\)/);
for (const selector of ['.url-wrap.focus .url-frame','.btn',':is(.field, select):focus'])
  assert.match(rule(trace,prefix+selector),/var\(--accent-text\)/);
for (const [name,block,edge,background] of [
  ['Start Dark',rule(start,':root[data-look=dark]'),'--dark-edge','--dark-surface'],
  ['Start Light',rule(start,':root[data-look~=light]'),'--rule','--paper'],
  ['Lock Trace',rule(lock,':root[data-look~=trace]'),'--edge','--panel'],
  ['Lock Light',rule(lock,':root[data-look~=light]'),'--edge','--panel']
]) check(name,value(block,edge),value(block,background),3);
check('Start Trace frame',value(rule(start,':root[data-look~=trace] body.no-clock .frame'),'background'),'#000',3);
const tile=value(rule(start,':root[data-look~=trace] .tile'),'box-shadow').match(/#[\da-f]{6}/i)[0];
check('Start Trace tile',tile,'#000',3);
check('Error Trace ghost',value(rule(error,':root[data-look~=trace] button.ghost'),'border-color'),'#000',3);
for (const [label,selector,bg] of [
  ['Error Dark ghost','button.ghost','#2a1a3d'],
  ['Error Light ghost',':root[data-look~=light] button.ghost','#edf1f8']
]) check(label,value(rule(error,selector),'box-shadow').match(/#[\da-f]{6}/i)[0],bg,3);
const props=new Map(), storage=new Map();
const ctx={window:{},document:{hidden:false,addEventListener(){},documentElement:{toggleAttribute(){},style:{setProperty:(k,v)=>props.set(k,v)}}},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
vm.runInNewContext(read('theme.js'),ctx);
const theme=ctx.window.SultanTheme;
function mix(a,b,p) { return '#'+rgb(a).map((v,i)=>Math.round(v*p+rgb(b)[i]*(1-p)).toString(16).padStart(2,'0')).join(''); }
function mixSpec(s) {
  const m=s.match(/color-mix\(in srgb, var\(--accent\) (\d+)%, (#[\da-f]+|white)\)/i);
  assert.ok(m,s); return [m[2],Number(m[1])/100];
}
const [lightBase,lightWeight]=mixSpec(value(light,'--accent-text'));
const [startBase,startWeight]=mixSpec(value(rule(start,':root'),'--control-accent'));
function testAccent(a) {
  theme.apply(a);
  check(a.name+' button text',props.get('--on-accent'),a.color,4.5);
  for(const bg of surfaces) {
    check(a.name+' Dark accent text',props.get('--accent-text'),value(dark,bg),4.5);
    check(a.name+' Trace accent text',props.get('--accent-text'),value(tr,bg),4.5);
    check(a.name+' Light accent text',mix(a.color,lightBase,lightWeight),value(light,bg),4.5);
  }
  check(a.name+' Start Trace accent',mix(a.color,startBase,startWeight),'#000',4.5);
  check(a.name+' Start Dark accent',mix(a.color,startBase,startWeight),value(rule(start,':root[data-look=dark]'),'--dark-surface'),4.5);
}
theme.ACCENTS.forEach(testAccent);
for(const hex of ['#000000','#ffffff','#0000ff','#00ff00','#ff0000','#777777']) {
  theme.setCustom(hex); testAccent(theme.ACCENTS[theme.CUSTOM_INDEX]);
}
assert(Number(/\.history-list \.hist > \.btn \{ opacity: ([\d.]+)/.exec(css('styles-panels.css'))[1]) >= .7, 'quiet, but still easy to read');
assert.equal(failures.length,0,failures.join('\n'));
console.log('PASS '+checks+' measured contrast pairs; explicit control selector and opacity checks.');
