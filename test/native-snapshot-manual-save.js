'use strict';
// Manual, real Windows Save As gate. No nativeImage/dialog double, no UI automation
// of the OS dialog, no file creation/re-encoding by the test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);

function requireInteractiveWindows(platform = process.platform, input = process.stdin, output = process.stdout) {
  assert.equal(platform, 'win32', 'Manual Save As requires a real interactive Windows desktop');
  assert.ok(input.isTTY && output.isTTY, 'Manual Save As requires an interactive terminal; do not enable in unattended CI');
}

function inspectPng(bytes, width, height) {
  assert.ok(Buffer.isBuffer(bytes), 'read the actual destination file');
  assert.ok(bytes.length >= 33 && bytes.length <= 1024 * 1024, 'expected a small complete PNG');
  assert.deepEqual(bytes.subarray(0,8), SIGNATURE, 'PNG signature');
  assert.equal(bytes.readUInt32BE(8), 13, 'IHDR length');
  assert.equal(bytes.toString('ascii',12,16), 'IHDR', 'IHDR must be first');
  assert.equal(bytes.readUInt32BE(16), width, 'PNG width');
  assert.equal(bytes.readUInt32BE(20), height, 'PNG height');
  return bytes.toString('base64');
}

// Executed in the actual Chromium/Electron renderer; decoding a corrupt PNG must reject.
async function decodeCropPng(base64) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + base64;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return { width:c.width, height:c.height, pixels:Array.from(ctx.getImageData(0,0,c.width,c.height).data) };
}

function assertCropMatches(decoded, crop) {
  assert.equal(decoded.width, crop.width, 'decoded PNG width');
  assert.equal(decoded.height, crop.height, 'decoded PNG height');
  assert.equal(decoded.pixels.length, crop.width * crop.height * 4, 'decoded RGBA length');
  assert.deepEqual(decoded.pixels, crop.pixels, 'every decoded destination PNG component equals the native crop');
}

async function editorState(main) {
  return main.evaluate(() => {
    const dlg = document.querySelector('.snapshot[open]');
    if (!dlg) return { open:false };
    const buttons = [...dlg.querySelectorAll('button')];
    const find = name => buttons.find(b => b.textContent === T(name));
    const save = find('Save'), copy = find('Copy'), close = find('Close');
    return {
      open:true, hasSave:!!save, hasCopy:!!copy,
      saveDisabled:save?.disabled, copyDisabled:copy?.disabled,
      saveFocused:document.activeElement===save, closeFocused:document.activeElement===close,
      failed:dlg.querySelector('[role=status]')?.textContent===T('Snapshot failed')
    };
  });
}

async function startNativeSave(main) {
  const before = await editorState(main);
  assert.ok(before.open && before.hasSave && before.hasCopy && !before.saveDisabled && !before.copyDisabled,
    'snapshot must be in ready edit state');
  await main.bringToFront();
  await main.evaluate(() => {
    const save = [...document.querySelectorAll('.snapshot[open] .shot-actions button')]
      .find(b => b.textContent === T('Save'));
    if (!save || save.disabled) throw Error('Save unavailable');
    save.focus();
  });
  assert.equal((await editorState(main)).saveFocused, true, 'Save focus before keyboard activation');
  await main.keyboard.press('Enter');
}

function assertAbsent(file) {
  assert.throws(() => fs.lstatSync(file), { code:'ENOENT' }, 'test destination must not already exist');
}

async function verifyDestination(target, crop, decode) {
  const info = fs.lstatSync(target);
  assert.ok(info.isFile() && !info.isSymbolicLink(), 'native Save must create the exact regular file');
  assert.ok(info.size >= 33 && info.size <= 1024*1024, 'native PNG size within fixture bound');
  const bytes = fs.readFileSync(target);
  const base64 = inspectPng(bytes, crop.width, crop.height);
  const decoded = await decode(base64);
  assertCropMatches(decoded, crop);
  return {
    target, bytes:bytes.length, sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
    width:decoded.width, height:decoded.height, pixels:decoded.width*decoded.height
  };
}

async function runManualSave(main, crop, waitFor) {
  requireInteractiveWindows();
  const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-real-save-'));
  const target = path.join(evidence, 'native crop.png');
  console.log('MANUAL SAVE EVIDENCE DIRECTORY ' + evidence);
  assertAbsent(target);

  // Wait for observed disabled export controls before the operator acts. The
  // native dialog itself is handled by the real operator, never by the CDP test.
  console.log('CANCEL STEP: wait until CANCEL READY, then paste this path into the native File name field but click Cancel, not Save:');
  console.log(target);
  await startNativeSave(main);
  await waitFor(async () => {
    const s = await editorState(main);
    return s.open && s.saveDisabled && s.copyDisabled && s.closeFocused;
  }, 'cancel step native Save pending', 15000);
  console.log('CANCEL READY — paste the exact path and click Cancel now: ' + target);
  await waitFor(async () => {
    const s = await editorState(main);
    return s.open && s.hasSave && s.hasCopy && !s.saveDisabled && !s.copyDisabled && s.saveFocused && !s.failed;
  }, 'operator cancellation and editor focus recovery', 180000);
  assertAbsent(target);
  console.log('PASS cancellation: original editor recovered and target absent');

  console.log('POSITIVE STEP: wait until SAVE READY, then paste this exact absolute path into the native File name field and click Save:');
  console.log(target);
  await startNativeSave(main);
  await waitFor(async () => {
    const s = await editorState(main);
    return s.open && s.saveDisabled && s.copyDisabled && s.closeFocused;
  }, 'positive step native Save pending', 15000);
  console.log('SAVE READY — save to ' + target);
  await waitFor(async () => !(await editorState(main)).open, 'operator accepted native Save and editor closed', 180000);
  // The actual handler awaits fs.writeFile before returning true and closing the editor.
  // Never create a substitute output, retry to pass, or accept a stale/other filename.
  const result = await verifyDestination(target, crop, base64 => main.evaluate(decodeCropPng, base64));
  console.log('PASS actual native Save As destination PNG ' + JSON.stringify(result));
  // Keep the genuine file for owner review. The parent fixture removes only its disposable profile.
  return result;
}

module.exports = { requireInteractiveWindows, inspectPng, decodeCropPng, assertCropMatches, verifyDestination, runManualSave };
