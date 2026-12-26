const fs=require('fs'),{performance}=require('node:perf_hooks'),path=require('path');
// Usage: node test/url-skip-benchmark.js /path/to/old-url-skip.js /path/to/current-list-snapshot
// The lists are read from disk; never download or visit the synthetic addresses.
const orig=require(path.resolve(process.argv[2])),candidate=require('../url-skip');
const listDir=path.resolve(process.argv[3]);
const texts=fs.readdirSync(listDir).filter(n=>n.endsWith('.txt')).map(n=>fs.readFileSync(path.join(listDir,n),'utf8'));
const rows=orig.parse(texts);
const patternToPath=s=>s.replace(/\(\?:\[\^\\w\.%-\]\|\$\)/g,'?').replace(/\.\*/g,'RUN').replace(/\\(.)/g,'$1').replace(/\$$/,'');
function addresses(row,n){
 const [host,rest,steps]=row, route=patternToPath(rest), query=steps.find(s=>s.startsWith('?'))?.slice(1)||'q';
 const seed=[route,'/'+route.replace(/^\//,''),'/'+'RUN'+route.replace(/^\//,''), '/RUN?'+query+'=http', '/RUN/CL0/httpRUN/1/aaaa/', '/RUN/lnk/'+Buffer.from('https://fixture.invalid/x').toString('base64')+'/'];
 const strings=['a','/','?','&','__','aHR0c','/1/aaaa','&url=http','/CL0/http','%2F'];
 let out=[];
 for(let i=0;i<n;i++){
   const length=[1024,2048,4096,6144,8170][i%5];
   const long=strings[(i*7)%strings.length].repeat(length).slice(0,length);
   let p=seed[(i*11)%seed.length].replaceAll('RUN',long);
   if(i%3===0)p+='&'+query+'='+encodeURIComponent('https://fixture.invalid/test?q='+i);
   if(i%3===1)p+='&'+query+'='+Buffer.from('https://fixture.invalid/test?q='+i).toString('base64');
   p=p.slice(0,8170-host.length);
   try{out.push(new URL('https://'+host+(p.startsWith('/')?'':'/')+p))}catch{out.push(new URL('https://'+host+'/'))}
 }
 return out;
}
const stats=a=>{a.sort((x,y)=>x-y);return {p50:+a[Math.floor(a.length*.5)].toFixed(4),p95:+a[Math.floor(a.length*.95)].toFixed(4),p99:+a[Math.floor(a.length*.99)].toFixed(4),max:+a.at(-1).toFixed(4)}};
const start=performance.now(),before=[],after=[],diff=[],differential=[];
for(let j=0;j<rows.length;j++){
 const row=rows[j],urls=addresses(row,500),old=orig.load([row]),cur=candidate.load([row]),bs=[],cs=[];
 // Include a capture-only run for every rule with regex extraction, to ensure the route filter
 // cannot hide a slow extraction. The existing query/steps are unchanged.
 const all=urls.map(u=>({u,old,cur}));
 if(row[2].some(x=>x[0]==='/')){const relaxed=[row[0],'',row[2],row[3]];const o=orig.load([relaxed]),c=candidate.load([relaxed]);for(const u of urls)all.push({u,old:o,cur:c})}
 let hits=0;
 for(const {u,old:o,cur:c} of all){
  let t=performance.now(),a=orig.target(o,u,()=>true);bs.push(performance.now()-t);
  t=performance.now();let b=candidate.target(c,u,()=>true);cs.push(performance.now()-t);
  if(a)hits++;if(a!==b){diff.push({j,host:row[0],hrefLength:u.href.length,old:a?.length||0,new:b?.length||0});if(differential.length<15)differential.push({rule:row,href:u.href.slice(0,160),old:a?.slice(0,80),new:b?.slice(0,80)})}
 }
 before.push(...bs);after.push(...cs);
 if(j%20===0)console.log(j,'of',rows.length,'per-rule max',Math.max(...bs).toFixed(2),Math.max(...cs).toFixed(2),'hits',hits,'diffs',diff.length,'elapsed',Math.round(performance.now()-start));
}
const result={rules:rows.length,checks:before.length,before:stats(before),after:stats(after),diffs:diff.length,differential,elapsedMs:Math.round(performance.now()-start)};
console.log(JSON.stringify(result,null,2));if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify(result,null,2));
if(diff.length)process.exitCode=1;
