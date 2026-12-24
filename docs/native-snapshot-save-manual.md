# Native snapshot Save As — interactive Windows gate

Astra 7 / Crosswalk j0s8ho. Verification only; **do not merge this branch or treat it as release sign-off**. This follows the exact packaged native crop verification [#267](https://github.com/OnTheOppBlockz/sultan-browser/pull/267) at `8828650bac4def692892f125d1f021cbfa407731`, on product candidate [#265](https://github.com/OnTheOppBlockz/sultan-browser/pull/265) at `74e376161f1dddb2bcf5b91372899d5501515c3f`. The latter includes the pointer/capture/export/retry stack. Prior [#176](https://github.com/OnTheOppBlockz/sultan-browser/pull/176) backend contract verifies positive file writes with injected dialog/nativeImage, not positive selection in the real Save As UI. The older native dialog automation opened/cancelled the dialog but did not produce the chosen PNG; that red result is not waived.

## Run on a real Windows desktop

Use this verification checkout, or an exact unpacked build of the product candidate. Close existing Sultan windows first (do not run against a live user profile). Run from the repository root in an interactive Windows PowerShell terminal. The test starts its own localhost fixture, disposable password-locked profile and loopback debugger. It does not use or change the installed app's user data. Never enable the manual mode in CI, or on an unattended runner. Run source and packaged separately; the packaged executable must be the exact candidate (record its hash and provenance). Do not invoke release or publish scripts.

```powershell
node --test test/native-snapshot-manual-save-check.js
$env:SULTAN_MANUAL_SNAPSHOT_SAVE = '1'
Remove-Item Env:SULTAN_SMOKE_EXE -ErrorAction SilentlyContinue
node test/native-snapshot-keyboard.js
```

1. The fixture checks actual guest capture, keyboard crop, invalid state and focus before opening Save. Wait for **CANCEL READY**. Paste the printed absolute path (includes a space) into the Windows file name field, then click **Cancel**. Do not select a different path.
2. Wait for **SAVE READY**. Paste that same path into the second actual Windows Save As dialog and click **Save**. There is no overwrite prompt expected because the target must not exist. Each operator step is bounded to three minutes; do not retry an unexpectedly red step until logs have been preserved and reviewed.
3. The test must print `PASS actual native Save As destination PNG` with the exact path, byte count, SHA-256, 16×12 dimensions and 192 pixels. It requires the editor to close, a newly saved exact regular file, PNG signature/IHDR, real Electron decoding, and equality of all 768 RGBA components with the captured native crop. It never writes/replaces the PNG itself and will reject a missing or wrong-name output, a symlink, invalid image or any pixel mismatch.
4. Save the terminal transcript and original PNG from the printed evidence directory. Keep both red and green evidence. A failed/missing output is **not** a pass. Physical touch/pen remains a separate gate.

For the exact unpacked build, set the executable path explicitly and repeat steps 1–4:

```powershell
$env:SULTAN_SMOKE_EXE = 'C:\absolute\candidate\dist\win-unpacked\Sultan.exe'
Get-FileHash $env:SULTAN_SMOKE_EXE -Algorithm SHA256
node test/native-snapshot-keyboard.js
Remove-Item Env:SULTAN_MANUAL_SNAPSHOT_SAVE -ErrorAction SilentlyContinue
Remove-Item Env:SULTAN_SMOKE_EXE -ErrorAction SilentlyContinue
```

When the manual flag is absent, the original #267 keyboard-crop/Escape route and its original PASS marker remain unchanged. The manual path has a different marker, so it cannot impersonate the default automated gate. The manual path itself must be run on Windows by an operator; local model/evidence-check passes do not certify its native UI behavior.
