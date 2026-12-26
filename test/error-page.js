// node --test test/error-page.js. Execute the local UI with navigation and consent stand-ins.
const assert=require('node:assert/strict'), {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.ERROR_SOURCE||path.join(__dirname,'../error.js'),'utf8');
function page(code, description='', url='https://example.test/', historyLength=2) {
  const nodes={},order=['retry'],calls=[];
  function make(id) {
    return {id,hidden:false,textContent:'',classList:{add(){}},addEventListener(n,f){this[n]=f;},
      before(n){nodes[n.id]=n;order.splice(order.indexOf(this.id),0,n.id);},after(n){nodes[n.id]=n;order.splice(order.indexOf(this.id)+1,0,n.id);},
      cloneNode(){return Object.assign(make(this.id),{textContent:this.textContent,hidden:this.hidden});},
      replaceWith(n){nodes[this.id]=n;}
    };
  }
  for(const id of ['title','detail','url','code','retry'])nodes[id]=make(id);
  nodes.retry.textContent='Try again';
  const location={search:'?'+new URLSearchParams({c:code,d:description,u:url,calm:'1'}),href:''};
  const document={documentElement:{style:{setProperty(){}},dataset:{}},getElementById:id=>nodes[id]||null,createElement:()=>make('')};
  const window={matchMedia:()=>({matches:false}),sultanPage:{cert:()=>false,allowHttp:u=>{calls.push(u);return false;}}};
  vm.runInNewContext(source,{URLSearchParams,location,document,window,history:{length:historyLength,back:()=>calls.push('back')}});
  return {nodes,order,calls,location};
}
test('common Chromium network errors receive plain specific descriptions',()=>{
  for(const code of [-7,-21,-103,-107,-111,-113,-130,-310,-324,-803]) {
    const p=page(code);assert.notEqual(p.nodes.detail.textContent,'Something went wrong while loading the page.',String(code));
  }
});
test('HTTP error descriptions distinguish missing pages and unavailable sites',()=>{
  assert.equal(page(0,'HTTP 404').nodes.title.textContent,'Page not found');
  assert.equal(page(0,'HTTP 503').nodes.title.textContent,'Site unavailable');
  assert.equal(page(0,'HTTP 599').nodes.title.textContent,'Site error');
});
test('ordinary errors offer retry and back; missing history opens blank',()=>{
  const p=page(-105);
  assert.deepEqual(p.order,['retry','back']);p.nodes.back.click();assert.deepEqual(p.calls,['back']);
  p.nodes.retry.click();assert.equal(p.location.href,'https://example.test/');
  const q=page(-300,'','not a URL',1);assert.equal(q.nodes.retry.hidden,true);q.nodes.back.click();assert.equal(q.location.href,'about:blank');
});
test('existing warning actions retain order, labels and consent gate',()=>{
  const p=page(3001,'','http://example.test/');
  assert.deepEqual(p.order,['back','retry']);assert.equal(p.nodes.retry.textContent,'Continue to the insecure site');
  p.nodes.retry.click();assert.deepEqual(p.calls,['http://example.test/']);assert.equal(p.location.href,'');
  const q=page(2002);assert.deepEqual(q.order,['back','retry']);assert.equal(q.nodes.retry.textContent,'Open anyway');
});
