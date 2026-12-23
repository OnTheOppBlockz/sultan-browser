# Astra 4 sign-off evidence — 22 December 2026

This is preserved output from the local synthetic rehearsal, not a clean GitHub checkout or native Windows run. Main was independently verified at `3d84eea7148c0494f55b08f701900c363b3e81f4`; the reconstructed candidate was a dirty local scratch tree based on historical local commit `ed8ab73446155e51dd4e52cc63b5c8bc65bf1781`, with the exact selected PR files and reconciled CSS described in [the coverage ledger](astra4-regression-status-2026-12-22.md). Do not use the historical local commit as a remote checkout ref. Test output paths are normalized to avoid exposing workspace/temp paths. Test results are otherwise preserved. See the ledger and individual PRs for source, expected behavior, and reviewer instructions.

## Static rehearsal

- Mode: static; Node v24.24.0; linux/x64.
- Started 2026-12-22T17:15:53.152Z; finished 2026-12-22T17:16:01.986Z.
- 123 passes, 0 failures, 0 missing, 0 blocked. 111 syntax checks + 12 static/VM suite entry points. Static-only does not run Chromium or Electron.
- Command: `node test/astra4-signoff.js <new-dir> --static-only`.
- Candidate sources: #87/#99/#102/#105/#113/#114/#115/#116 on reconstructed main. The combined CSS Git blob was `e138e69ee6d2b71562e3319a6f88ed37d8ce0f82`. Do not deploy the scratch tree. Reconstruct from the approved remote PRs, resolve #96, and rerun before merging.

