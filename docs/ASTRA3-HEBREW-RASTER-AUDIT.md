# Hebrew site-dark two-pixel instability — diagnostic only

Status: **original red remains open**. Do not merge this diagnostic branch or change the strict comparator. #135 (HeadlessChrome 138, synthetic Linux) reported 159/160 with bounds x262–297 / y66–71. Separate disable-partial-raster diagnostic reported 160/160, but nine first-pass images differed between configurations. #156 (Chromium 158) independently reported the same bounds; default Windows #214 on #208 reported 160/160, which is not the same environment or candidate. #234 default Windows print differences are a separate issue.

## Independent read-only pixel audit

Decoded both original #156 PNGs from `docs/ASTRA6-P156-SITE-REPEAT-PNG-2026-12-23.json` on evidence pin 3b44a749633989ca921172b345d8c3fff001eb62. SHA-256 verified before decoding:
- d39bf220d91a67706f2bba86acbbd5e54d5801a14ab451e5299767e0117831e9
- 07768f521288453088a1138f2f8c3d75a1873eea3908b0eb602090b108fb8c9c

Both 1100×760, identical recorded font/clock/scale/viewport metadata. Exactly two RGBA changes:
| x,y | pass 1 | pass 2 |
|---|---|---|
| 262,66 | 31,21,30,255 | 30,20,29,255 |
| 297,71 | 28,24,36,255 | 29,24,36,255 |

Both are on the top-left address/site-control edge, not the Hebrew page text or print dialog. Nearby dark toolbar pixels vary by one channel level even within a single frame; the changes are consistent with coverage/blending at a composited edge. Relevant #156 source is `styles.css` blob 945be7914a75d1b6ad502e9982dd4a5afda2086a: address frame and input clip paths, rounded site button (lines 222–243), toolbar radial gradients and translucent inactive address field (lines 580–606). The capture switches light to dark at 125% shell scale before opening site info. This is a plausible hypothesis, **not an established Chromium/Skia cause**. Identical metadata does not prove identical layer rasterization. No change to production CSS is recommended on this evidence alone.

## Reproduce with separate evidence

First replay the unchanged complete default matrix on the exact candidate and provisioned matching Linux Chromium/font environment, save output in a fresh directory. Preserve all prior reds. Then run:

```sh
node test/hebrew-site-raster-diagnostic.js "$CHROME" "$OUT/hebrew-instrumented" 6
```

The focused diagnostic captures the same fixture sequence, distinct browser launches for default and disable-partial-raster. It stores original PNG/metadata per pass and compares only within a configuration using the unchanged strict comparator. DOM rects, computed styles, hit-test stacks at the two affected pixel positions, font/scale and active element are recorded **after** the screenshot. Output is diagnostic, not a gate; any default difference remains red even if the diagnostic is perfect. The diagnostic may not reproduce full-matrix rendering history. Next use matching Linux browser, examine computed geometry, then independently trace compositor layer damage/raster in the failing scenario rather than changing tolerances or product appearance. Compare default full runs separately from flagged runs.

Local validation: both original PNG hashes and exact pixels independently checked; Node syntax and 3/3 summary checks green. Local Chromium launcher is missing its underlying executable; puppeteer-core unavailable. No new browser replay or causal proof. Native/manual sign-off not implied.
