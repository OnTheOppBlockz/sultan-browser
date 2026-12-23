// Disposable Windows verification lane only; uses the existing real Electron smoke connection.
// No native file dialogs, clipboard export, physical inputs or personal data.
const assert = require('node:assert/strict');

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
