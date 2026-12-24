'use strict';
// Node tests for the fail-closed manual evidence gate; no OS dialog is mocked as a pass.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { test } = require('node:test');
const { requireInteractiveWindows, inspectPng, assertCropMatches, verifyDestination } =
  require('./native-snapshot-manual-save');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGO4oGDwXyx8zX8AETgEOBr6MFoAAAAASUVORK5CYII=', 'base64');
const crop = {width:2,height:1,pixels:[208,32,48,255,22,87,172,255]};
const tty = {isTTY:true};
const decode = async encoded => { assert.equal(encoded,png.toString('base64')); return crop; };
function target(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native save check '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'native crop.png');
}
test('manual mode requires Windows and both interactive terminal streams', () => {
  assert.throws(()=>requireInteractiveWindows('linux',tty,tty), /Windows/);
  assert.throws(()=>requireInteractiveWindows('win32',{},tty), /terminal/);
  assert.throws(()=>requireInteractiveWindows('win32',tty,{}), /terminal/);
  assert.doesNotThrow(()=>requireInteractiveWindows('win32',tty,tty));
});
test('genuine PNG header, exact dimensions and complete RGBA are required', () => {
  assert.equal(inspectPng(png,2,1),png.toString('base64'));
  for(const candidate of [Buffer.alloc(10),Buffer.alloc(40),Buffer.alloc(1024*1024+1)])
    assert.throws(()=>inspectPng(candidate,2,1));
  assert.throws(()=>inspectPng(png,3,1), /width/);
  assert.throws(()=>inspectPng(png,2,2), /height/);
  const tampered = Buffer.from(png); tampered.writeUInt32BE(12,8);
  assert.throws(()=>inspectPng(tampered,2,1), /IHDR length/);
  const wrongType = Buffer.from(png); wrongType.write('IDAT',12);
  assert.throws(()=>inspectPng(wrongType,2,1), /IHDR must be first/);
});
test('every RGBA component, including alpha, is compared', () => {
  assert.doesNotThrow(()=>assertCropMatches(crop,crop));
  assert.throws(()=>assertCropMatches({...crop,pixels:crop.pixels.slice(0,-1)},crop), /RGBA length/);
  for (let i=0;i<crop.pixels.length;i++) {
    const pixels=crop.pixels.slice(); pixels[i]^=1;
    assert.throws(()=>assertCropMatches({...crop,pixels},crop), /every decoded/);
  }
  assert.throws(()=>assertCropMatches({...crop,width:1},crop), /width/);
});
test('missing exact output is a failure, even when a different PNG is present', async t => {
  const file=target(t);
  fs.writeFileSync(path.join(path.dirname(file),'other.png'),png);
  await assert.rejects(verifyDestination(file,crop,decode), {code:'ENOENT'});
  assert.equal(fs.existsSync(file),false);
});
test('directory and oversized destination rejected before decode', async t => {
  const file=target(t);
  const noDecode=()=>assert.fail('invalid file must not reach decoder');
  fs.mkdirSync(file);
  await assert.rejects(verifyDestination(file,crop,noDecode), /regular file/);
  fs.rmdirSync(file);
  fs.writeFileSync(file,Buffer.alloc(1024*1024+1));
  await assert.rejects(verifyDestination(file,crop,noDecode), /size within/);
});
test('valid exact destination is read without modification and reports its hash', async t => {
  const file=target(t);
  fs.writeFileSync(file,png);
  const result=await verifyDestination(file,crop,decode);
  assert.deepEqual(result,{target:file,bytes:png.length,sha256:crypto.createHash('sha256').update(png).digest('hex'),width:2,height:1,pixels:2});
  assert.deepEqual(fs.readFileSync(file),png);
});
test('decoder rejection or one-channel mismatch is a failed gate', async t => {
  const file=target(t);
  fs.writeFileSync(file,png);
  await assert.rejects(verifyDestination(file,crop,async()=>{throw Error('PNG decode failed');}), /decode failed/);
  await assert.rejects(verifyDestination(file,crop,async()=>({...crop,pixels:[209,...crop.pixels.slice(1)]})), /every decoded/);
  assert.deepEqual(fs.readFileSync(file),png);
});
test('symbolic link is not accepted as a real destination', async t => {
  const file=target(t), original=path.join(path.dirname(file),'other.png');
  fs.writeFileSync(original,png);
  try { fs.symlinkSync(original,file); }
  catch(err) {
    if (process.platform==='win32' && (err.code==='EPERM' || err.code==='EACCES')) {
      t.skip('Windows symlink creation requires permission');
      return;
    }
    throw err;
  }
  await assert.rejects(verifyDestination(file,crop,()=>assert.fail('link must not reach decoder')), /regular file/);
  assert.deepEqual(fs.readFileSync(original),png);
});
