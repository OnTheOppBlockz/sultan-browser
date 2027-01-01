'use strict';
// Execute actual central lifecycle functions against a small focus/DOM harness.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const parts=read('ui-panels.js').split('/* ---------- slide-out panel')[0];
let document,focused,controls=[],events={},calls=[];
function node(name,props={}){
  return Object.assign({name,tabIndex:0,isConnected:true,disabled:false,inert:false,hidden:false,type:'',form:null,visibility:'visible',
    closest(){return this.hidden||this.inert?this:null;},getClientRects(){return this.hidden?[]:[{}];},getRootNode(){return document;},
    focus(){if(this.isConnected&&!this.hidden&&!this.inert&&!this.disabled){focused=this;calls.push('focus:'+name);}},
    addEventListener(type,fn){events[name+':'+type]=fn;},querySelectorAll(selector){
      return controls.filter(x=>x.type!=='hidden'&&(!x.disabled)&&(x.name!=='textarea'||selector.includes('textarea')));
    }},props);
}
const opener=node('opener'),url=node('url'),close=node('close'),prior=node('prior',{inert:true}),main=node('main'),popover=node('popover',{hidePopover(){calls.push('hide popover');}}),card=node('card');
const modal=node('modal',{hidden:true,contains:e=>e===modal||controls.includes(e),querySelector:()=>card});
const body=node('modal-body',{replaceChildren(){controls=[close];},querySelector:()=>controls.find(x=>x.name==='settings')});
const title=node('title');
const classes=new Set();
document={get activeElement(){return focused;},body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},matches:()=>false},
  getElementById:id=>id==='modal-close'?close:url,querySelectorAll:s=>s===':popover-open'?[popover]:[main,prior],
  addEventListener:(type,fn)=>{events['document:'+type]=fn;}};
const sandbox={document,modalEl:modal,modalBody:body,modalTitle:title,getComputedStyle:x=>({visibility:x.visibility}),commandPalette:{close(){calls.push('palette close')}},
 pageSnapshot:{cancel(){calls.push('snapshot cancel')}},closeGxMenu(){calls.push('menu close')},closeTabSearch(){calls.push('tabs close')}};
vm.createContext(sandbox);vm.runInContext(parts,sandbox);
const {openModal,closeModal,cycleFocus}=sandbox;
focused=opener;
const textarea=node('textarea'),hidden=node('hidden',{hidden:true}),disabled=node('disabled',{disabled:true}),radioA=node('radioA',{type:'radio',name:'group',checked:true}),radioB=node('radioB',{type:'radio',name:'group'});
openModal('Test',()=>{controls=[close,textarea,radioA,radioB,hidden,disabled]});
assert.deepEqual(calls.slice(0,5),['palette close','snapshot cancel','menu close','tabs close','hide popover'],'other overlays close before custom modal');
assert.equal(focused,close);assert(main.inert&&prior.inert);assert.equal(title.dir,'auto');
const press=(shiftKey=false)=>{const e={shiftKey,preventDefault(){this.defaultPrevented=true;}};cycleFocus(e,modal);return e.defaultPrevented;};
focused=close;assert(press(true));assert.equal(focused,radioA,'unchecked radios and hidden controls are not last');
focused=radioA;assert(press());assert.equal(focused,close);
focused=textarea;assert(!press(),'textarea is a normal interior stop');
focused=opener;events['document:focusin']({target:opener});assert.equal(focused,close,'focus cannot escape custom modal');
vm.runInContext('modalCleanup = () => { document.cleanup = (document.cleanup || 0) + 1; }',sandbox);
openModal('Replacement',()=>{controls=[close,node('settings')]});assert.equal(document.cleanup,1);assert.equal(focused,controls[1]);
closeModal();assert.equal(focused,opener);assert(!main.inert&&prior.inert,'preexisting inert is preserved');assert(modal.hidden);
focused=opener;openModal('Removed opener',()=>{});opener.isConnected=false;closeModal();assert.equal(focused,url);
focused=url;assert.throws(()=>openModal('Builder failure',()=>{throw Error('fixture')}),/fixture/);assert(modal.hidden&&!main.inert&&!classes.has('modal'));
assert.match(read('ui-page-tools.js'),/q.type === 'confirm' \? '#talk-cancel' : '#talk-ok'/);
assert.match(read('palette.js'),/box.oncancel = event => \{ event.preventDefault\(\); close\(\); \}/);
assert.match(read('snapshot-ui.js'),/commandPalette.close\(\); closePanel\(\); closeQuick\(\); closeModal\(\)/);
console.log('PASS dialog overlay cleanup, focus in/trap/out, textarea/radio handling, prior inert, replaced and failed builders, safe confirm and native cancellation contracts');