| Check | Result | Exit | Elapsed ms |
| --- | --- | ---: | ---: |
| syntax-bookmarks-ui.js | pass | 0 | 74 |
| syntax-bookmarks.js | pass | 0 | 55 |
| syntax-download-actions.js | pass | 0 | 66 |
| syntax-downloads-ui.js | pass | 0 | 74 |
| syntax-error.js | pass | 0 | 77 |
| syntax-find-page.js | pass | 0 | 67 |
| syntax-find-ui.js | pass | 0 | 82 |
| syntax-guest-preload.js | pass | 0 | 69 |
| syntax-history-ui.js | pass | 0 | 66 |
| syntax-i18n-core.js | pass | 0 | 110 |
| syntax-i18n-dom.js | pass | 0 | 86 |
| syntax-local-math.js | pass | 0 | 80 |
| syntax-lock.js | pass | 0 | 75 |
| syntax-main.js | pass | 0 | 68 |
| syntax-page-export.js | pass | 0 | 72 |
| syntax-palette.js | pass | 0 | 63 |
| syntax-preload.js | pass | 0 | 62 |
| syntax-print-options.js | pass | 0 | 57 |
| syntax-reader.js | pass | 0 | 67 |
| syntax-renderer.js | pass | 0 | 96 |
| syntax-search-engines.js | pass | 0 | 76 |
| syntax-settings-layout.js | pass | 0 | 84 |
| syntax-signin-preload.js | pass | 0 | 59 |
| syntax-site-info.js | pass | 0 | 76 |
| syntax-snapshot-ui.js | pass | 0 | 95 |
| syntax-snapshot.js | pass | 0 | 82 |
| syntax-sounds.js | pass | 0 | 62 |
| syntax-start.js | pass | 0 | 86 |
| syntax-tab-groups.js | pass | 0 | 63 |
| syntax-tab-restore.js | pass | 0 | 70 |
| syntax-theme.js | pass | 0 | 57 |
| syntax-toolbar-ui.js | pass | 0 | 59 |
| syntax-toolbar.js | pass | 0 | 62 |
| syntax-ui-access.js | pass | 0 | 74 |
| syntax-test-accessibility.js | pass | 0 | 63 |
| syntax-test-alert-contrast.js | pass | 0 | 60 |
| syntax-test-appearance-locales.js | pass | 0 | 55 |
| syntax-test-appearance.js | pass | 0 | 69 |
| syntax-test-astra4-signoff-runner.js | pass | 0 | 65 |
| syntax-test-astra4-signoff.js | pass | 0 | 61 |
| syntax-test-background-open.js | pass | 0 | 62 |
| syntax-test-bookmarks-ui.js | pass | 0 | 59 |
| syntax-test-bookmarks.js | pass | 0 | 55 |
| syntax-test-capture-search.js | pass | 0 | 66 |
| syntax-test-compact-tabs.js | pass | 0 | 55 |
| syntax-test-copy-page.js | pass | 0 | 52 |
| syntax-test-download-states.js | pass | 0 | 61 |
| syntax-test-downloads-ui.js | pass | 0 | 59 |
| syntax-test-downloads.js | pass | 0 | 57 |
| syntax-test-feature-views.js | pass | 0 | 59 |
| syntax-test-find.js | pass | 0 | 57 |
| syntax-test-forced-colors.js | pass | 0 | 57 |
| syntax-test-group-contrast.js | pass | 0 | 53 |
| syntax-test-history-ui.js | pass | 0 | 61 |
| syntax-test-history.js | pass | 0 | 66 |
| syntax-test-i18n-completeness.js | pass | 0 | 54 |
| syntax-test-large-type.js | pass | 0 | 54 |
| syntax-test-lazy-panels.js | pass | 0 | 62 |
| syntax-test-local-math.js | pass | 0 | 65 |
| syntax-test-local-ranking.js | pass | 0 | 63 |
| syntax-test-media-layout.js | pass | 0 | 54 |
| syntax-test-media-sources.js | pass | 0 | 61 |
| syntax-test-page-export.js | pass | 0 | 75 |
| syntax-test-palette.js | pass | 0 | 58 |
| syntax-test-panel-keys.js | pass | 0 | 53 |
| syntax-test-panel-lifetime.js | pass | 0 | 56 |
| syntax-test-paste-go.js | pass | 0 | 59 |
| syntax-test-performance.js | pass | 0 | 57 |
| syntax-test-print-accessibility.js | pass | 0 | 55 |
| syntax-test-print-options.js | pass | 0 | 60 |
| syntax-test-reader.js | pass | 0 | 59 |
| syntax-test-reopen-group.js | pass | 0 | 53 |
| syntax-test-restore.js | pass | 0 | 85 |
| syntax-test-rtl-layout.js | pass | 0 | 67 |
| syntax-test-saved-layout.js | pass | 0 | 57 |
| syntax-test-search-engines.js | pass | 0 | 59 |
| syntax-test-settings-layout.js | pass | 0 | 62 |
| syntax-test-settings-locale-search.js | pass | 0 | 52 |
| syntax-test-settings-recovery.js | pass | 0 | 56 |
| syntax-test-settings-validation.js | pass | 0 | 57 |
| syntax-test-shell-scale.js | pass | 0 | 57 |
| syntax-test-shortcuts.js | pass | 0 | 61 |
| syntax-test-sidebar-contrast.js | pass | 0 | 60 |
| syntax-test-site-info.js | pass | 0 | 61 |
| syntax-test-site-search.js | pass | 0 | 53 |
| syntax-test-site-zoom.js | pass | 0 | 54 |
| syntax-test-smoke.js | pass | 0 | 52 |
| syntax-test-snapshot.js | pass | 0 | 53 |
| syntax-test-sounds.js | pass | 0 | 53 |
| syntax-test-speed-dial.js | pass | 0 | 61 |
| syntax-test-speed-feedback.js | pass | 0 | 55 |
| syntax-test-start-layout.js | pass | 0 | 56 |
| syntax-test-start-visuals.js | pass | 0 | 55 |
| syntax-test-strip-integration.js | pass | 0 | 56 |
| syntax-test-tab-audio.js | pass | 0 | 55 |
| syntax-test-tab-cards.js | pass | 0 | 56 |
| syntax-test-tab-cleanup.js | pass | 0 | 64 |
| syntax-test-tab-duplicate.js | pass | 0 | 51 |
| syntax-test-tab-groups.js | pass | 0 | 51 |
| syntax-test-tab-overflow.js | pass | 0 | 52 |
| syntax-test-tab-preview-scale.js | pass | 0 | 66 |
| syntax-test-tab-search-selection.js | pass | 0 | 53 |
| syntax-test-toolbar.js | pass | 0 | 58 |
| syntax-test-translation-picker.js | pass | 0 | 56 |
| syntax-test-visual-matrix-check.js | pass | 0 | 51 |
| syntax-test-visual-matrix-node.js | pass | 0 | 51 |
| syntax-test-visual-matrix.js | pass | 0 | 53 |
| syntax-test-visual-regression.js | pass | 0 | 66 |
| syntax-tools-i18n-build.js | pass | 0 | 63 |
| syntax-tools-i18n-derive.js | pass | 0 | 54 |
| syntax-tools-i18n-extract.js | pass | 0 | 58 |
| static-settings-validation | pass | 0 | 94 |
| static-settings-locale-search | pass | 0 | 89 |
| static-sidebar-contrast | pass | 0 | 66 |
| static-group-contrast | pass | 0 | 54 |
| static-alert-contrast | pass | 0 | 69 |
| static-tab-preview-scale | pass | 0 | 63 |
| static-print-accessibility | pass | 0 | 373 |
| static-page-export | pass | 0 | 101 |
| static-visual-matrix-node | pass | 0 | 56 |
| static-sounds | pass | 0 | 133 |
| static-i18n-completeness | pass | 0 | 232 |
| static-astra4-signoff-runner | pass | 0 | 461 |

