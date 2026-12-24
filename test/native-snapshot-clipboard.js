'use strict';
// Windows hosted-CI only: use a disposable OS clipboard, never a user's desktop.
// No navigator.clipboard/ClipboardItem/PNG encoder interception.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');

const SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);
function assertDisposableRunner(platform=process.platform, env=process.env) {
  assert.ok(platform==='win32' && env.GITHUB_ACTIONS==='true' &&
    env.RUNNER_ENVIRONMENT==='github-hosted' && env.SULTAN_TEST_NATIVE_CLIPBOARD==='1',
    'Native clipboard tests require an explicitly opted-in GitHub-hosted Windows runner');
}
function validatedPng(encoded) {
  const bytes=Buffer.from(encoded,'base64');
  assert.ok(bytes.length>=24 && bytes.subarray(0,8).equals(SIGNATURE),'OS clipboard image encoded as PNG');
  return bytes;
}
function assertBitmap(expected, actual) {
  assert.ok(Number.isInteger(expected.width)&&expected.width>0&&Number.isInteger(expected.height)&&expected.height>0);
  assert.match(expected.hash,/^[a-f0-9]{64}$/);
  assert.deepEqual(actual,expected,'Windows clipboard bitmap dimensions and all RGBA bytes equal actual snapshot canvas');
}
function invokeClipboard(action, marker='') {
  assertDisposableRunner();
  const scripts={
    seed:`
      [System.Windows.Forms.Clipboard]::SetText($env:SULTAN_CLIPBOARD_MARKER)
      if ([System.Windows.Forms.Clipboard]::GetText() -cne $env:SULTAN_CLIPBOARD_MARKER) { throw 'Fixture marker did not reach OS clipboard' }
      if ([System.Windows.Forms.Clipboard]::ContainsImage()) { throw 'Old image remains' }
      [Console]::Write('SEEDED')`,
    read:`
      if (-not [System.Windows.Forms.Clipboard]::ContainsImage()) { [Console]::Write('NO_IMAGE'); return }
      $image=[System.Windows.Forms.Clipboard]::GetImage()
      if ($null -eq $image) { [Console]::Write('NO_IMAGE'); return }
      $memory=New-Object System.IO.MemoryStream
      try {
        $image.Save($memory,[System.Drawing.Imaging.ImageFormat]::Png)
        [Console]::Write([Convert]::ToBase64String($memory.ToArray()))
      } finally { $memory.Dispose(); $image.Dispose() }`,
    clear:`[System.Windows.Forms.Clipboard]::Clear(); [Console]::Write('CLEARED')`
  };
  assert.ok(Object.hasOwn(scripts,action));
  const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing;"+scripts[action];
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{
    env:{...process.env,SULTAN_CLIPBOARD_MARKER:marker},
    encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:16*1024*1024
  }).trim();
}
async function canvasBitmap(main) {
  return main.evaluate(async()=>{
    const canvas=document.querySelector('.snapshot[open] .shot-stage canvas');
    if(!canvas)throw Error('Missing actual editor canvas');
    const rgba=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const digest=await crypto.subtle.digest('SHA-256',rgba);
    return {width:canvas.width,height:canvas.height,hash:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
  });
}
async function windowsCopy(main,waitFor,label) {
  assertDisposableRunner();
  const expected=await canvasBitmap(main);
  const marker='sultan-test-copy-'+randomUUID();
  assert.equal(invokeClipboard('seed',marker),'SEEDED');
  try {
    await main.bringToFront();
    await main.evaluate(()=>{
      const button=[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Copy'));
      if(!button||button.disabled)throw Error('Actual Copy button unavailable');
      button.focus();
      window.__astra7ClipboardClick=null;
      document.addEventListener('click',e=>{
        window.__astra7ClipboardClick={trusted:e.isTrusted,correct:e.target===button};
      },{capture:true,once:true});
    });
    assert.equal(await main.evaluate(()=>document.activeElement.textContent===T('Copy')),true);
    await main.keyboard.press('Enter');
    assert.deepEqual(await main.evaluate(()=>window.__astra7ClipboardClick),{trusted:true,correct:true},'trusted keyboard activation of actual Copy button');
    await waitFor(()=>main.evaluate(()=>{
      const dlg=document.querySelector('.snapshot[open]');
      const buttons=[...dlg.querySelectorAll('.shot-actions button')];
      const copy=buttons.find(b=>b.textContent===T('Copy'));
      const save=buttons.find(b=>b.textContent===T('Save'));
      return dlg.querySelector('[role=status]')?.textContent===T('Copied')&&copy&&!copy.disabled&&save&&!save.disabled&&document.activeElement===copy;
    }),'actual Copy status, enabled controls and restored keyboard focus',20000);
    const png=await waitFor(()=>{
      const result=invokeClipboard('read');
      return result==='NO_IMAGE'?null:validatedPng(result);
    },'Windows clipboard image readback',25000);
    const actual=await main.evaluate(async base64=>{
      const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();
      const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;
      const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
      const rgba=ctx.getImageData(0,0,c.width,c.height).data;
      const digest=await crypto.subtle.digest('SHA-256',rgba);
      return {width:c.width,height:c.height,hash:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
    },png.toString('base64'));
    assertBitmap(expected,actual);
    assertBitmap(expected,await canvasBitmap(main));
    console.log('PASS Windows OS clipboard '+label+' '+JSON.stringify(actual));
    return actual;
  } finally { assert.equal(invokeClipboard('clear'),'CLEARED'); }
}
module.exports={assertDisposableRunner,validatedPng,assertBitmap,windowsCopy};
