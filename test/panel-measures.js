'use strict';
// Source contract: actual rendering at each density/scale still requires Chromium.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const panels=read('styles-panels.css'),pages=read('styles-pages.css'),look=read('styles-look.css'),themes=read('styles-themes.css');
const checks=[
 [panels,/--panel-control-height:\s*34px/],
 [panels,/\.row\s*\{[^}]*padding:\s*var\(--row-gap, 11px\) 0/],
 [panels,/\.btn\s*\{[^}]*min-height:\s*var\(--panel-control-height\)/],
 [panels,/\.btn\.small\s*\{[^}]*min-height:\s*0/],
 [panels,/\.field, select\s*\{[^}]*height:\s*var\(--panel-control-height\)/],
 [panels,/\.saved-tabs-actions > \.btn\s*\{[^}]*min-height:\s*var\(--panel-control-height\)/],
 [panels,/#saved-tabs \.fav > \.btn\s*\{[^}]*min-height:\s*var\(--panel-control-height\)/],
 [pages,/#print-form \.field\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*var\(--panel-control-height\)/],
 [pages,/\.ask-buttons\s*\{[^}]*gap:\s*var\(--panel-control-gap\)/],
 [look,/:root\[data-density=compact\]\s*\{[^}]*--row-gap:\s*7px/],
 [look,/:root\[data-density=roomy\]\s*\{[^}]*--row-gap:\s*15px/],
 [themes,/@container settings-card \(width < 420px\)/],
 [panels,/\.btn\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere/],
];
for(const [source,re] of checks)assert.match(source,re);
console.log('PASS '+checks.length+' shared-measure source assertions; native rendering not measured');
