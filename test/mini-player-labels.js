// Mock MutationObserver deliveries and execute the real label observer and
// drawMini. Browser counterpart: test/mini-player-labels-browser.js.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const src=fs.readFileSync(process.env.SULTAN_COMMANDS || path.join(__dirname,'../renderer-commands.js'),'utf8');
const access=fs.readFileSync(process.env.SULTAN_ACCESS || path.join(__dirname,'../ui-access.js'),'utf8');
const draw=src.slice(src.indexOf('function drawMini()'),src.indexOf('function scanMini()'));
assert(draw.startsWith('function drawMini()'));
const track='Open in new tab · موسيقى音楽';
const other='Another track';
const translations={Play:'Abspielen',Pause:'Pause DE','Go to it':'Dorthin wechseln','Mini player':'Mini-Player','Next (Enter)':'Weiter (Enter)'};
const T=s=>translations[s]||s;
function fixture(){
  const observed=new Map(), deliveries=[];
  const span={textContent:''};
  class Observer {
    constructor(fn){this.fn=fn;}
    observe(el,{attributeFilter}){observed.set(el,{fn:this.fn,attributeFilter});}
  }
  function button(id,initialTitle){
    const attrs={title:initialTitle};
    return {id,hidden:false,disabled:false,
      matches:sel=>sel==='button', setAttribute(key,value){attrs[key]=String(value);
        const o=observed.get(this);if(o?.attributeFilter.includes(key))deliver(o,this,key);},
      getAttribute:key=>attrs[key]??null,
      get title(){return attrs.title;},set title(value){this.setAttribute('title',value);},
      get translate(){return attrs.translate!=='no';},set translate(value){this.setAttribute('translate',value?'yes':'no');},
      getClientRects:()=>[{}],focus(){},after(){}
    };
  }
  function deliver(o,target,attributeName){deliveries.push(()=>o.fn([{target,attributeName}]));}
  const miniPlay=button('mp-play','Pause'), miniTitle=button('mp-title','Go to it'), miniNext=button('mp-next',''), reload=button('btn-reload','Reload');
  const doc={hasFocus:()=>true,body:{matches:()=>false},activeElement:null,
    querySelector:sel=>sel==='#mp-title span'?span:null,
    querySelectorAll:sel=>sel.startsWith('button[title]')?[miniPlay,miniTitle,reload]:[],
    getElementById:id=>[miniPlay,miniTitle,miniNext,reload].find(b=>b.id===id),addEventListener(){}};
  const miniSrc={title:track,paused:false};
  const ctx=vm.createContext({document:doc,T,MutationObserver:Observer,
    miniEl:{hidden:false,classList:{toggle(){}}},miniPlay,miniNext,miniSrc,miniSources:[miniSrc,{title:other}],miniBusy:false,bossOn:false,urlEl:reload});
  vm.runInContext(access+'\n'+draw,ctx);
  const flush=()=>{while(deliveries.length)deliveries.shift()();};
  const run=()=>{vm.runInContext('drawMini()',ctx);flush();};
  return {run,flush,miniPlay,miniTitle,miniNext,reload,miniSrc,span};
}
test('Play/Pause keeps current track name after observer delivery',()=>{
  const f=fixture();f.run();
  assert.equal(f.miniPlay.getAttribute('aria-label'),T('Pause')+' · '+track);
  f.miniSrc.paused=true;f.run();assert.equal(f.miniPlay.getAttribute('aria-label'),T('Play')+' · '+track);
});
test('source switch refreshes both accessible names',()=>{
  const f=fixture();f.run();f.miniSrc.title=other;f.run();
  assert.equal(f.miniPlay.getAttribute('aria-label'),T('Pause')+' · '+other);
  assert.equal(f.miniTitle.getAttribute('aria-label'),T('Go to it')+' · '+other);
  assert.equal(f.span.textContent,other);
});
test('all dynamic labels opt out of generic whole-label translation',()=>{
  const f=fixture();f.run();
  for(const b of [f.miniPlay,f.miniTitle,f.miniNext])assert.equal(b.translate,false,b.id);
  assert.equal(f.miniNext.getAttribute('aria-label'),T('Mini player')+' · '+T('Next (Enter)')+' · '+other);
});
test('ordinary tooltip mutation remains synchronized',()=>{
  const f=fixture();f.reload.title='Go to it';f.flush();
  assert.equal(f.reload.getAttribute('aria-label'),T('Go to it'));
});
