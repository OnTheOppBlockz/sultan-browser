// Disposable Windows verification lane only; uses the existing real Electron smoke connection.
// No physical inputs or personal data; clipboard and native file dialog use synthetic fixtures on disposable CI only.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

module.exports = async function snapshotNativeSmoke(main, url, appPid) {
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

  // On the disposable Windows runner only, use UI Automation to operate the app's
  // own modal Save dialog, identified by its exact PID and native dialog class.
  // Never send global keystrokes or interact with other processes.
  if (process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true') {
    assert(Number.isSafeInteger(appPid) && appPid > 0);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-snapshot-save-'));
    const psQuote = value => "'" + value.replace(/'/g, "''") + "'";
    const operate = (filename, cancel) => {
      const script = [
        "$ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
        "$root=[System.Windows.Automation.AutomationElement]::RootElement",
        "$pidCond=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty," + appPid + ")",
        "$classCond=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ClassNameProperty,'#32770')",
        "$cond=[System.Windows.Automation.AndCondition]::new($pidCond,$classCond)",
        "$deadline=(Get-Date).AddSeconds(15); do {$dlg=$root.FindFirst([System.Windows.Automation.TreeScope]::Children,$cond); if ($null -eq $dlg) {$owned=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$pidCond); foreach ($w in $owned) {$dlg=$w.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$cond); if ($null -ne $dlg) {break}}}; if ($null -eq $dlg) {Start-Sleep -Milliseconds 100}} while ($null -eq $dlg -and (Get-Date) -lt $deadline)",
        "if ($null -eq $dlg) {$owned=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$pidCond); foreach ($w in $owned) { Write-Host ('App UIA top-level class: '+$w.Current.ClassName+' name: '+$w.Current.Name) }; Write-Host ('App main window handle: '+(Get-Process -Id " + appPid + ").MainWindowHandle); throw 'App-owned native Save dialog not found'}",
        "Write-Host ('Native dialog title: '+$dlg.Current.Name)",
        "if ($dlg.Current.Name -ne 'Save As') {throw 'Unexpected native dialog title'}",
        "$hwnd=[IntPtr]$dlg.Current.NativeWindowHandle; if ($hwnd -eq [IntPtr]::Zero) {throw 'No native window handle'}",
        "Add-Type -TypeDefinition " + psQuote("using System;\nusing System.Collections.Generic;\nusing System.Runtime.InteropServices;\nusing System.Text;\npublic static class SultanDialogTest {\n [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);\n [DllImport(\"user32.dll\")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);\n [DllImport(\"user32.dll\", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, string text);\n [DllImport(\"user32.dll\")] public static extern IntPtr GetDlgItem(IntPtr h, int id);\n [DllImport(\"user32.dll\")] public static extern int GetDlgCtrlID(IntPtr h);\n [DllImport(\"user32.dll\", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h,StringBuilder s,int n);\n public delegate bool EnumProc(IntPtr h,IntPtr p);\n [DllImport(\"user32.dll\")] public static extern bool EnumChildWindows(IntPtr h,EnumProc cb,IntPtr p);\n public static IntPtr FindFilename(IntPtr dlg) {\n  List<IntPtr> edits=new List<IntPtr>();\n  EnumChildWindows(dlg,delegate(IntPtr h,IntPtr p) {var s=new StringBuilder(128);GetClassName(h,s,128);if(s.ToString()==\"Edit\" && GetDlgCtrlID(h)==1001)edits.Add(h);return true;},IntPtr.Zero);\n  return edits.Count==1?edits[0]:IntPtr.Zero;\n }\n public static void Act(IntPtr dlg,uint expectedPid,string path,bool cancel) {\n  uint pid;GetWindowThreadProcessId(dlg,out pid);if(pid!=expectedPid)throw new Exception(\"Dialog PID mismatch\");\n  if(cancel) {if(!PostMessage(dlg,0x10,IntPtr.Zero,IntPtr.Zero))throw new Exception(\"WM_CLOSE failed\");return;}\n  var edit=FindFilename(dlg);var save=GetDlgItem(dlg,1);\n  if(edit==IntPtr.Zero||save==IntPtr.Zero)throw new Exception(\"Native filename or Save HWND not exposed\");\n  if(SendMessage(edit,0xC,IntPtr.Zero,path)==IntPtr.Zero)throw new Exception(\"WM_SETTEXT failed\");\n  if(!PostMessage(dlg,0x111,new IntPtr(1),save))throw new Exception(\"Save command failed\");\n }\n}"),
        "[SultanDialogTest]::Act($hwnd,[uint32]" + appPid + "," + psQuote(filename) + "," + (cancel ? '$true' : '$false') + ")"
      ].join('; ');
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', script], { timeout: 30000, stdio: 'inherit' });
    };
    try {
      const cancelled = path.join(scratch, 'cancelled.png');
      await main.click(actions + ':nth-child(5)');
      await new Promise(resolve => setTimeout(resolve,300));
      console.log('Save UI status before native dialog automation:', await main.$eval('.snapshot [role=status]', e => e.textContent));
      operate(cancelled, true);
      await new Promise(resolve => setTimeout(resolve, 600));
      assert.equal(fs.existsSync(cancelled), false, 'cancelled native Save writes no file');
      assert(await main.$(canvas), 'cancel keeps the editor open');
      console.log('PASS  native Windows snapshot Save dialog cancellation creates no file and keeps editor');

      const target = path.join(scratch, 'saved.png');
      const expected = await image();
      await main.click(actions + ':nth-child(5)');
      operate(target, false);
      await wait('.snapshot', { hidden: true });
      const bytes = fs.readFileSync(target);
      assert.equal(bytes.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(bytes.readUInt32BE(16), expected.w);
      assert.equal(bytes.readUInt32BE(20), expected.h);
      const decoded = await main.evaluate(png => new Promise((resolve,reject) => {
        const img = new Image(); img.onload = () => {
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          c.getContext('2d').drawImage(img, 0, 0); resolve(c.toDataURL()); };
        img.onerror = reject; img.src = png;
      }), 'data:image/png;base64,' + bytes.toString('base64'));
      assert.equal(decoded, expected.png, 'saved native PNG decodes to the exact synthetic canvas');
      console.log('PASS  native Windows snapshot Save PNG dimensions and decoded raster', expected.w, expected.h);
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  } else console.log('SKIP native Save dialog: disposable Windows Actions runner only');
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
