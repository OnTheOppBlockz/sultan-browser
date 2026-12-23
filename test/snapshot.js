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
  const source = require('node:fs').readFileSync(path.resolve(__dirname,'../main.js'),'utf8');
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
      if (op === 'measure') return { height: total >= 19999 ? 5000 : 100, total, y: offset };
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
  await page.bringToFront(); console.log('SNAPSHOT initial shell foreground',await page.evaluate(()=>[document.visibilityState,document.hasFocus()]));
  await page.waitForSelector('.shot-actions button', { visible:true });
  const click = n => page.click('.shot-actions button:nth-child(' + n + ')');
  const area = '.shot-stage canvas';
  const info = () => page.$eval(area, c => [c.width,c.height,offset,c.getContext('2d').getImageData(0,c.height-1,1,1).data[0]]);
  await click(3);
  await page.waitForSelector(area);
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
  await click(4);
  await page.waitForFunction(() => window.copied > 0);
  assert.equal(await page.evaluate(() => window.saved), undefined);
  await click(5);
  await page.waitForSelector(area, { hidden:true });
  assert.deepEqual(await page.evaluate(() => saved), [137,80,78,71]);
  await page.click('#btn-snapshot'); await click(2);
  await page.waitForSelector(area); await drag();
  assert.deepEqual((await info()).slice(0,2), [70,40]);
  await page.keyboard.press('Escape');
  await page.waitForSelector(area, { hidden:true });
  await page.click('#btn-snapshot'); await click(1);
  await page.waitForSelector(area);
  assert.deepEqual((await info()).slice(0,2),[200,100]);
  const start = async n => {
    await page.bringToFront(); console.log('SNAPSHOT shell foreground',n,await page.evaluate(()=>[document.visibilityState,document.hasFocus()]));
    await page.evaluate(() => pageSnapshot.cancel());
    await page.click('#btn-snapshot'); await click(n);
  };
  await start(2); await page.waitForSelector(area);
  const box = await (await page.$(area)).boundingBox();
  await page.mouse.move(box.x+10,box.y+10); await page.mouse.down();
  await page.mouse.move(900,700); await page.mouse.up();
  assert.deepEqual((await info()).slice(0,2),[190,90]);
  for (const h of [19999,20000,20001]) {
    await page.evaluate(h => { total = h; offset = 0; },h);
    await start(3); await page.waitForSelector(area);
    assert.deepEqual((await info()).slice(0,3),[200,Math.min(h,20000),0]);
    assert.equal(await page.$eval('.snapshot strong',n => /Height limit/.test(n.textContent)),h > 20000);
  }
  await page.evaluate(() => { tileWidth = 2001; total = 100; });
  await start(3); await page.waitForSelector(area);
  assert.equal((await info())[0],2000);

  const guest = await browser.newPage();
  await guest.setViewport({ width:200,height:100 });
  await guest.setContent('<style>body{margin:0;height:300px}header{position:sticky;top:0;background:red;height:10px}</style><header></header>');
  await page.exposeFunction('guestCapture', async (op,value) => {
    if (op === 'measure') return guest.evaluate(() => ({ y:scrollY,height:innerHeight,total:document.scrollingElement.scrollHeight }));
    if (op === 'scroll') return guest.evaluate(y => { scrollTo(0,y); return scrollY; },value);
    assert.equal(op,'tile');
    console.log('SNAPSHOT tile before',await guest.evaluate(()=>[document.visibilityState,document.hasFocus(),scrollY]));
    await guest.bringToFront();
    try {
      console.log('SNAPSHOT tile foreground',await guest.evaluate(()=>[document.visibilityState,document.hasFocus(),scrollY]));
      const png=await guest.screenshot({encoding:'base64'});
      console.log('SNAPSHOT tile captured',png.length);
      return 'data:image/png;base64,' + png;
    } finally { await page.bringToFront(); console.log('SNAPSHOT shell restored',await page.evaluate(()=>[document.visibilityState,document.hasFocus()])); }
  });
  await page.evaluate(() => { sultan.snapshot = (_,op,value) => guestCapture(op,value); });
  for (const y of [0,135]) {
    await guest.evaluate(y => scrollTo(0,y),y);
    await start(3); await page.waitForSelector(area);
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
  await page.evaluate(() => {
    window.oldId = activeId;
    sultan.snapshot = async (_,op,value) => {
      if (op === 'tile') await new Promise(resolve => { window.resumeTile = resolve; });
      return guestCapture(op,value);
    };
  });
  await start(3);
  await page.waitForFunction(() => !!window.resumeTile);
  await page.evaluate(() => { newTab(); resumeTile(); });
  console.log('SNAPSHOT cancel restore before',await guest.evaluate(()=>[document.visibilityState,scrollY]));
  await guest.waitForFunction(() => scrollY === 135,{polling:50});
  console.log('SNAPSHOT cancel restore after',await guest.evaluate(()=>[document.visibilityState,scrollY]));
  await page.evaluate(() => activate(oldId));
  await page.evaluate(() => { window.resumeTile = null; });
  await start(1);
  await page.waitForFunction(() => !!window.resumeTile);
  await page.evaluate(() => resumeTile());
  await page.waitForSelector(area);
  await page.evaluate(() => pageSnapshot.cancel());
  assert.equal(await page.evaluate(() => exportsCount),2);
  assert.deepEqual(uploads,[]);
  await guest.close();
  assert.equal(await page.$('.snapshot'), null);
  assert.deepEqual(errors, []);
}
(async () => {
  await guards();
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try { await run(browser); console.log('PASS snapshot'); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
