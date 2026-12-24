// node test/local-qr.js <Chromium path> <path to test-only @zxing/library> [path to test-only qrcode]
// Decoder and optional reference encoder are independent test tools, never shipped with Sultan.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const QR = require('../local-qr');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.resolve(__dirname, '..');

function decoder(z, pixels, width) {
  const hints = new Map([[z.DecodeHintType.PURE_BARCODE, true]]);
  return new z.QRCodeReader().decode(new z.BinaryBitmap(new z.HybridBinarizer(
    new z.RGBLuminanceSource(Uint8ClampedArray.from(pixels), width, width))), hints).getText();
}
function raster(modules, scale = 4) {
  const width = (modules.length + 8) * scale, pixels = new Uint8ClampedArray(width * width).fill(255);
  modules.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let dy = 0; dy < scale; dy++) {
      const start = ((y+4)*scale+dy)*width+(x+4)*scale;
      pixels.fill(0, start, start + scale);
    }
  }));
  return {pixels, width};
}
function verifyEncoder(z, reference) {
  const capacity = [17,32,53,78,106,134,154,192,230,271,321,367,425,458,520,586,644,718,792,
    858,929,1003,1091,1171,1273,1367,1465,1528,1628,1732,1840,1952,2068,2188,2303,2431,2563,2699,2809,2953];
  for (let v = 1; v <= 40; v++) {
    // At every transition, one more byte than the preceding version fits.
    const text = 'x'.repeat(v === 1 ? 1 : capacity[v-2]+1);
    const modules = QR.encode(text);
    assert.equal(modules.length, 17+4*v, 'version ' + v);
    assert(modules.every(row => row.every(x => x === 0 || x === 1)));
    const {pixels,width} = raster(modules);
    assert.equal(decoder(z,pixels,width), text, 'decode version ' + v);
    if (reference) {
      // Independently computed matrix must match one of the eight legal masks.
      assert(Array.from({length:8},(_,mask) => reference.create([{data:text,mode:'byte'}],
        {version:v,errorCorrectionLevel:'L',maskPattern:mask})).some(sym =>
        modules.every((row,y) => row.every((cell,x) => cell === sym.modules.get(y,x)))),
      'reference matrix version ' + v);
    }
  }
  for (const text of ['https://example.test/日本語?café=🌊','https://example.test/a?x=1&z=2#fragment','a'.repeat(2953)]) {
    const m=QR.encode(text),{pixels,width}=raster(m);
    assert.equal(decoder(z,pixels,width),text);
  }
  for (const bad of ['',null,12,'x'.repeat(2954),'🌊'.repeat(800)]) assert.equal(QR.encode(bad),null);
  for (const lang of CODES) {
    const dict = lang === 'en-US' ? {} : require('../i18n/'+lang+'.json');
    if (!lang.startsWith('en-')) assert(dict['QR code'],lang);
    assert(makeTranslator(dict)('QR code').trim());
  }
  assert(require('../package.json').build.files.includes('local-qr.js'));
  console.log('PASS  all 40 versions decoded, Unicode, length bounds, 55 locale labels, packaging' + (reference?', independent matrix match':''));
}
async function shell(browser,z) {
  const {session,sample} = require('./performance');
  await sample(browser,root,session(2),async page=>{
    const requests=[];
    page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    const url='https://example.test/a?data=%E6%97%A5%E6%9C%AC&n=2#fragment';
    await page.evaluate(url=>{
      current().view.src=url; urlEl.value='private unfinished search';
      window.qrClipboardWrites=0;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{qrClipboardWrites++;}}});
    },url);
    assert.equal(await page.$('#page-qr'),null);
    await page.click('#crest');
    assert.equal(await page.$('#page-qr'),null);
    await page.evaluate(()=>[...gxMenu.querySelectorAll('button')].find(b=>b.textContent.trim()==='QR code').click());
    const result=await page.evaluate(()=>{
      const c=document.getElementById('page-qr'), raw=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return {url:c.nextElementSibling.textContent,width:c.width,pixels:Array.from(raw.filter((_,i)=>i%4===0)),
        focused:document.activeElement.id,label:c.getAttribute('aria-label')};
    });
    assert.equal(result.url,url); assert.equal(result.focused,'modal-close'); assert.equal(result.label,'QR code');
    assert.equal(decoder(z,result.pixels,result.width),url);
    await page.keyboard.press('Escape');
    assert.equal(await page.$('#page-qr'),null);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'crest');
    await page.evaluate(()=>testEvents.onHotkey('palette'));
    await page.waitForSelector('.palette input'); await page.type('.palette input','QR code'); await page.keyboard.press('Enter');
    await page.waitForSelector('#page-qr');
    await page.evaluate(()=>{
      const e=new Event('did-start-navigation');Object.defineProperty(e,'isMainFrame',{value:true});
      current().view.dispatchEvent(e);
    });
    assert.equal(await page.$('#page-qr'),null);
    await page.evaluate(()=>{showPageQR();activate(tabs.find(t=>t.id!==activeId).id);});
    assert.equal(await page.$('#page-qr'),null);
    await page.evaluate(()=>{current().view.src='https://example.test/';showPageQR();closeTab(activeId);});
    assert.equal(await page.$('#page-qr'),null);
    const blocked=await page.evaluate(()=>{
      const view=current().view;
      const hidden=[];
      for(const value of [START_PAGE,'about:blank','file:///local','data:text/plain,x','https://user:pass@example.test/','https://example.test/'+'x'.repeat(3000)]){
        view.src=value;showPageQR();hidden.push(!document.getElementById('page-qr'));
      }
      view.src='https://example.test/';bossOn=true;showPageQR();hidden.push(!document.getElementById('page-qr'));bossOn=false;
      mode='decoy';showPageQR();hidden.push(!document.getElementById('page-qr'));mode='real';
      return {hidden,writes:qrClipboardWrites};
    });
    assert(blocked.hidden.every(Boolean));assert.equal(blocked.writes,0);assert.deepEqual(requests,[]);
  });
  console.log('PASS  explicit menu and palette, exact committed URL, zero network/clipboard writes, dismissal, restricted pages, accessible label and focus');
}
if(require.main===module)(async()=>{
  if(!process.argv[2]||!process.argv[3])throw Error('Provide Chromium and an independent test-only ZXing library path.');
  const z=require(path.resolve(process.argv[3]));
  verifyEncoder(z,process.argv[4]&&require(path.resolve(process.argv[4])));
  const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
  try{await shell(browser,z);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
