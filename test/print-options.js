// node test/print-options.js <Chromium path> [--all-languages]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { options } = require('../print-options');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root,'main.js'),'utf8');
assert(require('../package.json').build.files.includes('print-options.js'));
assert.deepEqual(options({ pages:' ', silent:true, deviceName:'test' }),{ silent:false, printBackground:true });
for (const pages of ['0','2-1','1,','-2','1.2','2--3','10000','1-3-7','1,,2',1,null,'1'.repeat(257)]) {
  assert.equal(options({ pages }),null);
}
assert.equal(options({ margin:'-1' }),null);
assert.deepEqual(options({ pages:'8, 3-5,1, 4–6, 8' }).pageRanges,
  [{from:0,to:0},{from:2,to:5},{from:7,to:7}]);
assert.deepEqual(options({ pages:'٣،۱-۲，４' }).pageRanges,[{from:0,to:3}]);
assert.deepEqual(options({margin:'0'}).margins,{marginType:'none'});

function ipc() {
  let handler;
  const calls = [], notices = [];
  const shell = { mainFrame:{} };
  const event = { sender:shell, senderFrame:shell.mainFrame };
  const guest = { hostWebContents:shell, isDestroyed:() => false, getType:() => 'webview',
    print:(opts,done) => { calls.push(opts); done(false,'Print job canceled'); } };
  const sandbox = { require:require('node:module').createRequire(path.join(root,'main.js')), ipcMain:{handle:(_,fn) => {handler = fn;}}, mainWin:{webContents:shell},
    fromUI:e => e.sender === shell, webContents:{fromId:id => id === 4 ? guest : null},
    bossActive:false, notify:msg => notices.push(msg) };
  const lookup = source.slice(source.indexOf('const tabContents ='),source.indexOf("require('./snapshot').install"));
  const at = source.indexOf("ipcMain.handle('page:print'");
  vm.runInNewContext(lookup + source.slice(at,source.indexOf('\n});',at)+4),sandbox);
  for (const arg of [null, [], {pages:'4-2'}, {margin:'bad'}]) assert.equal(handler(event,4,arg),false);
  assert.equal(handler({...event,senderFrame:{}},4),false);
  assert.equal(handler(event,'4'),false);
  guest.hostWebContents = {};
  assert.equal(handler(event,4),false);
  guest.hostWebContents = shell;
  sandbox.bossActive = true;
  assert.equal(handler(event,4),false);
  sandbox.bossActive = false;
  assert.equal(calls.length,0);
  assert.equal(handler(event,4,{ pages:'2-4', margin:'48', silent:true }),true);
  assert.deepEqual(calls,[{silent:false, printBackground:true, pageRanges:[{from:1,to:3}],
    margins:{marginType:'custom',top:48,right:48,bottom:48,left:48}}]);
  assert.deepEqual(notices,[]);
  guest.print = () => { throw Error('printer unavailable'); };
  assert.equal(handler(event,4),false);
}
ipc();

