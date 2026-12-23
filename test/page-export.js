// node test/page-export.js [Chromium path] [--poppler]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { install, pdfOptions } = require('../page-export');

// Optional independent check using Poppler. One pixel at 72 dpi is one point.
async function measurePDF(page,dir) {
  const { execFileSync } = require('node:child_process');
  await page.setContent(`<style>
    body { margin:0 }
    div { position:fixed; inset:0; background:black; print-color-adjust:exact }
    section { position:relative; color:white; break-after:page }
  </style><div></div><section>Page1</section><section>Page2</section><section>Page3</section>`);
  for (const px of [0,24,48,96]) {
    const settings = pdfOptions({pages:'1,3',margin:String(px)});
    const margin = Object.fromEntries(Object.entries(settings.margins).map(([k,v]) => [k,v+'in']));
    const file = path.join(dir,'numbered.pdf');
    await page.pdf({path:file,format:'letter',printBackground:settings.printBackground,
      pageRanges:settings.pageRanges,margin});
    const text = execFileSync('pdftotext',[file,'-'],{encoding:'utf8'});
    assert.deepEqual(text.trim().split(/\s+/),['Page1','Page3']);
    for (const n of [1,2]) {
      const prefix = path.join(dir,'sample');
      execFileSync('pdftoppm',['-r','72','-gray','-f',String(n),'-singlefile',file,prefix]);
      const image = await fs.readFile(prefix+'.pgm');
      const header = 'P5\n612 792\n255\n';
      assert.equal(image.subarray(0,header.length).toString(),header);
      const dark = (x,y) => image[header.length + y*612 + x] < 128;
      const edges = [i=>dark(i,396),i=>dark(611-i,396),i=>dark(306,i),i=>dark(306,791-i)];
      for (const edge of edges) {
        let inset = 0;
        while (inset < 306 && !edge(inset)) inset++;
        assert(Math.abs(inset - px*72/96) <= 1, `${px}px margin measured ${inset}pt`);
      }
    }
  }
}

