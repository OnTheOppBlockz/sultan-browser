// Independent P2 15–16 accessibility audit. Runs actual downloads-ui.js in a
// minimal DOM focus model; not a browser or Electron test. Exit 1 on focus escape.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../downloads-ui.js'),'utf8');
function fixture(){
  let root,active;
  class Node {
    constructor(tag,props={}){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.style={};this.attrs={};this.value='';this.className='';this._text='';this.listeners={};this.scrollTop=0;Object.assign(this,props);}
    get isConnected(){return this===root||!!this.parent?.isConnected;}
    get disabled(){return !!this._disabled;}
    set disabled(value){this._disabled=!!value;if(this._disabled&&active===this)active=root;}
    get textContent(){return this._text+this.children.map(n=>n instanceof Node?n.textContent:String(n)).join('');}
    set textContent(text){this._text=String(text);this.replaceChildren();}
    get classList(){return {contains:s=>this.className.split(' ').includes(s),add:s=>{if(!this.className.split(' ').includes(s))this.className+=' '+s;},remove:s=>{this.className=this.className.split(' ').filter(x=>x!==s).join(' ');}};}
    get firstElementChild(){return this.children.find(x=>x instanceof Node);}
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k]??null;}
    addEventListener(k,fn){this.listeners[k]=fn;}
    focus(){if(this.isConnected&&!this.disabled)active=this;}
    contains(n){return n===this||this.children.some(c=>c instanceof Node&&c.contains(n));}
    append(...nodes){for(const node of nodes){if(node instanceof Node){if(node.parent)node.parent.children=node.parent.children.filter(c=>c!==node);node.parent=this;}this.children.push(node);}}
    replaceChildren(...nodes){for(const node of this.children){if(node instanceof Node){if(node.contains(active))active=root;node.parent=null;}}this.children=[];this.append(...nodes);}
    matches(selector){
      const attr=selector.match(/\[([^=\]]+)(?:="?([^"\]]+)"?)?\]/),base=selector.replace(/\[.*\]/,'');
      if(base.startsWith('.')&&!this.classList.contains(base.slice(1)))return false;
      if(base&&!base.startsWith('.')&&base!==this.tag)return false;
      if(!attr)return true;
      const key=attr[1],val=key.startsWith('data-')?this.dataset[key.slice(5)]:this[key]??this.attrs[key];
      return attr[2]===undefined?val!==undefined:String(val)===attr[2];
    }
    closest(selector){for(let node=this;node;node=node.parent)if(node.matches(selector))return node;return null;}
    querySelectorAll(selector){
      const parts=selector.split(' '),last=parts.at(-1),all=[];
      const visit=n=>{for(const child of n.children)if(child instanceof Node){if(child.matches(last)&&(parts.length===1||child.parent?.closest(parts[0])))all.push(child);visit(child);}};
      visit(this);return all;
    }
    querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  }
  const el=(tag,props={},...children)=>{const n=new Node(tag,props);n.append(...children);return n;};
  root=el('body');active=root;const drawer=el('aside'),container=el('div');root.append(drawer);drawer.append(container);
  const transfers=new Map(),calls=[],reply=[],notices=[];
  const base={id:5,name:'synthetic.png',state:'progressing',canOpenAfter:true,openAfter:false,started:1700000000000,total:40,received:1};
  const globals={el,T:s=>s,SULTAN_LANG:'en-US',mode:'demo',drawer,drawerBody:container,downloadsList:transfers,panelName:'downloads',
    document:{body:root,get activeElement(){return active;}},window:{sultan:{downloadAction:(id,action)=>new Promise(resolve=>{calls.push([id,action]);reply.push(resolve);})}},
    toast:s=>notices.push(s),refreshBadge(){},clearFinishedDownloads(){},togglePanel(){},renderDownloads:()=>draw(container),panelRedraw:()=>draw(container)};
  const draw=vm.runInNewContext(source+'\ndrawDownloads',globals);
  const redraw=patch=>{transfers.set(5,{...base,...patch});draw(container);};
  redraw({});
  const option=()=>container.querySelector('[data-action="open-after"]'),row=()=>container.querySelector('.dl'),
    search=()=>container.querySelector('input[type=search]');
  const state=()=>({focus:active===root?'document':active===row()?'row':active===search()?'search':active?.dataset.action||active?.tag,
    inDrawer:drawer.contains(active),checked:option()?.checked??null,disabled:option()?.disabled??null});
  return {redraw,option,row,search,state,calls,reply,notices};
}
async function run(){
  const f=fixture(),results=[];
  const record=(phase,pass)=>results.push({phase,pass,...f.state()});
  f.option().focus();const original=f.option();f.redraw({received:2});
  record('byte-only progress preserves the focused checkbox',f.option()===original&&f.state().focus==='open-after');
  f.option().checked=true;const pending=f.option().onchange();
  record('pending checkbox keeps keyboard focus in drawer',f.state().inDrawer);
  assert.deepEqual(f.calls,[[5,'open-after']]);
  f.redraw({paused:true,received:3});
  record('pending Pause redraw keeps keyboard focus in drawer',f.state().inDrawer);
  f.reply.shift()(true);await pending;
  record('successful IPC keeps keyboard focus in drawer',f.state().inDrawer);
  const second=fixture();second.option().focus();second.option().checked=true;const rejected=second.option().onchange();
  second.search().focus();second.reply.shift()(false);await rejected;
  results.push({phase:'late rejection must not steal focus from search',pass:second.state().focus==='search',...second.state()});
  assert.equal(second.notices.at(-1),'Not available.');
  const third=fixture();third.option().focus();third.redraw({state:'completed',canOpenAfter:false});
  results.push({phase:'completion removes idle option and preserves row focus',pass:third.state().focus==='row',...third.state()});
  console.log(JSON.stringify({kind:'synthetic DOM model (not Chromium)',results},null,2));
  if(results.some(r=>!r.pass))process.exitCode=1;
}
run().catch(e=>{console.error(e);process.exitCode=1;});
