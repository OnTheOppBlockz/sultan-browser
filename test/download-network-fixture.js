'use strict';
// Local native-check fixture: node test/download-network-fixture.js --serve
// Open the printed localhost URL in Sultan, using a disposable download folder.
// Verify /cut initially interrupts and can resume, /short does not report a
// complete file, /changed restarts with only the new bytes (b), /no-range
// restarts with only the original bytes (a), /error and /error-page reflect the actual server response,
// /empty saves zero bytes or explains failure; /large requires >4 GiB free disk.
// Cancel /large and verify the row and file state. For a full native run verify
// the saved length is exactly LARGE, not truncated to a 32-bit count.
// The automated tests below verify the fixture's HTTP behavior, NOT Electron.
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');

const SMALL = 512 * 1024, LARGE = 2 ** 32 + 4096;
const piece = Buffer.alloc(64 * 1024, 97), changedPiece = Buffer.alloc(piece.length, 98);
function data(res, start, end, size, partial, changed = false, ranges = true) {
  res.writeHead(partial ? 206 : 200, {
    'Content-Type':'application/octet-stream',
    'Content-Disposition':'attachment; filename="fixture.bin"',
    ...(ranges ? {'Accept-Ranges':'bytes'} : {}),
    'ETag':changed ? '"sultan-dummy-fixture-v2"' : '"sultan-dummy-fixture"',
    'Last-Modified':changed ? 'Wed, 02 Dec 2026 00:00:00 GMT' : 'Tue, 01 Dec 2026 00:00:00 GMT',
    'Content-Length':end-start+1,
    ...(partial ? {'Content-Range':'bytes '+start+'-'+end+'/'+size} : {})
  });
  let remaining=end-start+1;
  function pump() {
    while(remaining>0 && !res.destroyed) {
      const n=Math.min(remaining,piece.length);
      remaining-=n;
      if(!res.write((changed ? changedPiece : piece).subarray(0,n))) {res.once('drain',pump); return;}
    }
    if(!res.destroyed) res.end();
  }
  pump();
}
function fixture() {
  const cut=new Set();
  return http.createServer((req,res)=>{
    const route=new URL(req.url,'http://127.0.0.1').pathname;
    if(route==='/') {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      res.end('<h1>Local benign download fixtures</h1>'+['cut','changed','no-range','short','error','error-page','empty','large'].map(x=>'<p><a href="/'+x+'">'+x+'</a></p>').join(''));
      return;
    }
    if(route==='/empty') {res.writeHead(200,{'Content-Length':0,'Content-Disposition':'attachment; filename="empty.bin"'});res.end();return;}
    if(route==='/error'||route==='/error-page') {
      const body='<html><p>Fixture error page</p></html>';
      res.writeHead(route==='/error'?503:200,{'Content-Type':'text/html','Content-Length':Buffer.byteLength(body),'Content-Disposition':'attachment; filename="error.html"'});
      res.end(body);return;
    }
    if(route==='/short') {
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':SMALL,'Content-Disposition':'attachment; filename="short.bin"','Connection':'close'});
      res.end(piece);return;
    }
    if(!['/cut','/changed','/no-range','/large'].includes(route)){res.writeHead(404);res.end();return;}
    const size=route==='/large'?LARGE:SMALL;
    // A changed entity and an origin ignoring Range both return 200. Native
    // implementation must discard previously received bytes, not append.
    const changed=route==='/changed'&&cut.has(route), ranges=route!=='/no-range';
    if(req.headers.range && changed && req.headers['if-range']!=='"sultan-dummy-fixture-v2"') {
      data(res,0,size-1,size,false,true);return;
    }
    if(req.headers.range && ranges) {
      const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      const start=match?Number(match[1]):NaN;
      const end=match&&match[2]?Math.min(size-1,Number(match[2])):size-1;
      if(!Number.isSafeInteger(start)||start<0||start>end||start>=size||!Number.isSafeInteger(end)) {
        res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return;
      }
      data(res,start,end,size,true,changed);return;
    }
    if(route!=='/large'&&!cut.has(route)) {
      cut.add(route);
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="fixture.bin"','Content-Length':size,...(ranges ? {'Accept-Ranges':'bytes'} : {}),'ETag':'"sultan-dummy-fixture"','Last-Modified':'Tue, 01 Dec 2026 00:00:00 GMT'});
      res.write(piece,()=>res.destroy());return;
    }
    data(res,0,size-1,size,false,changed,ranges);
  });
}
async function start(t) {
  const server=fixture();
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return 'http://127.0.0.1:'+server.address().port;
}
function request(url,headers={}) {
  return new Promise((resolve,reject)=>{
    const req=http.get(url,{headers},res=>{
      let length=0, aborted=false; const hash=require('node:crypto').createHash('sha256');
      res.on('data',chunk=>{length+=chunk.length;hash.update(chunk);});
      res.on('aborted',()=>{aborted=true;});
      res.on('error',()=>{aborted=true;});
      res.on('close',()=>resolve({code:res.statusCode,headers:res.headers,length,hash:hash.digest('hex'),aborted:aborted||!res.complete}));
    });
    req.on('error',reject);
  });
}
if(process.argv.includes('--serve')){
  const server=fixture();server.listen(0,'127.0.0.1',()=>console.log('Native fixture: http://127.0.0.1:'+server.address().port+'/'));
} else {
  test('fixture really interrupts the first transfer and returns a resumable range',async t=>{
    const url=await start(t);
    const broken=await request(url+'/cut');
    assert.equal(broken.code,200);assert.equal(broken.aborted,true);
    assert.ok(broken.length>0&&broken.length<SMALL);
    const rest=await request(url+'/cut',{Range:'bytes='+broken.length+'-'});
    assert.equal(rest.code,206);assert.equal(rest.aborted,false);
    assert.equal(rest.length+broken.length,SMALL);
  });
  test('changed entity and no-range fixtures require a clean restart',async t=>{
    const url=await start(t);
    const expected=byte=>require('node:crypto').createHash('sha256').update(Buffer.alloc(SMALL,byte)).digest('hex');
    for(const [route,byte] of [['changed',98],['no-range',97]]) {
      const first=await request(url+'/'+route);
      assert.equal(first.aborted,true);
      assert.ok(first.length>0&&first.length<SMALL);
      const restarted=await request(url+'/'+route,{Range:'bytes='+first.length+'-','If-Range':first.headers.etag});
      assert.equal(restarted.code,200);
      assert.equal(restarted.aborted,false);
      assert.equal(restarted.length,SMALL);
      assert.equal(restarted.hash,expected(byte));
      if(route==='changed') assert.notEqual(restarted.headers.etag,first.headers.etag);
    }
  });
  test('fixture sends a wrong length, explicit error, HTML error page and zero bytes',async t=>{
    const url=await start(t);
    const wrong=await request(url+'/short');assert.equal(wrong.aborted,true);assert.equal(Number(wrong.headers['content-length']),SMALL);assert.equal(wrong.length,piece.length);
    assert.equal((await request(url+'/error')).code,503);
    assert.equal((await request(url+'/error-page')).headers['content-type'],'text/html');
    const empty=await request(url+'/empty');assert.equal(empty.aborted,false);assert.equal(empty.length,0);
  });
  test('fixture serves the last bytes above a 32-bit offset without a 4 GiB allocation',async t=>{
    const url=await start(t);
    const result=await request(url+'/large',{Range:'bytes='+(LARGE-32)+'-'});
    assert.equal(result.code,206);assert.equal(result.length,32);
    assert.equal(result.headers['content-range'],'bytes '+(LARGE-32)+'-'+(LARGE-1)+'/'+LARGE);
    assert.equal((await request(url+'/large',{Range:'bytes='+LARGE+'-'})).code,416);
  });
}
