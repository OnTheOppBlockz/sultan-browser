# Sequential Astra 4 synthetic sign-off

This command collects every result in a new directory and continues even if a suite fails. It runs only local synthetic tests from the checkout being assessed; no CI, merge, installer, profile or guest changes. Run on a reviewer-approved combined candidate containing #87/#99/#102/#105/#113/#114/#115 and the current base, not an arbitrary unreviewed amalgam. The refactor #96 and other agents' branches must be integrated by the coordinator. Missing test files, absent runtime, nonzero exits and timeouts are recorded as failures or blockers, never passes.

## Static / VM only

```powershell
node test/astra4-signoff.js "$env:TEMP\sultan-static-$(New-Guid)" --static-only
```

This mode checks syntax, settings, multilingual search/IME model, contrast/preview contracts, print VM and simulated export, visual comparator, sounds and catalogue completeness. It does not launch a browser or run the language generator. Run the existing language build separately if dictionaries changed.

## Full simulated Chromium pass

Use the installed Chrome/Chromium executable, the checkout's Puppeteer Core package, and an available axe-core installation. Keep evidence outside the checkout. The command can take several minutes; no concurrent browser tests are launched.

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
$axe = "C:\path\to\axe-core\axe.min.js"
node test/astra4-signoff.js "$env:TEMP\sultan-signoff-$(New-Guid)" "--chrome=$chrome" "--axe=$axe" --repeat=2
```

The matrix includes all languages/viewports supported by `visual-regression` on the candidate: 112 screenshots per pass before print views, 160 with the print views. Comparisons are exact RGBA, no tolerance. The output `report.json` lists pass/fail/missing/blocked, commands, elapsed time, commit and dirty state; individual `*.log` files preserve every suite's output. Stop review on any non-pass, investigate the log, fix and rerun into a new directory. Per-suite timeout: 20 minutes. `--static-only` is not a full pass. Native Windows Electron launch, guest zoom, actual Windows scaling, Narrator and physical inputs still require WINDOWS-CHECKLIST.md.

For the previously reported 2/112 site-dark repeat discrepancy, use the focused commands in VISUAL.md, then run the full repeat again. Do not mask the difference or overwrite accepted baselines.
