// Disposable Windows verification lane only; uses the existing real Electron smoke connection.
// No native file dialogs, physical inputs or personal data; clipboard uses a synthetic fixture on disposable CI only.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const snapshotNativeRetry = require('./snapshot-native-retry');

module.exports = async function snapshotNativeSmoke(main, url) {
  const canvas = '.shot-stage canvas';
  const actions = '.snapshot .shot-actions button';
  const wait = (selector, options = {}) => main.waitForSelector(selector, { timeout: 20000, ...options });
  const guest = script => main.evaluate(script => current().view.executeJavaScript(script), script);
  const close = async () => {
    await main.evaluate(() => pageSnapshot.cancel());
    await wait('.snapshot', { hidden: true });
  };
  const open = async n => {
    await main.evaluate(() => HOTKEYS.snapshot());
    await wait(actions, { visible: true });
    await main.evaluate(n => document.querySelectorAll('.snapshot .shot-actions button')[n - 1].click(), n);
  };
  const image = () => main.$eval(canvas, c => ({
    w: c.width, h: c.height, png: c.toDataURL(), alpha: c.getContext('2d').getImageData(0,0,1,1).data[3]
  }));
  await main.evaluate(u => current().view.loadURL(u).catch(() => {}), url);
  await main.waitForFunction(async () => {
    try { return await current().view.executeJavaScript('document.title==="Snapshot fixture" && document.readyState==="complete"'); }
    catch { return false; }
  }, { timeout: 15000 });
  await guest('scrollTo(0,135)');
  assert.equal(await guest('scrollY'), 135);
  await open(1); await wait(canvas);
  const base = await image();
  assert(base.w > 0 && base.h > 0 && base.png.startsWith('data:image/png;base64,') && base.alpha > 0);
  console.log('PASS  native snapshot visible capture has real canvas dimensions', base.w, base.h);
  // Real browser mouse events and pointer capture via CDP, not physical hardware.
  const box = await (await main.$(canvas)).boundingBox();
  assert(box && box.width > 40 && box.height > 40);
  await main.$eval(canvas, c => c.addEventListener('pointerdown', e => { window.__astra7Pointer = e.pointerId; }, { once: true }));
  await main.mouse.move(box.x + 10, box.y + 10); await main.mouse.down();
  await main.mouse.move(box.x + 30, box.y + 30, { steps: 4 });
  try {
    assert.notEqual((await image()).png, base.png, 'incomplete ink is visible');
    await main.$eval(canvas, c => {
      if (!c.hasPointerCapture(window.__astra7Pointer)) throw Error('pointer capture not established');
      c.releasePointerCapture(window.__astra7Pointer);
    });
    await main.mouse.move(box.x + 35, box.y + 35);
  } finally { await main.mouse.up(); }
  assert.equal((await image()).png, base.png, 'lost capture discards incomplete ink');
  assert.equal(await main.$eval(actions + ':nth-child(3)', b => b.disabled), true);
  console.log('PASS  real Electron renderer pointer capture loss discards ink');
  // Normal completed stroke remains undoable after implicit capture release.
  await main.mouse.move(box.x + 10, box.y + 10); await main.mouse.down();
  await main.mouse.move(box.x + 35, box.y + 35, { steps: 4 }); await main.mouse.up();
  assert.notEqual((await image()).png, base.png);
  await main.click(actions + ':nth-child(3)');
  assert.equal((await image()).png, base.png);
  console.log('PASS  real Electron renderer completed annotation and undo');

  // Never read or overwrite a person's clipboard. This runs only on the disposable
  // Windows Actions runner and seeds a known synthetic value first.
  if (process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true') {
    const ps = command => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command',
      "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; " + command],
      { encoding: 'utf8', timeout: 15000 }).trim();
    ps("[System.Windows.Forms.Clipboard]::SetText('SULTAN_SNAPSHOT_SYNTHETIC_CLIPBOARD_TEST')");
    const pixel = await main.$eval(canvas, c => {
      const p = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
      return { w: c.width, h: c.height, rgb: Array.from(p).slice(0, 3) };
    });
    try {
      await main.click(actions + ':nth-child(4)');
      await main.waitForFunction(() => document.querySelector('.snapshot [role=status]')?.textContent === T('Copied'), { timeout: 10000 });
      const nativeImage = JSON.parse(ps("$im=[System.Windows.Forms.Clipboard]::GetImage(); if ($null -eq $im) { throw 'No clipboard image' }; try { $p=$im.GetPixel([math]::Floor($im.Width/2),[math]::Floor($im.Height/2)); @{w=$im.Width;h=$im.Height;rgb=@($p.R,$p.G,$p.B)} | ConvertTo-Json -Compress } finally { $im.Dispose() }"));
      assert.deepEqual(nativeImage, pixel, 'native clipboard bitmap matches real synthetic snapshot dimensions and center RGB');
      console.log('PASS  native Windows clipboard synthetic screenshot dimensions and center RGB', pixel.w, pixel.h);
    } finally { ps("[System.Windows.Forms.Clipboard]::Clear()"); }
  } else console.log('SKIP native clipboard: disposable Windows Actions runner only');
  await close();
  await snapshotNativeRetry(main, { w: base.w, h: base.h });
  // Real keyboard-only coordinate selection; real canvas pixels from the local fixture.
  await open(2); await wait(canvas);
  const fields = '.snapshot .shot-coordinate input';
  await wait(fields, { visible: true });
  assert.equal(await main.evaluate(() => document.activeElement === document.querySelector('.shot-coordinate input')), true);
  const originalPixel = await main.$eval(canvas, c => Array.from(c.getContext('2d').getImageData(30,45,1,1).data));
  for (const [i,value] of ['10','20','50','70'].entries()) {
    await main.focus('.snapshot .shot-coordinate:nth-child(' + (i+1) + ') input');
    await main.keyboard.down('Control');
    try { await main.keyboard.press('a'); } finally { await main.keyboard.up('Control'); }
    await main.keyboard.type(value);
  }
  assert.deepEqual(await main.evaluate(() => Array.from(document.querySelectorAll('.snapshot .shot-coordinate input'), input => input.value)), ['10','20','50','70']);
  await main.focus(actions);
  await main.keyboard.press('Enter');
  await main.waitForFunction(() => {
    const c = document.querySelector('.shot-stage canvas');
    return c?.width === 40 && c?.height === 50 && document.activeElement?.textContent === T('Pen');
  }, { timeout: 10000 });
  assert.deepEqual(await main.$eval(canvas, c => Array.from(c.getContext('2d').getImageData(20,25,1,1).data)), originalPixel);
  console.log('PASS  real Electron keyboard coordinate crop has exact dimensions, pixels and editor focus');
  await close();


  await open(3); await wait(canvas);
  const full = await image();
  assert(full.h > base.h, 'full capture taller than viewport capture');
  assert.equal(await guest('scrollY'), 135, 'full capture restores actual guest scroll');
  console.log('PASS  native full-page capture and scroll restore', full.w, full.h);
  await close();

  // A long local page gives the capture several real tiles; cancel while it is scrolling.
  await open(3);
  await main.waitForFunction(async () => {
    if (document.querySelector('.shot-stage canvas')) return false;
    try { return await current().view.executeJavaScript('scrollY') !== 135; } catch { return false; }
  }, { timeout: 15000, polling: 20 });
  await close();
  await open(1); await wait(canvas);
  assert.equal(await guest('scrollY'), 135, 'reopened capture waits for prior real guest restoration');
  const reopened = await image();
  assert.equal(reopened.w, base.w);
  assert.equal(reopened.h, base.h);
  console.log('PASS  native cancel and immediate reopen restore scroll before visible capture');
  await close();

  // Real same-URL guest navigation; the VM regressions cover exact pending-IPC ordering.
  for (const cancelFirst of [false, true]) {
    await guest('history.scrollRestoration="manual"; scrollTo(0,135); window.__astra7OldDocument=true');
    await open(3);
    await main.waitForFunction(async () => {
      if (document.querySelector('.shot-stage canvas')) return false;
      try { return await current().view.executeJavaScript('scrollY') !== 135; } catch { return false; }
    }, { timeout: 15000, polling: 20 });
    if (cancelFirst) await close();
    await main.evaluate(u => current().view.loadURL(u), url);
    await main.waitForFunction(async () => {
      try { return await current().view.executeJavaScript('document.readyState==="complete" && !window.__astra7OldDocument'); }
      catch { return false; }
    }, { timeout: 15000 });
    await wait('.snapshot', { hidden: true });
    await open(1); await wait(canvas);
    assert.equal(await guest('scrollY'), 0, 'replacement same-URL document must remain at initial scroll');
    assert.equal((await image()).w, base.w);
    console.log('PASS  native same-URL navigation ' + (cancelFirst ? 'after cancel' : 'during capture') + ' leaves replacement scroll intact');
    await close();
  }
};