## Individual static suite outputs

### static-alert-contrast.log

```text
dark warning icon 13.06:1
dark warning border 13.06:1
dark armed control 6.71:1
dark menu danger hover 4.77:1
light warning icon 7.97:1
light warning border 7.97:1
light armed control 7.71:1
light menu danger hover 5.86:1
PASS static alert contrast (Chromium pending)
```

### static-astra4-signoff-runner.log

```text
PASS sign-off runner continues after failure, records absent tests and protects evidence
```

### static-group-contrast.log

```text
dark minimum text contrast rest/selected: 7.24 / 7.94
light minimum text contrast rest/selected: 13.01 / 7.37
PASS static group contrast (Chromium pending)
```

### static-i18n-completeness.log

```text
af 850 entries, 19 additions
am 850 entries, 19 additions
ar 850 entries, 19 additions
bg 862 entries, 19 additions
bn 850 entries, 19 additions
ca 862 entries, 19 additions
cs 862 entries, 19 additions
da 862 entries, 19 additions
de 862 entries, 19 additions
el 862 entries, 19 additions
en-GB 103 entries, 19 additions
en-US 862 entries, 19 additions
es 862 entries, 19 additions
es-419 862 entries, 19 additions
et 862 entries, 19 additions
fa 850 entries, 19 additions
fi 862 entries, 19 additions
fil 850 entries, 19 additions
fr 862 entries, 19 additions
gu 850 entries, 19 additions
he 850 entries, 19 additions
hi 850 entries, 19 additions
hr 862 entries, 19 additions
hu 862 entries, 19 additions
id 862 entries, 19 additions
it 862 entries, 19 additions
ja 862 entries, 19 additions
kn 850 entries, 19 additions
ko 862 entries, 19 additions
lt 862 entries, 19 additions
lv 862 entries, 19 additions
ml 850 entries, 19 additions
mr 850 entries, 19 additions
ms 862 entries, 19 additions
nb 862 entries, 19 additions
nl 862 entries, 19 additions
pl 862 entries, 19 additions
pt-BR 862 entries, 19 additions
pt-PT 862 entries, 19 additions
ro 862 entries, 19 additions
ru 862 entries, 19 additions
sk 862 entries, 19 additions
sl 862 entries, 19 additions
sr 862 entries, 19 additions
sv 862 entries, 19 additions
sw 850 entries, 19 additions
ta 850 entries, 19 additions
te 850 entries, 19 additions
th 862 entries, 19 additions
tr 862 entries, 19 additions
uk 862 entries, 19 additions
ur 850 entries, 19 additions
vi 862 entries, 19 additions
zh-CN 862 entries, 19 additions
zh-TW 862 entries, 19 additions
```