async function run(dir) {
  assert(require('../package.json').build.files.includes('page-export.js'));
  const opts = pdfOptions({pages:'٣,1',margin:'24',landscape:true});
  assert.deepEqual(opts,{printBackground:true,pageRanges:'1,3',
    margins:{top:0.25,bottom:0.25,left:0.25,right:0.25}});
  assert.equal(pdfOptions({margin:'0'}).margins.top,0);
  assert.deepEqual(pdfOptions({}),{printBackground:true});
  let session = Symbol(), guest;
  const wc = new EventEmitter(), win = {}, shell = {};
  const pdf = path.join(dir,'out.pdf'), html = path.join(dir,'out.html');
  let unlocked = true, handler, dialogs = 0, choice = {canceled:true};
  let url = 'https://example.org/private?q=test';
  wc.getType = () => 'webview';
  wc.getURL = () => url;
  wc.isDestroyed = () => false;
  guest = wc;
  install({
    session:() => session,
    ipcMain:{handle(name,fn){assert.equal(name,'page:export');handler = fn;}},
    allowed:e => e === shell && unlocked, owner:() => win,
    tabContents:(_,id) => id === 1 ? guest : null,
    dialog:{showSaveDialog(owner,options){
      dialogs++;
      assert.equal(owner,win);
      assert.match(options.defaultPath,/^example\.org-page\.(pdf|html)$/);
      return choice;
    }},
  });
  const save = (format = 'pdf', request = {}) => handler(shell,1,format,request);
  assert.equal(await handler({},1,'html',{}),false);
  assert.equal(await handler(shell,2,'pdf',{}),false);
  assert.equal(await save('exe'),false);
  assert.equal(await save('pdf',{pages:'3-2'}),false);
  url = 'file:///local';
  assert.equal(await save(),false);
  url = 'https://example.org/';
  unlocked = false;
  assert.equal(await save(),false);
  unlocked = true;
  assert.equal(dialogs,0);
  assert.equal(await save(),null);
  assert.deepEqual(await fs.readdir(dir),[]);
  choice = {filePath:pdf};
  assert.equal(await save('html'),false);
  await fs.writeFile(pdf,'original');
  wc.printToPDF = async () => { throw Error('printer unavailable'); };
  assert.equal(await save(),false);
  wc.printToPDF = async () => Buffer.from('invalid');
  assert.equal(await save(),false);
  wc.printToPDF = async () => {
    wc.emit('did-start-navigation',{isMainFrame:true});
    return Buffer.from('%PDF-stale');
  };
  assert.equal(await save(),false);
  const pending = save();
  assert.equal(await save(),false);
  wc.emit('did-start-navigation',{},url,false,true);
  assert.equal(await pending,false);
  assert.equal(await fs.readFile(pdf,'utf8'),'original');
  // Keep the same window and guest to isolate the session check.
  wc.printToPDF = async () => Buffer.from('%PDF-stale');
  const beforeLock = save();
  session = null;
  session = Symbol();
  assert.equal(await beforeLock,false);
  session = null;
  const previous = dialogs;
  assert.equal(await save(),false);
  assert.equal(dialogs,previous);
  session = Symbol();
  wc.printToPDF = async () => {
    session = Symbol();
    return Buffer.from('%PDF-old-session');
  };
  assert.equal(await save(),false);
  // A stale picker must neither block a fresh session nor clear its busy flag.
  let finishOld, finishFresh;
  choice = new Promise(resolve => { finishOld = resolve; });
  const old = save();
  session = Symbol();
  choice = new Promise(resolve => { finishFresh = resolve; });
  const fresh = save();
  finishOld({filePath:pdf});
  assert.equal(await old,false);
  choice = {filePath:pdf};
  assert.equal(await save(),false);
  finishFresh({canceled:true});
  assert.equal(await fresh,null);
  const replaced = save();
  guest = new EventEmitter();
  assert.equal(await replaced,false);
  guest = wc;
  assert.equal(await fs.readFile(pdf,'utf8'),'original');
  assert.deepEqual(await fs.readdir(dir),['out.pdf']);
  wc.printToPDF = async settings => {
    assert.deepEqual(settings,opts);
    wc.emit('did-start-navigation',{isMainFrame:false});
    return Buffer.from('%PDF-verified');
  };
  assert.equal(await save('pdf',{pages:'1,3',margin:'24'}),true);
  assert.equal(await fs.readFile(pdf,'utf8'),'%PDF-verified');
  choice = {filePath:html};
  wc.savePage = async file => { await fs.writeFile(file,'partial'); unlocked = false; };
  assert.equal(await save('html'),false);
  unlocked = true;
  assert.deepEqual(await fs.readdir(dir),['out.pdf']);
  wc.savePage = async (file,type) => {
    assert.equal(type,'HTMLOnly');
    await fs.writeFile(file,'<p>page</p>');
  };
  assert.equal(await save('html'),true);
  assert.equal(await fs.readFile(html,'utf8'),'<p>page</p>');
  assert.equal(wc.listenerCount('did-start-navigation'),0);
  assert.deepEqual((await fs.readdir(dir)).sort(),['out.html','out.pdf']);
  const { mock } = require('node:test');
  const write = fs.writeFile.bind(fs);
  for (const [method,code] of [['writeFile','ENOSPC'],['rename','EACCES']]) {
    choice = {filePath:pdf};
    await write(pdf,'original');
    const fail = mock.method(fs,method,async file => {
      if (method === 'writeFile') await write(file,'partial');
      throw Object.assign(new Error(code),{code});
    });
    try {
      assert.equal(await save('pdf',{pages:'1,3',margin:'24'}),false);
      assert.equal(fail.mock.callCount(),1);
    } finally { fail.mock.restore(); }
    assert.equal(await fs.readFile(pdf,'utf8'),'original');
    assert.deepEqual((await fs.readdir(dir)).sort(),['out.html','out.pdf']);
    assert.equal(await save('pdf',{pages:'1,3',margin:'24'}),true);
    assert.equal(await fs.readFile(pdf,'utf8'),'%PDF-verified');
  }
  for (const format of ['pdf','html']) {
    choice = {filePath:path.join(dir,format === 'pdf' ? '資料 ١.PdF' : 'Résumé ٢.HtMl')};
    assert.equal(await save(format,{pages:'1,3',margin:'24'}),true);
    assert.equal(await fs.readFile(choice.filePath,'utf8'),format === 'pdf' ? '%PDF-verified' : '<p>page</p>');
  }
  assert.equal(wc.listenerCount('did-start-navigation'),0);
  if (process.argv[2]) {
    const browser = await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
    try {
      const page = await browser.newPage();
      await page.setContent('<style>p{break-after:page}</style><p>First</p><p>Second</p><p>Third</p>');
      const count = bytes => Buffer.from(bytes).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
      assert.equal(count(await page.pdf()),3);
      const margin = Object.fromEntries(Object.entries(opts.margins).map(([k,v]) => [k,v+'in']));
      assert.equal(count(await page.pdf({pageRanges:opts.pageRanges,margin})),2);
      if (process.argv.includes('--poppler')) await measurePDF(page,dir);
    } finally { await browser.close(); }
  }
}
(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'sultan-page-test-'));
  try { await run(dir); console.log('PASS page export'); }
  finally { await fs.rm(dir,{recursive:true,force:true}); }
})().catch(err => {console.error(err); process.exitCode = 1;});
