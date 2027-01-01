'use strict';
// Static contract runs everywhere; optional Chromium fixture: node test/long-text-350.js /path/to/Chrome
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const css=read('styles-themes.css'),menu=read('ui-menu.js'),settings=read('settings-layout.js'),panels=read('ui-panels.js');
assert.match(menu,/textContent: label, dir: 'auto'.*textContent: keys \|\| '', dir: 'ltr'/);
assert.match(settings,/type: 'button', textContent: T\(label\), dir: 'auto'/);
assert.match(panels,/modalTitle.dir = 'auto'/);
assert.match(css,/\.gm-item > span \{[^}]*min-inline-size: 0;[^}]*overflow-wrap: anywhere/);
assert.match(css,/\.settings-layout \.settings-nav \{\s*max-block-size: calc\(27vh \/ var\(--shell-scale, 1\)\); overflow: auto/);
assert.match(css,/\.settings-results \.row > :is\(\.field,select\) \{[^}]*width: 100%; max-width: 100%; min-width: 0/);
assert.match(css,/\.ask-buttons,\.page-dialog-actions,\.toolbar-actions,\.bm-actions\) \{ flex-wrap: wrap/);
console.log('PASS source contracts: menu direction/width, bounded settings navigation, wrapping dialog actions');
const fixtures={
  de:'Datenschutzgrundverordnungseinstellung Wiederherstellungseinstellungen',
  ru:'Конфиденциальностьпользовательскихданных НастройкиВосстановления',
  fi:'Yksityisyydensuojausasetusjärjestelmä Palautusasetuskokonaisuus',
  ar:'إعداداتالخصوصيةوالحمايةوالاسترجاع حفظ البيانات واستعادة الإعدادات',
  ja:'プライバシー保護設定とブラウザ設定復元機能の詳細オプション',
};
async function run(chrome){
  const puppeteer=require('puppeteer-core');
  const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--disable-gpu']});
  try{
    const page=await browser.newPage();await page.setViewport({width:500,height:700});
    const styles=[...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>read(m[1])).join('\n');
    for(const [lang,label] of Object.entries(fixtures)){
      for(const look of ['dark','light','trace','trace light']){
        // Production style order; synthetic foreign text and existing control classes.
        await page.setContent('<!doctype html><html lang="'+lang+'" data-shell-theme="'+look+'" data-motion="off"><head><style>'+styles+'</style></head><body><aside class="gxmenu" id="gxmenu"><button class="gm-item"><span dir="auto"></span><kbd dir="ltr">Ctrl+Shift+X</kbd></button><div class="gm-vrow"><button class="gm-vbtn" dir="auto"></button></div></aside><div id="modal" hidden><div class="card"><div class="card-head"><h2 id="modal-title" dir="auto"></h2><button id="modal-close">×</button></div><div id="modal-body" class="settings-layout"><input class="settings-filter field"><nav class="settings-nav"><button dir="auto"></button><button dir="auto"></button></nav><div class="settings-results"><section><div class="row"><label class="label" dir="auto"></label><select class="field"><option>Option</option></select></div><div class="ask-buttons"><button class="btn" dir="auto"></button><button class="btn" dir="auto"></button></div></section></div></div></div></div></body></html>');
        await page.evaluate(label=>{
          document.documentElement.style.setProperty('--shell-scale','1.5');
          for(const node of document.querySelectorAll('.gm-item span,.gm-vbtn,#modal-title,.settings-nav button,.settings-results .label,.ask-buttons button'))node.textContent=label;
        },label);
        const menuResult=await page.evaluate(()=>{
          const m=document.querySelector('#gxmenu'),span=m.querySelector('span'),kbd=m.querySelector('kbd');
          const overflow=[m,...m.querySelectorAll('button,span,kbd')].some(e=>e.scrollWidth>e.clientWidth+2);
          return {overflow,dir:getComputedStyle(span).direction,hintDir:getComputedStyle(kbd).direction,inside:m.getBoundingClientRect().right<=innerWidth+1};
        });
        assert(!menuResult.overflow&&menuResult.inside,lang+' '+look+' menu fits');
        assert.equal(menuResult.dir,lang==='ar'?'rtl':'ltr');assert.equal(menuResult.hintDir,'ltr');
        await page.evaluate(()=>{document.querySelector('#gxmenu').hidden=true;document.querySelector('#modal').hidden=false;});
        const card=await page.evaluate(()=>{
          const modal=document.querySelector('#modal .card'),nav=document.querySelector('.settings-nav'),results=document.querySelector('.settings-results');
          const rect=modal.getBoundingClientRect(),a=results.querySelector('.ask-buttons').children;
          const ar=a[0].getBoundingClientRect(),br=a[1].getBoundingClientRect();
          return {cardFit:rect.left>=-1&&rect.right<=innerWidth+1,resultsVisible:results.clientHeight>0,
            overflow:[modal,results,...results.querySelectorAll('.label,.btn,.row,.ask-buttons')].some(e=>e.scrollWidth>e.clientWidth+2),
            overlap:ar.left<br.right&&ar.right>br.left&&ar.top<br.bottom&&ar.bottom>br.top,navDir:getComputedStyle(nav.querySelector('button')).direction};
        });
        assert(card.cardFit&&card.resultsVisible&&!card.overflow&&!card.overlap,lang+' '+look+' dialog fits: '+JSON.stringify(card));
        assert.equal(card.navDir,lang==='ar'?'rtl':'ltr');
        console.log('PASS fixture '+lang+' '+look+' 500px / 150%');
      }
    }
  }finally{await browser.close();}
}
if(process.argv[2])run(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;});
else console.log('NOT RUN Chromium fixture: supply executable path to verify geometry.');
