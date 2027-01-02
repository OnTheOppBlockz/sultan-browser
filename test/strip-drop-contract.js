// P4 27,30. Run: node --test test/strip-drop-contract.js
// Exercises real groupDrop/placeTab on synthetic tab-strip geometry and DOM
// order. Complements strip-integration.js; no physical/browser pointer claim.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const source=fs.readFileSync(path.join(__dirname,'../tab-groups.js'),'utf8');
function fixture(direction='ltr') {
  const nodes=[];let refresh=0,saves=0;
  const tabsEl={children:nodes};
  function insert(node,anchor,after){const from=nodes.indexOf(node);if(from!==-1)nodes.splice(from,1);const target=nodes.indexOf(anchor);assert(target>=0);nodes.splice(target+(after?1:0),0,node);}
  function node(id){return {id,hidden:false,scrollIntoView(){},before(n){insert(n,this,false);},after(n){insert(n,this,true);},
    getBoundingClientRect(){const i=nodes.indexOf(this);if(this.hidden||i<0)return {left:0,right:0,width:0};const left=direction==='rtl'?(nodes.length-i-1)*80:i*80;return {left,right:left+80,width:80};}};}
  const tabs=['p0','p1','a','b','c'].map((id,i)=>{const tab=node(id);nodes.push(tab);return {id,tab,pinned:i<2,group:null,view:Object.freeze({synthetic:id})};});
  const globals={tabs,tabsEl,inWs:()=>true,tabRail:()=>false,refreshIslands:()=>refresh++,savePins:()=>saves++,getComputedStyle:()=>({direction})};
  const real=vm.runInNewContext(source+'\n({groupDrop,groupLabels})',globals);
  const get=id=>tabs.find(t=>t.id===id);
  function label(name,first,{hidden=false}={}){const group={id:1,name,color:2,folded:true};const n=node('group-label');n.hidden=hidden;nodes.splice(nodes.indexOf(first.tab),0,n);real.groupLabels.set(group,n);first.group=group;return {n,group};}
  const point=(n,before)=>{const r=n.getBoundingClientRect();return (before!==(direction==='rtl'))?r.left+2:r.right-2;};
  const order=()=>tabs.map(t=>t.id);
  const remove=t=>{tabs.splice(tabs.indexOf(t),1);nodes.splice(nodes.indexOf(t.tab),1);};
  return {tabs,nodes,get,label,point,order,remove,real,get refresh(){return refresh;},get saves(){return saves;}};
}
for(const direction of ['ltr','rtl']){
  test(`P4 strip ${direction}: move to both ends only on release`,()=>{
    const f=fixture(direction);const c=f.get('c'),a=f.get('a'),b=f.get('b');const guest=c.view;
    const move=f.real.groupDrop(c,f.point(a.tab,true));assert(move);assert.equal(move.before,true);assert.deepEqual(f.order(),['p0','p1','a','b','c']);assert.equal(f.refresh,0);
    // Merely calculating a drag target does not move a tab on cancellation.
    move.apply();assert.deepEqual(f.order(),['p0','p1','c','a','b']);assert.equal(f.refresh,1);assert.equal(c.view,guest);
    const end=f.real.groupDrop(c,f.point(b.tab,false));assert(end);assert.equal(end.before,false);end.apply();assert.deepEqual(f.order(),['p0','p1','a','b','c']);assert.equal(f.refresh,2);assert.equal(c.view,guest);assert.equal(f.saves,0);
  });
  test(`P4 strip ${direction}: pinned boundary and reorder`,()=>{
    const f=fixture(direction);const p0=f.get('p0'),p1=f.get('p1'),a=f.get('a');
    assert.equal(f.real.groupDrop(p0,f.point(a.tab,false)),null);assert.equal(f.real.groupDrop(a,f.point(p1.tab,true)),null);
    const drop=f.real.groupDrop(p1,f.point(p0.tab,true));assert(drop);drop.apply();assert.deepEqual(f.order(),['p1','p0','a','b','c']);assert.equal(f.saves,1);
    assert(p0.pinned&&p1.pinned);assert(!a.pinned);assert.equal(a.group,null);
  });
  test(`P4 strip ${direction}: stale target or moving tab does not reorder`,()=>{
    for(const removed of ['a','c']){const f=fixture(direction);const a=f.get('a'),c=f.get('c');const drop=f.real.groupDrop(c,f.point(a.tab,true));assert(drop);f.remove(f.get(removed));const prior=f.order();drop.apply();assert.deepEqual(f.order(),prior);assert.equal(f.refresh,0);}
  });
  test(`P4 strip ${direction}: group label accepts unpinned tab, not pinned tab`,()=>{
    const f=fixture(direction);const a=f.get('a'),c=f.get('c'),p0=f.get('p0');const {n,group}=f.label('Docs العربية עברית',a);
    assert.equal(f.real.groupDrop(p0,f.point(n,true)),null);
    const drop=f.real.groupDrop(c,f.point(n,true));assert(drop);assert.equal(drop.node,n);assert.equal(c.group,null);drop.apply();
    assert.equal(c.group,group);assert.equal(group.folded,false);assert.deepEqual(f.order(),['p0','p1','a','c','b']);assert.equal(p0.group,null);
    const leave=f.real.groupDrop(c,-500);assert(leave);leave.apply();assert.equal(c.group,null);
  });
  test(`P4 strip ${direction}: hidden label and hidden tab are not hit targets`,()=>{
    const f=fixture(direction);const a=f.get('a'),b=f.get('b'),c=f.get('c');f.label('Hidden group',a,{hidden:true});b.tab.hidden=true;
    const r=f.real.groupDrop(c,0);assert(!r||r.node!==b.tab);assert(!r||r.node.id!=='group-label');assert.equal(c.group,null);
  });
}
