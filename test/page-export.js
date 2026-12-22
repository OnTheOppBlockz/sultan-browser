// node test/page-export.js [Chromium path]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { install, pdfOptions } = require('../page-export');

async function run(dir) {
  assert(require('../package.json').build.files.includes('page-export.js'));
  const opts = pdfOptions({pages:'٣,1',margin:'24',landscape:true});
  assert.deepEqual(opts,{printBackground:true,pageRanges:'1,3',
    margins:{top:0.25,bottom:0.25,left:0.25,right:0.25}});
  assert.equal(pdfOptions({margin:'0'}).margins.top,0);
  assert.deepEqual(pdfOptions({}),{printBackground:true});
  const wc = new EventEmitter(), win = {}, shell = {};
  const pdf = path.join(dir,'out.pdf'), html = path.join(dir,'out.html');
  let unlocked = true, handler, dialogs = 0, choice = {canceled:true};
  let url = 'https://example.org/private?q=test';
  wc.getType = () => 'webview';
  wc.getURL = () => url;
  wc.isDestroyed = () => false;
  install({
    ipcMain:{handle(name,fn){assert.equal(name,'page:export');handler = fn;}},
    allowed:e => e === shell && unlocked, owner:() => win,
    tabContents:(_,id) => id === 1 ? wc : null,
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
  if (process.argv[2]) {
    const browser = await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
    try {
      const page = await browser.newPage();
      await page.setContent('<style>p{break-after:page}</style><p>First</p><p>Second</p><p>Third</p>');
      const count = bytes => Buffer.from(bytes).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
      assert.equal(count(await page.pdf()),3);
      const margin = Object.fromEntries(Object.entries(opts.margins).map(([k,v]) => [k,v+'in']));
      assert.equal(count(await page.pdf({pageRanges:opts.pageRanges,margin})),2);
    } finally { await browser.close(); }
  }
}
(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'sultan-page-test-'));
  try { await run(dir); console.log('PASS page export'); }
  finally { await fs.rm(dir,{recursive:true,force:true}); }
})().catch(err => {console.error(err); process.exitCode = 1;});
