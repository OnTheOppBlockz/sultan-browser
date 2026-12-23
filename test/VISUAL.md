# Reviewing Sultan Browser visual changes

Use a local Chromium executable and the project's installed puppeteer-core dependency. Run from the repository root in PowerShell. Use the same computer, font set and browser build on both sides. Each command creates a new directory. Keep evidence outside the checkout.

## Check the tool

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
$work = Join-Path $env:TEMP "sultan-visual-$(New-Guid)"
New-Item -ItemType Directory -Path $work | Out-Null
node test/visual-matrix-node.js
node test/visual-matrix-check.js "$chrome"
node test/visual-matrix.js "$chrome" "$work\trial" --quick --repeat=2
Start-Process "$work\trial\repeat-2\index.html"
```

The Node-only check requires no Chromium or Puppeteer installation. It covers byte-identical image comparisons, missing PNGs, malformed metadata, environment drift and gallery classification. The browser check generates tiny local PNGs in a disposable directory. Expect a single changed pixel out of four, a resize and two missing files, followed by PASS. It also checks the fixed clock, clean comparisons, metadata drift and repeat classification. Quick mode runs 14 English views in an 860 × 520 viewport at DPR 1.25. A clean repeat should report zero differences. Run sequentially if a busy machine causes navigation timeouts.

## Compare a change

Run the first command on the accepted revision. Keep the same shell and run the second on the candidate revision with the same runner. Both checkouts need this version of the tool.

```powershell
node test/visual-matrix.js "$chrome" "$work\reference"
node test/visual-matrix.js "$chrome" "$work\candidate" "$work\reference" --repeat=2
Start-Process "$work\candidate\index.html"
Start-Process "$work\candidate\repeat-2\index.html"
```

Each full pass captures 160 images (20 views per language and viewport). The views run in en-US, de, ar and he at 860 × 520 with DPR 1.25 and 1100 × 760 with DPR 1. The Settings and site information fixtures also exercise light and dark themes and 125% shell scale. Six print views cover valid and invalid web exports and local print-only pages in both themes. An older 112-image baseline will report new print views; review the six variants before accepting a new full baseline. Use the same mode for every run. The older byte comparison remains available with `node test/visual-regression.js "$chrome" "$work\legacy"`. Its output has a different file layout.

Run `node test/print-accessibility.js` for the renderer state test across 55 languages, and `node test/print-accessibility.js "$chrome"` for keyboard focus, error recovery, forced-colour emulation and a 430 × 260 CSS-pixel viewport at DPR 2 (200% reflow proxy). This does not replace Windows display scaling, native printing or Narrator.

The first capture writes PNGs and metadata.json. A comparison also writes report.json, a local index.html and copies of reference images in previous/. Open a thumbnail for full resolution. The gallery puts differences first. The JSON reports the number and percentage of differing RGBA pixels and the largest per-channel difference from 0 to 255, and inclusive pixel-space bounds for every nonzero difference. Size changes show both dimensions. If pixels match but view metadata is missing or different, the view is classified as a metadata difference, rather than a match. The gallery also reports the number of validation issues, including environment drift. There is no tolerance threshold. Repeats from 2 through 10 compare each fresh capture with the first candidate pass. Any difference, missing file, comparison failure or metadata mismatch makes the command exit nonzero.

## Focus an unstable view

A full repeat on Linux Chromium 138 reported two changed pixels each in en-US and he, wide `site-dark` views (maximum channel delta 1). The tool correctly failed; this is not yet a reproducible root cause. To isolate the case without hiding any pixel differences:

```powershell
node test/visual-matrix.js "$chrome" "$work\site-repeat" --case=en-US-1100x760-1 --case=he-1100x760-1 --view=site-dark --repeat=3
```

This runs the existing view interactions but saves only the two requested screenshots per pass. Use the same focused options for baseline/candidate comparisons and use a separate output directory from a full pass. `--case` may be repeated, `--view` selects one exact view name, and `--quick` cannot be combined with `--case`. A misspelled or absent view fails. The gallery and JSON give exact inclusive pixel coordinates; compare these against the address bar and other nearby elements to distinguish a rendering issue from content/layout changes. No tolerance, retry-to-pass, or pixels excluded.

## Investigate a failure

- For a missing baseline directory or metadata, verify the path and regenerate the reference on the accepted revision. A single missing PNG is named in the report. Check for new or removed views before updating the reference.
- Compare metadata before accepting a new image. The fixture fixes the clock at noon UTC on 15 June 2026, suppresses CSS animations and transitions, waits for fonts and paint frames, and checks for remaining animations. Loaded web fonts, system text widths, browser, OS, viewport and shell scale help distinguish host differences. Font metrics cannot identify every fallback font.
- If a repeat reports an unstable view, rerun with `--repeat=3` in a fresh directory. Check time-dependent data, focus, font loading and layout before approving an updated baseline. Record the first affected file and the two revisions.
- All pages are offline synthetic fixtures with simulated Electron APIs. Keep real profiles, private pages and native captures out of these directories. Check Windows launch, Narrator, forced colors, OS scaling and real input separately using WINDOWS-CHECKLIST.md.
