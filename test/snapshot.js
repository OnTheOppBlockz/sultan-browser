// node test/snapshot.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const { install } = require('../snapshot');

async function guards() {
  let handle, captures = 0;
  const shell = { mainFrame:{} };
  const event = { sender:shell, senderFrame:shell.mainFrame };
  const guest = { getURL: () => 'https://example.org/', getType: () => 'webview',
    isDestroyed: () => false, capturePage: async () => ({ isEmpty: () => false, toDataURL: () => 'tile' }) };
  // Exercise the real registration and host lookup with in-memory Electron objects.
  const source = require('./source')('main.js');
  const context = require('node:vm').createContext({
    require: name => { assert.equal(name,'./snapshot'); return { install }; },
    ipcMain:{ handle: (_, fn) => { handle = fn; } }, dialog:{}, nativeImage:{},
    mainWin:{ webContents:shell }, fromUI:e => e.sender === shell, webContents:{ fromId:id => id === 1 ? guest : null },
    mode:'real', vaultKey:true, bossActive:false,
  });
  require('node:vm').runInContext(source.slice(source.indexOf('const tabContents ='),source.indexOf("ipcMain.handle('page:find-ranges'")),context);
  const capture = guest.capturePage;
  guest.capturePage = () => { captures++; return capture(); };
  guest.hostWebContents = shell;
  const reject = async e => assert.equal(await handle(e,1,'tile'),null);
  await reject({ ...event, senderFrame:{} });
  await reject({ ...event, sender:{} });
  for (const [key,value] of [['mode','decoy'],['vaultKey',null],['bossActive',true]]) {
    const old = context[key];
    context[key] = value;
    await reject(event);
    context[key] = old;
  }
  guest.hostWebContents = {};
  await reject(event);
  guest.hostWebContents = shell;
  guest.getType = () => 'window';
  await reject(event);
  guest.getType = () => 'webview';
  assert.equal(captures,0);
  assert.equal(await handle(event, 2, 'tile'), null);
  assert.equal(await handle(event, 1, 'tile'), 'tile');
  assert.equal(await handle(event, 1, 'scroll', 'bad'), null);
  assert.equal(await handle(event, 1, 'save', new Uint8Array(20)), null);
  guest.getURL = () => 'file:///start.html';
  assert.equal(await handle(event, 1, 'tile'), null);
}

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  const uploads = [];
  page.on('request',req => { if (/^https?:/.test(req.url())) uploads.push(req.url()); });
  await page.evaluate(() => {
    window.exportsCount = 0;
    window.tileWidth = 200;
    current().view.getURL = () => 'https://example.org/';
    window.offset = 15;
    window.total = 250;
    window.sultan.snapshot = async (_, op, value) => {
      if (op === 'measure') return { width: 200, height: total >= 19999 ? 5000 : 100, total, y: offset };
      if (op === 'scroll') return (window.offset = value);
      if (op === 'save') { exportsCount++; window.saved = [...value.slice(0,4)]; return true; }
      const tile = el('canvas', { width: tileWidth, height: total >= 19999 ? 5000 : 100 });
      const ctx = tile.getContext('2d');
      ctx.fillStyle = 'rgb(' + offset + ',0,0)';
      ctx.fillRect(0,0,200,100);
      ctx.clearRect(15,0,20,100);
      return tile.toDataURL();
    };
    Object.defineProperty(navigator, 'clipboard', { value: { write: async items => {
      exportsCount++;
      window.copied = (await items[0].getType('image/png')).size;
    } } });
    testEvents.onHotkey('snapshot');
  });
  console.log('snapshot stage: full-page tile and annotations');
  const click = n => page.click('.shot-actions button:nth-child(' + n + ')');
  const area = '.shot-stage canvas';
  const info = () => page.$eval(area, c => [c.width,c.height,offset,c.getContext('2d').getImageData(0,c.height-1,1,1).data[0]]);
  // Every capture is copied at once; the small picture opens it for drawing
  const card = async () => { await page.waitForSelector('.shot-card'); await page.waitForSelector('.snapshot',{ hidden:true }); };
  const edit = async () => { await card(); await page.click('.shot-card'); await page.waitForSelector(area); };
  await page.waitForSelector('.snip canvas'); await click(4); await edit();
  assert.equal(await page.evaluate(() => exportsCount),1); await page.evaluate(() => { exportsCount = 0; copied = 0; });
  assert.deepEqual(await info(), [200,250,15,150]);
  const drag = async () => {
    const { x,y } = await (await page.$(area)).boundingBox();
    await page.mouse.move(x+5,y+5);
    await page.mouse.down();
    await page.mouse.move(x+75,y+45,{ steps:5 });
    await page.mouse.up();
  };
  const pixels = () => page.$eval(area, c => c.toDataURL());
  const before = await pixels();
  for (const n of [1,2]) {
    await click(n); await drag();
    assert.notEqual(await pixels(),before);
    await click(3); assert.equal(await pixels(),before);
  }
  await click(1); await drag();
  const pen = await pixels();
  await click(2); await drag();
  assert.notEqual(await pixels(),pen);
  await click(3); assert.equal(await pixels(),pen);
  await click(3); assert.equal(await pixels(),before);
  assert.equal(await page.evaluate(() => exportsCount),0);
  console.log('snapshot stage: clipboard and save');
  await click(4);
  await page.waitForFunction(() => window.copied > 0);
  assert.equal(await page.evaluate(() => window.saved), undefined);
  await click(5);
  await page.waitForSelector(area, { hidden:true });
  assert.deepEqual(await page.evaluate(() => saved), [137,80,78,71]);
  console.log('snapshot stage: crop, visible area and height caps');
  const snip = async () => {
    await page.evaluate(() => pageSnapshot.cancel());
    await page.click('#btn-snapshot'); await page.waitForSelector('.snip canvas');
  };
  // after the two shapes: 1 visible area, 2 full page
  const start = async n => { await snip(); await click(n + 2); await edit(); };
  await snip();
  const scale = await page.$eval(area, c => c.width / c.getBoundingClientRect().width);
  await page.keyboard.press('Escape');
  await page.waitForSelector(area, { hidden:true });
  assert.equal(await page.$('.shot-card'),null);
  await snip(); await drag(); await edit();
  assert(Math.abs((await info())[0] - 70*scale) <= 1);
  // the free shape: what lies around it stays see-through
  await snip(); await click(2);
  { const { x,y } = await (await page.$(area)).boundingBox(); await page.mouse.move(x+20,y+5); await page.mouse.down();
    for (const [a,b] of [[75,45],[20,85],[5,45]]) await page.mouse.move(x+a,y+b,{ steps:4 }); await page.mouse.up(); await edit(); }
  assert.deepEqual(await page.$eval(area, c => { const at = (x,y) => c.getContext('2d').getImageData(Math.floor(c.width*x),Math.floor(c.height*y),1,1).data[3]; return [at(.98,.02),at(.5,.5)]; }),[0,255]);
  await start(1);
  assert.deepEqual((await info()).slice(0,2),[200,100]);
  // keyboard: middle of the page, moved, resized, copied; Enter alone copies the visible area
  await snip();
  for (const key of ['ArrowDown','ArrowRight']) await page.keyboard.press(key);
  await page.keyboard.down('Shift'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowUp'); await page.keyboard.up('Shift');
  await page.keyboard.press('Enter'); await edit();
  assert.deepEqual((await info()).slice(0,2),[110,40]);
  await snip(); await page.keyboard.press('Enter'); await edit();
  assert.deepEqual((await info()).slice(0,2),[200,100]);
  // another tab in front: the small picture goes too
  await snip(); await click(3); await card();
  await page.evaluate(() => { const id = activeId; newTab(); activate(id); });
  assert.equal(await page.$('.shot-card'),null);
  await snip();
  const box = await (await page.$(area)).boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2); await page.mouse.down();
  await page.mouse.move(box.x+box.width+50,box.y+box.height+50); await page.mouse.up(); await edit();
  assert.deepEqual((await info()).slice(0,2),[100,50]);
  for (const h of [19999,20000,20001]) {
    await page.evaluate(h => { total = h; offset = 0; },h);
    await start(2);
    assert.deepEqual((await info()).slice(0,3),[200,Math.min(h,20000),0]);
    assert.equal(await page.evaluate(() => /Height limit/.test(toastEl.textContent)),h > 20000);
  }
  await page.evaluate(() => { tileWidth = 2001; total = 100; });
  await start(2);
  assert.equal((await info())[0],2000);

  // Use an independent Chrome/CDP connection for the guest fixture. Exposed
  // functions can otherwise re-enter a busy shell browser's CDP connection.
  console.log('snapshot stage: separate guest browser');
  const guestBrowser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true, protocolTimeout:60000 });
  try {
    const guest = await guestBrowser.newPage();
    await guest.setViewport({ width:200,height:100 });
    await guest.setContent('<style>body{margin:0;height:300px}header{position:sticky;top:0;background:red;height:10px}</style><header></header>');
    await page.exposeFunction('guestCapture', async (op,value) => {
      if (op === 'measure') return guest.evaluate(() => ({ y:scrollY,width:innerWidth,height:innerHeight,total:document.scrollingElement.scrollHeight }));
      if (op === 'scroll') return guest.evaluate(y => { scrollTo(0,y); return scrollY; },value);
      assert.equal(op,'tile');
      return 'data:image/png;base64,' + await guest.screenshot({encoding:'base64'});
    });
    await page.evaluate(() => { sultan.snapshot = (_,op,value) => guestCapture(op,value); });
    console.log('snapshot stage: real sticky header capture');
    for (const y of [0,135]) {
      await guest.evaluate(y => scrollTo(0,y),y);
      await start(2);
      assert.equal(await guest.evaluate(() => scrollY),y);
      assert.deepEqual(await page.$eval(area,c => {
        const data = c.getContext('2d').getImageData(0,0,1,c.height).data;
        const starts = [];
        for (let i=0; i<data.length; i+=4) {
          if (data[i] === 255 && !data[i+1] && (!i || data[i-3])) starts.push(i/4);
        }
        return starts;
      }),[0,100,200]);
    }
    console.log('snapshot stage: cancellation and late guest tile');
    await page.evaluate(() => {
      window.oldId = activeId;
      sultan.snapshot = async (_,op,value) => {
        if (op === 'tile') await new Promise(resolve => { window.resumeTile = resolve; });
        return guestCapture(op,value);
      };
    });
    await page.evaluate(() => { pageSnapshot.cancel(); exportsCount = 0; pageSnapshot.open('Full page'); });
    await page.waitForFunction(() => !!window.resumeTile);
    await page.evaluate(() => { newTab(); resumeTile(); });
    await guest.waitForFunction(() => scrollY === 135);
    await page.evaluate(() => activate(oldId));
    await page.evaluate(() => { window.resumeTile = null; });
    await page.evaluate(() => { pageSnapshot.open(); });
    await page.waitForFunction(() => !!window.resumeTile);
    await page.evaluate(() => resumeTile());
    await page.waitForSelector(area);
    await page.evaluate(() => pageSnapshot.cancel());
    assert.equal(await page.evaluate(() => exportsCount),0);
    assert.deepEqual(uploads,[]);
  } finally { await guestBrowser.close(); }
  assert.equal(await page.$('.snapshot'), null);
  assert.deepEqual(errors, []);
}
(async () => {
  await guards();
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true, protocolTimeout:60000 });
  try { await run(browser); console.log('PASS snapshot'); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
