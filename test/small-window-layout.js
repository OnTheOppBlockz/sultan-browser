'use strict';
// Static checks run without dependencies. Pass a Chrome executable path for
// the optional real-CSS geometry fixture (requires repo's puppeteer-core).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.SMALL_WINDOW_ROOT || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const themes=read('styles-themes.css'), pages=read('styles-pages.css'), settings=read('settings-layout.js');
assert.match(themes,/html\[data-sidebar=right\] body:not\(\.plain\) \.gxmenu\s*\{[^}]*max-inline-size:\s*max\(0px, calc\(100vw \/ var\(--shell-scale\) - var\(--sidebar\) - 12px\)\)/);
assert.match(themes,/container:\s*settings-card\s*\/\s*inline-size/);
assert.match(themes,/@container settings-card \(width < 420px\)\s*\{\s*#modal-body.settings-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);[^}]*grid-template-rows:\s*auto auto minmax\(0, 1fr\)/);
assert.match(themes,/\.settings-layout \.settings-nav\s*\{[^}]*flex-direction:\s*row;[^}]*overflow:\s*auto hidden/);
assert.match(themes,/@container toolbar \(width < 700px\)\s*\{\s*body:not\(\.plain\) \.toolbar \.tools\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow:\s*auto hidden/);
assert.doesNotMatch(themes,/\.main \{[^}]*overflow-y: auto/); // that put a scroll bar beside every page in a low window
assert.match(pages,/40vw \/ var\(--shell-scale\)/);
assert.match(pages,/@container page-stage \(width < 440px\)\s*\{[^}]*\.webpanel\s*\{ max-width: 100%; \}/);
assert.match(pages,/\.stage\.wp-pinned \.views\s*\{\s*left:\s*0;\s*right:\s*0/);
assert.match(settings,/ArrowLeft: rtl \? next : prev, ArrowRight: rtl \? prev : next/);
console.log('PASS 10 source layout assertions.');
async function geometry(executablePath) {
  const puppeteer = require('puppeteer-core');
  const browser=await puppeteer.launch({executablePath,headless:true,pipe:true});
  const css=['styles.css','styles-panels.css','styles-dialogs.css','styles-features.css','styles-look.css','styles-themes.css','styles-pages.css','trace.css'].map(read).join('\n');
  const page=await browser.newPage();
  try {
    const buttons=Array.from({length:40},(_,i)=>'<button class="nav-btn" title="tool '+i+'">•</button>').join('');
    await page.setContent('<style>'+css+'</style><aside class="sidebar"></aside><div class="gxmenu"><button class="gm-item">Long translated menu item <kbd>Ctrl+Shift+S</kbd></button></div><main class="main"><header class="top"></header><div class="toolbar"><button class="nav-btn">‹</button><button class="nav-btn">›</button><div class="url-wrap"><input id="url"></div><div class="tools">'+buttons+'</div></div><div id="findbar">Find</div><div id="savebar">Save</div><div id="nagbar">Notice</div><div id="stage" class="stage wp-pinned"><div class="views"></div><section class="webpanel" style="width:420px"><div class="drawer-head"><h2>Panel</h2><div class="wp-actions"><button class="nav-btn">×</button></div></div><div class="wp-views"></div><div class="wp-resize"></div></section></div></main><div id="modal" hidden><div class="card"><div id="modal-body" class="settings-layout"><input class="settings-filter"><nav class="settings-nav">'+buttons+'</nav><div class="settings-results">Content</div></div></div></div>');
    for (const width of [512, 640, 1000]) for (const scale of [1,1.5]) for (const side of ['left','right']) {
      await page.setViewport({width,height:364});
      const result=await page.evaluate(({scale,side})=>{
        const doc=document.documentElement; doc.dataset.motion='off'; // the menu slides in: measure where it ends
        document.getAnimations().forEach(a=>a.finish());
        doc.style.setProperty('--shell-scale',String(scale));
        doc.dataset.sidebar=side; doc.dataset.rail='wide'; doc.dataset.density='roomy'; doc.dataset.shellTheme='trace';
        const $=s=>document.querySelector(s), rect=s=>$(s).getBoundingClientRect();
        const menu=rect('.gxmenu'), stage=rect('.stage'), views=rect('.views');
        const tools=$('.tools'), toolsStyle=getComputedStyle(tools);
        $('#modal').hidden=false;
        const card=$('#modal .card'), nav=$('.settings-nav');
        const logicalCard=parseFloat(getComputedStyle(card).width)-parseFloat(getComputedStyle(card).paddingLeft)-parseFloat(getComputedStyle(card).paddingRight);
        const output={menuLeft:menu.left,menuRight:menu.right,stageHeight:stage.height,stageWidth:stage.width,viewWidth:views.width,
          toolbarLogical:parseFloat(getComputedStyle($('.toolbar')).width),toolsWrap:toolsStyle.flexWrap,
          toolsScroll:tools.scrollWidth>=tools.clientWidth,logicalCard,navDirection:getComputedStyle(nav).flexDirection};
        $('#modal').hidden=true; return output;
      },{scale,side});
      assert(result.menuLeft>=-1 && result.menuRight<=width+1,JSON.stringify(result));
      assert(scale>1 || result.stageHeight>=60,JSON.stringify(result)); // (with forty buttons in the smallest window; at 150% the bars need it all)
      if(result.stageWidth<439) assert(Math.abs(result.viewWidth-result.stageWidth)<=1,JSON.stringify(result));
      if(result.toolbarLogical<680) assert.equal(result.toolsWrap,'wrap'); // (two rows that scroll)
      if(result.logicalCard<410) assert.equal(result.navDirection,'row');
    }
    console.log('PASS 12 viewport/scale/sidebar combinations in real CSS fixture.');
  } finally { await browser.close(); }
}
if (process.argv[2] || process.env.CHROME_PATH) geometry(process.argv[2]||process.env.CHROME_PATH).catch(e=>{console.error(e);process.exitCode=1;});