### static-page-export.log

```text
PASS page export
```

### static-print-accessibility.log

```text
PASS print dialog state (VM; 55 languages)
PASS print keyboard modifier contract
```

### static-settings-locale-search.log

```text
PASS locale-aware Settings search and IME en-US
PASS locale-aware Settings search and IME de
PASS locale-aware Settings search and IME tr
PASS locale-aware Settings search and IME ar
PASS locale-aware Settings search and IME he
PASS locale-aware Settings search and IME ja
```

### static-settings-validation.log

```text
✔ blurOnFocusLoss accepts booleans only (2.47454ms)
✔ captureProtection accepts booleans only (0.298359ms)
✔ disguise accepts booleans only (0.196856ms)
✔ adblock accepts booleans only (0.182775ms)
✔ downloadGuard accepts booleans only (0.210066ms)
✔ blockThirdPartyCookies accepts booleans only (0.170376ms)
✔ saveLogins accepts booleans only (0.180872ms)
✔ uiSounds accepts booleans only (0.881066ms)
✔ bookmarksBar accepts booleans only (0.469156ms)
✔ redirectGuard accepts booleans only (0.266201ms)
✔ lockOnSleep accepts booleans only (0.194523ms)
✔ wipeOnFailures accepts booleans only (0.118158ms)
✔ rememberVideo accepts booleans only (0.095243ms)
✔ clearClipboard accepts booleans only (0.147262ms)
✔ lockOnMinimize accepts booleans only (0.094592ms)
✔ pauseOnUnplug accepts booleans only (0.090106ms)
✔ restoreTabs accepts booleans only (0.087602ms)
✔ recoveryNagOff accepts booleans only (0.085709ms)
✔ autoUpdate accepts booleans only (0.084327ms)
✔ tourDone accepts booleans only (0.084417ms)
✔ startClock accepts booleans only (0.083556ms)
✔ darkSites accepts booleans only (0.121973ms)
✔ tabPreviews accepts booleans only (0.108283ms)
✔ compactTabs accepts booleans only (0.09308ms)
✔ widevine accepts booleans only (0.088343ms)
✔ cnameUncloak accepts booleans only (0.190887ms)
✔ panelPinned accepts booleans only (0.196276ms)
✔ keepSignedIn accepts booleans only (0.100671ms)
✔ keepHistory accepts booleans only (0.135734ms)
✔ dialPictures accepts booleans only (0.097767ms)
✔ videoPopout accepts booleans only (0.123035ms)
✔ translateOffer accepts booleans only (0.089986ms)
✔ spellcheck accepts booleans only (0.084578ms)
✔ autofill accepts booleans only (0.082674ms)
✔ httpsOnly accepts booleans only (0.084127ms)
✔ fingerprintGuard accepts booleans only (0.189185ms)
✔ cornerStyle accepts supported values and drops unknown ones (0.19253ms)
✔ uiDensity accepts supported values and drops unknown ones (0.097557ms)
✔ sidebarPosition accepts supported values and drops unknown ones (0.082525ms)
✔ animations accepts supported values and drops unknown ones (0.094723ms)
✔ idleMinutes accepts supported values and drops unknown ones (0.100932ms)
✔ startPage accepts supported values and drops unknown ones (0.254623ms)
✔ searchEngine accepts supported values and drops unknown ones (0.260873ms)
✔ googleIdentity accepts supported values and drops unknown ones (0.218499ms)
✔ videoSave accepts supported values and drops unknown ones (0.105388ms)
✔ netLimit accepts supported values and drops unknown ones (0.095533ms)
✔ autoSleepMinutes accepts supported values and drops unknown ones (0.090436ms)
✔ ramLimitMB accepts supported values and drops unknown ones (0.100651ms)
✔ cpuLimit accepts supported values and drops unknown ones (0.148624ms)
✔ pageFilter accepts supported values and drops unknown ones (0.110115ms)
✔ wallpaper accepts supported values and drops unknown ones (0.164959ms)
✔ language accepts supported values and drops unknown ones (0.681866ms)
✔ translateTo accepts supported values and drops unknown ones (0.851702ms)
✔ seenVersion accepts supported values and drops unknown ones (0.316216ms)
✔ panelWidth accepts supported values and drops unknown ones (0.125359ms)
✔ width, version and language boundaries (0.197758ms)
✔ volume limits and rounding (0.522987ms)
✔ toolbar and sidebar lists are copied and validated independently (0.229355ms)
✔ site search updates are bounded and atomic (2.071017ms)
ℹ tests 59
ℹ suites 0
ℹ pass 59
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 25.533865
```

