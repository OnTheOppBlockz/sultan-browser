'use strict';
// Strict, intentionally small reader for our own one-page Skia PDF fixture.
// Not a general PDF reader: reject missing/unsupported streams or markers.
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const object=(text,id)=>{
  const m=new RegExp('(?:^|\\n)'+id+' 0 obj\\s*([\\s\\S]*?)\\r?\\nendobj').exec(text);
  assert(m,'missing PDF object '+id);return m[1];
};
function pageStream(bytes){
  const text=bytes.toString('latin1');
  assert(text.startsWith('%PDF-'),'not PDF');
  const pages=[...text.matchAll(/(?:^|\n)(\d+) 0 obj\s*(<<(?:(?!endobj)[\s\S])*?\/Type\s*\/Page\b(?:(?!endobj)[\s\S])*?>>)\r?\nendobj/g)];
  assert.equal(pages.length,1,'expected single page');
  const dict=pages[0][2], media=/\/MediaBox\s*\[([^\]]+)\]/.exec(dict), contents=/\/Contents\s+(\d+)\s+0\s+R/.exec(dict);
  assert(media&&contents,'missing direct MediaBox or content reference');
  const box=media[1].trim().split(/\s+/).map(Number);
  assert(box.length===4&&box.every(Number.isFinite)&&box[2]>box[0]&&box[3]>box[1]);
  const entry=object(text,contents[1]);
  const marker=/stream\r?\n/.exec(entry);assert(marker,'missing stream');
  const header=entry.slice(0,marker.index);
  let length=/\/Length\s+(\d+)\s+(\d+)\s+R/.exec(header);
  if(length){assert.equal(length[2],'0');length=Number(object(text,length[1]).trim());}
  else {length=/\/Length\s+(\d+)/.exec(header);assert(length,'missing length');length=Number(length[1]);}
  const start=marker.index+marker[0].length;
  assert(length>0&&start+length<=entry.length,'invalid length');
  let stream=Buffer.from(entry.slice(start,start+length),'latin1');
  if(/\/Filter\s*\/FlateDecode\b/.test(header))stream=zlib.inflateSync(stream);
  else assert(!/\/Filter\b/.test(header),'unsupported filter');
  return {box,content:stream.toString('latin1')};
}
const transform=(m,n)=>[
  m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],
  m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],
  m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]
];
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const bounds=pts=>[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];
const intersect=(a,b)=>[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
const colorName=c=>c?.length===3&&c[0]===1&&c[1]===0&&c[2]===0?'top':c?.length===3&&c[0]===0&&c[1]===0&&c[2]===1?'bottom':null;
function measure(box,content){
  let state={matrix:[1,0,0,1,0,0],color:null,clip:box}, stack=[], nums=[], current=[], clipping=false;
  const markers={top:[],bottom:[]};
  const tokens=content.match(/\/[A-Za-z0-9._-]+|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z]+\*?|[^\s]/g)||[];
  for(const token of tokens){
    if(/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(token)){nums.push(Number(token));continue;}
    if(token==='q')stack.push({...state});
    else if(token==='Q'){assert(stack.length,'unbalanced restore');state=stack.pop();}
    else if(token==='cm'){assert.equal(nums.length,6);state={...state,matrix:transform(state.matrix,nums)};}
    else if(token==='rg'){assert.equal(nums.length,3);state={...state,color:nums};}
    else if(token==='g'||token==='k')state={...state,color:null};
    else if(token==='re'){
      assert.equal(nums.length,4);const [x,y,w,h]=nums,m=state.matrix;
      current.push(bounds([point(m,x,y),point(m,x+w,y),point(m,x,y+h),point(m,x+w,y+h)]));
    }else if(token==='W'||token==='W*')clipping=true;
    else if(['n','f','f*','F','S','s','B','B*','b','b*'].includes(token)){
      if(clipping&&current.length===1)state={...state,clip:intersect(state.clip,current[0])};
      const color=colorName(state.color);
      if(color&&['f','f*','F'].includes(token)){
        assert.equal(current.length,1,'expected one rectangle for marker');
        const rect=intersect(state.clip,current[0]);assert(rect[2]>rect[0]&&rect[3]>rect[1]);
        markers[color].push(rect);
      }
      current=[];clipping=false;
    }
    nums=[];
  }
  for(const [name,rects] of Object.entries(markers))assert.equal(rects.length,1,'expected one '+name+' marker');
  const [top]=markers.top,[bottom]=markers.bottom;
  return {box,top,bottom,margins:{left:top[0]-box[0],right:box[2]-top[2],top:box[3]-top[3],bottom:bottom[1]-box[1]},
    bottomLeft:bottom[0]-box[0],bottomRight:box[2]-bottom[2]};
}
module.exports={pageStream,measure};
if(require.main===module){
  const b=[0,0,612,792];
  // Skia-like flipped CTM and pixel-scale marker transforms, with clip.
  const c='q 0.75 0 0 -0.75 18 774 cm 0 0 768 1008 re W* n 1 0 0 rg 0 0 768 24 re f 0 0 1 rg 0 984 768 24 re f Q';
  const d=measure(b,c);
  assert.deepEqual(d.margins,{left:18,right:18,top:18,bottom:18});assert.equal(d.bottomLeft,18);assert.equal(d.bottomRight,18);
  assert.throws(()=>measure(b,c.replace('0 0 1 rg','0 0 0 rg')),/bottom marker/);
  const bytes=zlib.deflateSync(Buffer.from(c));
  const pdf=Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 612 792] /Contents 2 0 R >>\nendobj\n2 0 obj\n<< /Length '+bytes.length+' /Filter /FlateDecode >>\nstream\n'),bytes,Buffer.from('\nendstream\nendobj\n%%EOF')]);
  const decoded=pageStream(pdf);assert.deepEqual(decoded.box,b);assert.equal(decoded.content,c);
  console.log('PASS fixture-only PDF parser: clipped flipped geometry, missing marker rejection, deflated page content');
}
