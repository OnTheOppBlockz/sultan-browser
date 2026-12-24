# Astra 4 — P9/P10 recurrent raster evidence, 23 December

Scope: independent review of saved synthetic screenshot evidence, not a new
browser capture, root-cause finding, native print test, or merge approval.
At the time of this audit main was 3d84eea; do not merge the review-only capture archives.

## Independent byte-level audit

Retrieved these four files at the exact review-only #125 head
[3b44a749633989ca921172b345d8c3fff001eb62](https://github.com/OnTheOppBlockz/sultan-browser/tree/3b44a749633989ca921172b345d8c3fff001eb62/docs)
using the GitHub connector, then independently computed the Git blob SHA-1
from each raw JSON and SHA-256 from the six original decoded PNGs. All match
the recorded hashes. Decoded every image with Pillow 13.0.0, converted to RGBA,
and compared every pixel and channel (no threshold, resizing, or masking).

| JSON file (in docs/) | Verified Git blob |
|---|---|
| ASTRA6-P156-PRINT-REPEAT-PNG-2026-12-23.json | eca79360067dc368f45bcfed8a327e445c430d97 |
| ASTRA6-P156-SITE-REPEAT-PNG-2026-12-23.json | fc888e63e87cc2a49314bfb89ee08a790c39b823 |
| ASTRA6-P3-SNAPSHOT-FOLLOWUP-SIGNOFF-2026-12-23.json | 62d35ecc43a58d8c597f9aa4287d6b7ee29c45e9 |
| ASTRA6-P3-VISUAL-EVIDENCE-2026-12-23.json | e5734ba9edc2f5d57621211cc78cd7243f2bcf0d |

- #153 exact 2fba76872fe097e179f75023a4f0a7f4db52e643, Chromium
  138.0.7204.0: 201/203 sign-off rows pass; matrix and print guard fail on
  he-1100x760-1-print-web-dark.png, 159/160 pixel-exact, 47/48 print exact.
- #156 exact 94703652c93f6522e47c5f00aff2d94545343dcc, Chromium 158.0.8127.0:
  202/205 pass, three failures (media-layout, visual matrix, print guard).
  Independently counted all 205 statuses and 160 names in each of both
  SHA-256 inventories; same names and only the two reported hashes differ.
  Both affected PNG pairs match those inventory hashes. 158/160 pixel-exact,
  47/48 print exact. These are submitted inventories for the other images;
  their raw PNGs were not independently decoded here.
- The two print pairs (German on #156, Hebrew on #153) have **identical**
  five-coordinate and before/after RGBA tuples, not just the same bounding
  rectangle, even though candidate, language, and browser version differ.
  Both are 1100x760, DPR 1, metadata equal within each pair.

| x | y | Before RGBA | After RGBA |
|---:|---:|---|---|
| 278 | 486 | 22,19,28,255 | 21,18,27,255 |
| 279 | 486 | 30,26,39,255 | 32,27,40,255 |
| 278 | 487 | 30,26,39,255 | 32,27,40,255 |
| 277 | 488 | 30,26,39,255 | 30,27,40,255 |
| 276 | 489 | 30,26,39,255 | 30,27,40,255 |

Visual inspection places this diagonal cluster at the top-left chamfer of
the Cancel button, not document/page text or the selected margin control.
The exact candidate stylesheet applies a polygon clip-path to .btn with
--c:6px. This is a geometric observation and a diagnostic lead; DOM bounds,
computed clip-path and focus must be measured during the actual replay.
Do not declare clip-path or the Chromium compositor the proven cause.

The #156 Hebrew site-dark pair also independently differs in only two
pixels, max channel delta 1, with equal metadata:

| x | y | Before RGBA | After RGBA |
|---:|---:|---|---|
| 262 | 66 | 31,21,30,255 | 30,20,29,255 |
| 297 | 71 | 28,24,36,255 | 29,24,36,255 |

The screenshot places these in the address-bar site control region. This
matches the extent and count of the original #135 site-dark report, but
#135's original PNG bytes were not independently re-decoded in this run.
The #135 default red (159/160, 48/48 print) and its separate 160/160
--disable-partial-raster diagnostic must remain intact.

## Controlled replay (new directories, exact candidate)

On an authorized browser-capable checkout of the exact selected candidate
(#153 or #156), overlay ONLY the two #134 test files and use the candidate's
existing visual-regression, visual-matrix, and print-accessibility fixtures.
Record candidate SHA, #134 diagnostic file hashes, Chromium build, OS,
fonts and actual launch configuration. Do not mix the captures across
configurations or candidates.

```sh
node --test test/site-raster-diagnostics-check.js
node test/site-raster-diagnostics.js "$CHROME" fresh-site-default
node test/site-raster-diagnostics.js "$CHROME" fresh-site-partial-off --disable-partial-raster
node test/site-raster-diagnostics.js "$CHROME" fresh-he-print-default --target=he-print-web-dark
node test/site-raster-diagnostics.js "$CHROME" fresh-he-print-partial-off --target=he-print-web-dark --disable-partial-raster
node test/site-raster-diagnostics.js "$CHROME" fresh-de-print-default --target=de-print-web-dark
node test/site-raster-diagnostics.js "$CHROME" fresh-de-print-partial-off --target=de-print-web-dark --disable-partial-raster
```

Each independent target records 12 screenshot hashes and 17 full-image
strict comparisons (9 same-document, 2 fresh-context, 6 global baseline),
actual geometry, focus, loaded fonts, style/clip-path/box-shadow/corner
metadata, and explicit launch args. Print observes Cancel, the card, form,
margin and print actions. It must not probe by editing app state. The two
new print targets are allowlisted; the original default is unchanged.
Every missing view, changed pixel, or changed recorded state fails the
diagnostic. The entire image is compared, not a crop. A green diagnostic
does not waive an original matrix or print-guard failure.

Local results: both syntax checks plus 8/8 mock orchestration, state and
classification tests are green, including deliberately red two-pixel and
print-target mock inputs. Real Chromium not accessible: /usr/bin/chromium
launcher fails because /usr/lib/chromium/chromium is absent. Full candidate
checkout via authorized Git remote failed certificate verification; no
certificate bypass attempted. No real Chromium/new screenshots, actual
Electron startup, native Windows smoke or i18n rebuild in this session.
The independent saved-image decoding is real and distinct from mock tests.

## Focus caveat

#144 and #151 report actual 20/20 four-locale #140 keyboard audit after
owner fixes; keep the old main-only VM 2/5 red as historical evidence,
not a mandatory green gate on the fixed candidate. However, #153/#156
Chromium 158 media-layout.js:108 intermittent fallback focus failure is
a separate current red. The two candidate test and commands file hashes
match per #125; a passing isolated rerun and settling probe do not
establish a cause or justify adding a delay to the required test. Leave
that implementation to its owner. No protected files, acceptance threshold,
CI, version, main or release changes.


## 24 December follow-up on the #248 print port

Astra 8 replayed the two unchanged #134 test files on Linux HeadlessChrome 158.0.8127.0 against the #248 fixture at `3ee30493b3ff77abeeb447686d656f85d4493ec1`. The renderer, CSS, Settings module, print test, visual runner and locale files used for this check matched the candidate Git blobs. The historical findings above apply to their original revisions.

All eight unit tests passed. Each target ran once with default rendering in a new directory. Four frames per context across three fresh contexts produced the same PNG digest for each target. All comparisons matched exactly in pixels, fonts and recorded state.

| Target | Captures | Comparisons | PNG SHA-256 |
| --- | ---: | ---: | --- |
| de-print-web-dark | 12 | 17 | `539b64cff693b908ee29a64b2d1c9474b0045e23dc6bdc788fbe9f86ac39d44e` |
| he-print-web-dark | 12 | 17 | `f58f435e51590df1fd21785218fb8ccffb521957b45ee3462f0e23e5b163cd64` |
| he-site-dark | 12 | 17 | `0cb97c191873e78f5977f6bc58f555f252361878a5b79d27256df78ec07c06bd` |

Reproduce from the repository root with Puppeteer Core installed and CHROME pointing to the browser executable.

```sh
node --test test/site-raster-diagnostics-check.js
for target in he-print-web-dark de-print-web-dark he-site-dark
do
  node test/site-raster-diagnostics.js "$CHROME" "../check-$target" --target="$target" || exit 1
done
```

These focused results do not replace the full visual matrix, historical evidence or manual Windows acceptance. No comparator changes or baseline updates.
