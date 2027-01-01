'use strict';
// Exact pure helpers plus actual IPC measure handler; no physical displays.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../snapshot-ui.js'),'utf8').replace(/\r\n/g,'\n');
const sandbox={};
vm.createContext(sandbox);
vm.runInContext(src.slice(src.indexOf('  function snapshotPoint'),src.indexOf('  function dropCard'))+'\nthis.helpers={snapshotPoint,fullGeometry,sameViewport,tileSlice};',sandbox);
const {snapshotPoint,fullGeometry,sameViewport,tileSlice}=sandbox.helpers;
let regions=0,stitches=0;
const plain=v=>JSON.parse(JSON.stringify(v));
for(const monitorScale of [1,1.25,1.5,2])for(const zoom of [1.5,2]){
  const rect={left:13.25,top:61.5,width:731, height:421};
  const width=Math.round(rect.width*monitorScale),height=Math.round(rect.height*monitorScale);
  assert.deepEqual(plain(snapshotPoint(rect,rect.left,rect.top,width,height)),[0,0]);
  assert.deepEqual(plain(snapshotPoint(rect,rect.left+rect.width+50,rect.top+rect.height+25,width,height)),[width,height]);
  assert.deepEqual(plain(snapshotPoint(rect,rect.left-10,rect.top+rect.height/2,width,height)),[0,Math.round(height/2)]);
  assert.deepEqual(plain(snapshotPoint(rect,rect.left+rect.width/4,rect.top-height,width,height)),[Math.round(width/4),0]);
  assert.equal(snapshotPoint({...rect,width:0},0,0,width,height),null);
  assert.equal(snapshotPoint(rect,NaN,0,width,height),null);
  regions++;
  for(const total of [431,901,4001,20001,100000]){
    const page={width:rect.width/zoom,height:rect.height/zoom,total,y:123.75};
    const geom=fullGeometry(page,{width,height});
    assert(geom.width<=2000&&geom.height<=20000&&geom.width*geom.height<=40000000);
    let y=0,covered=0,tiles=0;
    while(covered<geom.height){
      // Alternate pixel density as if moving between monitors, while CSS viewport is unchanged.
      const factor=tiles++%2?1.25:1, tile={width:Math.round(width*factor),height:Math.round(height*factor)};
      const p=tileSlice(geom,page,tile,y,covered);
      assert(p&&p.from===covered&&p.end===p.from+p.height&&p.sourceTop>=0&&p.sourceTop+p.sourceHeight<=tile.height+.0001,'gap/overlap or source clipping');
      covered=p.end;
      if(covered===geom.height)break;
      const next=Math.min(y+page.height,page.total-page.height);
      assert(next>y,'must advance');y=next;
      assert(tiles<1000);
    }
    assert.equal(covered,geom.height);
    assert.equal(sameViewport(page,{...page,y:0},0),true);
    assert.equal(sameViewport(page,{...page,height:page.height+1},page.y),false);
    assert.equal(sameViewport(page,{...page,total:page.total+1},page.y),true); // pages that load more while you scroll
    assert.equal(sameViewport(page,{...page,y:3},0),false);
    stitches++;
  }
}
const {install}=require('../snapshot');let handle,executed;
const wc={getURL:()=> 'https://fixture.invalid/',getType:()=> 'webview',isDestroyed:()=>false,async executeJavaScriptInIsolatedWorld(_,scripts){executed=scripts[0].code;return {width:500,height:300,total:30000,y:12};}};
install({ipcMain:{handle:(_,fn)=>handle=fn},allowed:()=>true,tabContents:()=>wc});
(async()=>{
  assert.equal((await handle({},1,'measure')).width,500);assert.match(executed,/width:innerWidth/);
  assert.match(src,/stopGeometry\?\.\(\)/);
  assert.match(src,/observer.disconnect\(\)/);
  assert.match(src,/dialog.oncancel = event => \{ event.preventDefault\(\); cancel\(\); \}/);
  assert.match(src,/finally \{\n\s*if \(full && !state.navigated[^}]+window.sultan.snapshot\(id, 'scroll', page.y\)/);
  console.log('PASS '+regions+' scale/zoom region matrices, '+stitches+' variable-DPI full-page tile plans, bounds, viewport change, IPC measure and cancellation/restore source contracts');
})().catch(error=>{console.error(error);process.exitCode=1;});