async function run(browser, lang) {
  const page = await browser.newPage();
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  const T = makeTranslator(dict);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.setViewport({ width:860, height:520 });
  await page.evaluateOnNewDocument(installUIStubs,lang,dict,LANGUAGES);
  await page.goto(pathToFileURL(path.join(root,'index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.evaluate(() => {
    window.jobs = [];
    window.sultan.print = async (...args) => { jobs.push(args); return true; };
    testEvents.onHotkey('print');
  });
  assert.equal(await page.evaluate(() => document.activeElement.id),'print-pages');
  assert.equal(await page.$eval('#print-pages', n => n.ariaLabel), T('Pages'));
  assert.equal(await page.$eval('#print-margin', n => n.labels[0].firstChild.textContent), T('Margins'));
  assert(await page.$eval('#modal .card', n => n.scrollWidth <= n.clientWidth));
  await page.keyboard.type('5-2');
  assert(await page.$eval('#modal form [type=submit]', n => n.disabled));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => jobs.length),0);
  await page.click('#crest');
  await page.$$eval('#gxmenu button', buttons => buttons.find(b => b.querySelector('kbd')?.textContent === 'Ctrl+P').click());
  await page.type('#print-pages','1,3-5');
  await page.select('#print-margin','24');
  await page.click('#modal form [type=submit]');
  assert.deepEqual(await page.evaluate(() => jobs),[[1,{pages:'1,3-5',margin:'24'}]]);
  // Localized decimal input is accepted even if the shell language differs.
  await page.evaluate(() => testEvents.onHotkey('print'));
  await page.$eval('#print-pages', n => {
    n.value='३-१'; n.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert(await page.$eval('#print-submit',n=>n.disabled));
  await page.$eval('#print-pages', n => {
    n.value='१-३,๕'; n.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert(await page.$eval('#print-submit',n=>!n.disabled));
  await page.click('#print-submit');
  assert.deepEqual(await page.evaluate(()=>jobs.at(-1)),[1,{pages:'१-३,๕',margin:'default'}]);
  await page.evaluate(() => {
    testEvents.onHotkey('print');
    current().view.dispatchEvent(Object.assign(new Event('did-start-navigation'),{isMainFrame:true}));
  });
  assert.equal(await page.$('#print-pages'),null);
  assert.equal(await page.$('#save-html'),null);
  await page.evaluate(() => {
    current().view.getURL = () => 'https://example.org/';
    window.exportsSent = [];
    window.sultan.exportPage = async (...args) => { exportsSent.push(args); return null; };
    testEvents.onHotkey('print');
  });
  await page.type('#print-pages','2-1');
  assert(await page.$eval('#save-pdf', b => b.disabled));
  assert(await page.$eval('#modal .card', n => n.scrollWidth <= n.clientWidth));
  await page.click('#save-html');
  await page.evaluate(() => testEvents.onHotkey('print'));
  await page.type('#print-pages','3');
  await page.select('#print-margin','48');
  await page.click('#save-pdf');
  assert.deepEqual(await page.evaluate(() => exportsSent),[[1,'html',{}],[1,'pdf',{pages:'3',margin:'48'}]]);
  // A subframe history change does not close the dialog; a top-frame one does.
  await page.focus('#url');
  await page.evaluate(() => {
    testEvents.onHotkey('print');
    current().view.dispatchEvent(Object.assign(new Event('did-navigate-in-page'),{isMainFrame:false}));
  });
  assert(await page.$('#print-pages'));
  await page.evaluate(() => {
    current().view.dispatchEvent(Object.assign(new Event('did-navigate-in-page'),{isMainFrame:true}));
  });
  assert.equal(await page.$('#print-pages'),null);
  assert.equal(await page.evaluate(() => document.activeElement.id),'url');
  // Normal failures remain visible; a pending print response cannot surface
  // a toast while the boss screen is active. The IPC here is a stub.
  await page.evaluate(() => {
    window.sultan.print = () => new Promise(resolve => { window.finishPrint = resolve; });
    document.getElementById('toast').replaceChildren();
    testEvents.onHotkey('print');
  });
  await page.click('#print-submit');
  await page.evaluate(() => finishPrint(false));
  await page.waitForFunction(() => !!document.getElementById('toast').textContent);
  await page.evaluate(() => {
    document.getElementById('toast').replaceChildren();
    testEvents.onHotkey('print');
  });
  await page.click('#print-submit');
  await page.evaluate(async () => {
    bossOn = true;
    try { finishPrint(false); await Promise.resolve(); await Promise.resolve(); }
    finally { bossOn = false; }
  });
  assert.equal(await page.$eval('#toast', e => e.textContent),'');
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',lang);
}
if (process.argv[2]) (async () => {
  const browser = await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
  try {
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US','de','ar']) await run(browser,lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