### static-sidebar-contrast.log

```text
dark .side-btn: 6.42:1
dark .side-btn.paused: 14.04:1
light .side-btn: 7.78:1
light .side-btn.paused: 6.56:1
PASS static sidebar contrast (computed browser checks not run)
```

### static-sounds.log

```text
PASS  lock boundaries, single consumption, silent paths, suppression transitions, volume and hover
```

### static-tab-preview-scale.log

```text
PASS tab-preview scalable text, fixed anchor and bounded vertical overflow
Chromium checks pending
```

### static-visual-matrix-node.log

```text
Node-only comparison · 3 differences across 4 views · 3 validation issues <synthetic-temp-dir>/after/index.html
Environment mismatch for browser
View or font metadata mismatch for font-change.png
Missing metadata for orphan.png
metadata mismatch font-change.png
missing current missing.png
missing metadata orphan.png
One-level changes · 1 differences across 1 views <synthetic-temp-dir>/diagnostic/index.html
unstable same.png
PASS Node-only metadata, missing PNG, malformed baseline, image identity, exact pixel bounds, focused options and gallery classification
```

## Earlier full-mode preflight (not a browser run)

Started 2026-12-22T17:15:17.345Z; finished 2026-12-22T17:15:25.763Z. 121 passed static checks; 26 browser suites blocked, no missing or failed suite reported. This was an earlier revision of the runner and candidate, not identical to the final static rehearsal. Full preflight returned nonzero. All blocked suites gave the reason: puppeteer-core is not installed; Chromium executable did not respond to --version.

- browser-forced-colors: blocked
- browser-panel-keys: blocked
- browser-shell-scale: blocked
- browser-tab-preview-scale: blocked
- browser-large-type: blocked
- browser-rtl-layout: blocked
- browser-appearance: blocked
- browser-appearance-locales: blocked
- browser-strip-integration: blocked
- browser-tab-overflow: blocked
- browser-compact-tabs: blocked
- browser-tab-groups: blocked
- browser-tab-cards: blocked
- browser-reopen-group: blocked
- browser-settings-layout: blocked
- browser-settings-recovery: blocked
- browser-saved-layout: blocked
- browser-media-layout: blocked
- browser-capture-search: blocked
- browser-sidebar-contrast: blocked
- browser-group-contrast: blocked
- browser-alert-contrast: blocked
- browser-visual-matrix-check: blocked
- browser-print-accessibility: blocked
- browser-accessibility: blocked
- browser-visual-matrix: blocked

No new screenshots were captured during either rehearsal. Actual native Windows Electron launch, smoke test, accessibility hardware, and full exact visual repeat are **not verified**. Do not mark the six remaining task cards complete on the strength of these logs. Use the #116 guide with actual Chromium and axe-core; retain fresh report and screenshot directories.
