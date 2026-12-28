'use strict';
// Source regression only; native rendering uses native-layout-342.js.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const theme=read('styles-themes.css'), panels=read('styles-panels.css'), dialogs=read('styles-dialogs.css'), pages=read('styles-pages.css');
assert.match(theme,/@container toolbar \(width < 700px\)[\s\S]*flex-wrap: wrap; overflow: auto; overflow-x: hidden/);
assert.match(theme,/@container toolbar \(width < 350px\)[\s\S]*url-wrap \{ flex-basis: min\(120px, 100%\); min-inline-size: min\(120px, 100%\); \}/);
assert.match(theme,/settings-nav \{\s*display: grid; grid-template-columns: repeat\(auto-fit/);
assert.match(theme,/max-block-size: 7em; overflow-y: auto; overflow-x: hidden/);
assert.match(theme,/#findbar \{ flex-wrap: wrap; \}/);
assert.match(panels,/@container narrow-panel \(width < 330px\)/);
assert.match(dialogs,/\.login-row .who :is\(b,small,code\) \{ white-space: normal; overflow-wrap: anywhere; \}/);
assert.match(dialogs,/@media \(forced-colors: active\)[\s\S]*outline: 2px solid Highlight !important/);
assert.match(pages,/100vw \/ var\(--shell-scale\) \/ 3 - var\(--sidebar\)/);
assert.match(theme,/\.url-wrap:dir\(rtl\) \.url-lock \{ left: auto; right: 4px; \}/);
assert.match(theme,/\.url-wrap:dir\(rtl\):has\(\.url-frame > \.url-act:not\(\[hidden\]\)\) #url \{ padding-left: 40px; \}/);
console.log('11 source assertions passed; native geometry and screen-reader output still required.');
