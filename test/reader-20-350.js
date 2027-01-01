'use strict';
// Run Node source fixtures; add Chrome executable for actual Readability + print fixture runs.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const reader=require('../reader');
const src=fs.readFileSync(path.join(__dirname,'../reader.js'),'utf8');
const paragraph='The garden research group carefully documents the observations each morning, compares results with earlier measurements and explains how changing local weather affects the experiment. The team keeps detailed notes so another group can repeat the observations.';
const photo='<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Synthetic illustration">';
const cases=[
 ['unordered list','<ul><li>MARKER seeds</li><li>measure water</li></ul>','ul'],
 ['ordered list','<ol><li>MARKER first step</li><li>second step</li></ol>','ol'],
 ['nested list','<ul><li>MARKER root<ul><li>nested branch</li></ul></li></ul>','ul ul'],
 ['definition list','<dl><dt>MARKER definition</dt><dd>A useful explanation.</dd></dl>','dl'],
 ['table','<table><caption>MARKER observations</caption><thead><tr><th>Season</th><th>Total</th></tr></thead><tbody><tr><td>Spring</td><td>20</td></tr><tr><td>Autumn</td><td>30</td></tr></tbody></table>','table caption'],
 ['wide table','<table><caption>MARKER wide table</caption><tr><th>Label</th><th>Measured value</th><th>Comment</th></tr><tr><td>'+('WIDE'.repeat(40))+'</td><td>42</td><td>Long observation</td></tr></table>','table'],
 ['code block','<pre><code>MARKER const sample = '+('a'.repeat(180))+';</code></pre>','pre code'],
 ['inline code','<p>Use <code>MARKER_SAMPLE</code> to record one result.</p>','code'],
 ['quote','<blockquote><p>MARKER: the observers recorded a calm morning.</p></blockquote>','blockquote'],
 ['figure caption','<figure>'+photo+'<figcaption>MARKER field illustration.</figcaption></figure>','figcaption'],
 ['two captions','<figure>'+photo+'<figcaption>MARKER first figure.</figcaption></figure><figure>'+photo+'<figcaption>Second figure.</figcaption></figure>','figure'],
 ['odd headings','<h4>MARKER detailed notes</h4><p>Observations follow.</p><h2>Background</h2><h5>Subheading</h5>','h4'],
 ['long headings','<h2>MARKER '+('Extended heading '.repeat(24))+'</h2>','h2'],
 ['long article','<p>MARKER opening.</p>'+Array.from({length:80},()=>'<p>'+paragraph+'</p>').join(''),'p'],
 ['RTL Arabic','<p dir="rtl">MARKER هذه مقالة عن مراقبة الحديقة والطقس وتسجيل النتائج بدقة.</p>','p[dir=rtl]','ar'],
 ['RTL mixed','<blockquote dir="rtl">MARKER نتائج البحث 42 واسم الحديقة.</blockquote>','blockquote','ar'],
 ['Japanese','<p>MARKER 日本語の観察記録です。植物と気象データを毎日記録します。</p>','p','ja'],
 ['long unbroken','<p>MARKER '+('Observation'.repeat(100))+'</p>','p'],
 ['footnote','<p>MARKER important observation <a href="#note">note</a>.</p><p id="note">Note: the observation was repeated.</p>','a[href]'],
 ['mixed semantics','<h3>MARKER notes</h3><ol><li>First sample</li></ol><figure>'+photo+'<figcaption>Caption text.</figcaption></figure><pre>sample output</pre>','figure'],
].map(([name,html,tag,lang='en-US'],i)=>({name,html:html.replaceAll('MARKER','FIXTURE'+String(i+1).padStart(2,'0')),tag,lang,marker:'FIXTURE'+String(i+1).padStart(2,'0')}));
assert.equal(cases.length,20);
// Actual generated reader script, stop at the parser boundary. Model two
// matched static DOM lists; verify CSS-hidden source candidates are pruned
// from the clone while visible content is untouched. No mock extraction claim.
async function sourceProbe(fixture){
  const kinds=['section#hidden-copy','ul','h3','table','figure','figcaption','pre','p.visible'];
  const index=Number(fixture.marker.slice(-2));
  const originals=kinds.map((kind,i)=>({kind,display:(i+index)%3===0||i===kinds.length-1?'block':'none'}));
  const clone=originals.map(x=>({kind:x.kind,isConnected:true,removed:false,remove(){this.removed=true;this.isConnected=false;}}));
  const matches=(selector,node)=>selector.includes('body :is(') || (selector.includes('[class]')&&node.kind==='p.visible');
  const copy={querySelectorAll:s=>s.includes('data-ad-slot')?[]:clone.filter(n=>matches(s,n))};
  const document={cloneNode:()=>copy,querySelectorAll:s=>originals.filter(n=>matches(s,n))};
  let checked=0;
  function Readability(doc){assert.equal(doc,copy);this.parse=()=>{checked++;return null;};}
  const out=await vm.runInNewContext(reader.script(350,'https://fixture.invalid/',fixture.lang,s=>s,{},'off'),
    {document,window:{},location:{href:'https://fixture.invalid/'},getComputedStyle:n=>({display:n.display}),Readability});
  assert.equal(out.none,true);assert.equal(checked,1);
  assert(clone.every((n,i)=>n.removed===(originals[i].display==='none')),'hidden removed and visible kept: '+fixture.name);
}
async function run(chrome){
  const puppeteer=require('puppeteer-core');
  const readability=fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'),'utf8');
  const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--disable-gpu']});
  try{
    const page=await browser.newPage();await page.setViewport({width:500,height:720});
    for(const f of cases){
      await page.setContent('<!doctype html><html lang="'+f.lang+'"><head><title>Synthetic field research article</title><style>#hidden-copy, article > ul.hiddencopy, article > h3.hidden-copy {display:none}</style></head><body><main><article '+(f.lang==='ar'?'dir="rtl"':'')+'><h1>Synthetic field research</h1><p>'+paragraph+'</p><p>'+paragraph+'</p>'+f.html+'<section id="hidden-copy">FOREIGN-HIDDEN</section><ul class="hiddencopy"><li>FOREIGN-LIST</li></ul><h3 class="hidden-copy">FOREIGN-HEADING</h3><aside data-ad-slot="sample">FOREIGN-AD</aside><p>'+paragraph+'</p><p>'+paragraph+'</p></article></main></body></html>');
      await page.addScriptTag({content:readability});
      await page.evaluate(()=>{const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const r=attach.call(this,options);if(this.id==='__sultan_reader')window.__fixtureReaderRoot=r;return r;}});
      const result=await page.evaluate(code=>(0,eval)(code),reader.script(350,page.url(),f.lang,s=>s,{},'off'));
      assert(result.opened,f.name+' opened');
      const screen=await page.evaluate(({marker,tag})=>{
        const r=window.__fixtureReaderRoot,body=r.querySelector('.body'),article=r.querySelector('article');
        return {content:body.textContent.includes(marker),foreign:/FOREIGN-(HIDDEN|LIST|HEADING|AD)/.test(body.textContent),semantic:!!body.querySelector(tag),fits:article.getBoundingClientRect().width<=innerWidth+1,
          inert:document.body.inert};
      },f);
      assert(screen.content&&!screen.foreign&&screen.semantic&&screen.fits&&screen.inert, f.name+' '+JSON.stringify(screen));
      await page.emulateMediaType('print');
      const printed=await page.evaluate(()=>{
        const r=window.__fixtureReaderRoot,table=r.querySelector('.body table'),bar=r.querySelector('.bar');
        return {barHidden:getComputedStyle(bar).display==='none',oldPageHidden:getComputedStyle(document.body).display==='none',tableFits:!table||getComputedStyle(table).tableLayout==='fixed'};
      });
      assert(printed.barHidden&&printed.oldPageHidden&&printed.tableFits,f.name+' print '+JSON.stringify(printed));
      const pdf=await page.pdf({format:'A4'});assert.equal(Buffer.from(pdf).subarray(0,4).toString(),'%PDF');
      await page.emulateMediaType('screen');await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!window.__sultanReader);
      assert(await page.evaluate(()=>!document.body.inert));
      console.log('PASS actual article/print '+f.name);
      await page.goto('about:blank');
    }
  }finally{await browser.close();}
}
(async()=>{
  for(const f of cases)await sourceProbe(f);
  assert.match(src,/table-layout:fixed; overflow:visible/);
  assert.match(src,/background.inert = wasInert/);
  assert.match(src,/if \(background\) background.inert = true/);
  console.log('PASS 20 modeled source probes at Readability boundary and print/focus source contracts');
  if(process.argv[2])await run(process.argv[2]);else console.log('NOT RUN actual Readability/Chromium extraction and PDF: pass Chrome executable in installed checkout');
})().catch(error=>{console.error(error);process.exitCode=1;});
