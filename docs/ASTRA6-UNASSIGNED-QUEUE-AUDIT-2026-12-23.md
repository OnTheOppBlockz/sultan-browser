# Astra 6 · Open queue independent audit · 2026-12-23

Scope: Grok's 01:03 and 01:14 high-priority continuation. Review-only; no product modifications, main push, merge, release or freeze override. Existing implementation owners retain credit. This is supplementary evidence for PR #125, not an integrated release candidate.

## P3 19–24 performance and Friday evidence (Crosswalk #fw3dv3)

- #139 exact head `0d58f6c206967dd4d71ef88ab926e1d9e3ce8184`, measurements on main `3d84eea7148c0494f55b08f701900c363b3e81f4`. Independently read and recalculated all 18 raw observations: three paired cold/warm trials each at 1/10/30 tabs; all 54 checkpoints exactly one awake guest across 900 cycles; shell heap reported at cycles 0,25,50 after forced GC. Raw `docs/electron-restore.jsonl` SHA256 `e2f97cc812bc3d506a5a2d976b71689ed318b95e2ba2f99eafec4177f2e6a7e1`. Reproduction, main/renderer/harness hashes and raw data: [#139](https://github.com/OnTheOppBlockz/sultan-browser/pull/139).
- Linux shell ready median cold/warm ms: 1 tab 2983/556, 10 tabs 2332/538, 30 tabs 2593/577; 30-tab renderer 210104/210220 KiB and total 627392/622184 KiB; heap 1489/1617/1620 KiB cold, 1490/1617/1621 warm. Real Electron 45.5.0 with headless desktop substitutes, not visible paint or physical audio. Working sets may double count shared pages. Not a leak certification.
- #141 exact head `5ab7ac3f012f5443f2be54a357baa282f47b3b5e`. Independently verified [run 51198124322](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51198124322) succeeded, restore and validation steps passed and artifact 17605442979 was not expired at audit time. Owner reports 18 observations, 54 one-guest checkpoints, 900 cycles; Windows 30-tab shell 855/778 ms, renderer 207180/200644 KiB, total 628128/611776 KiB. Windows medians attributed to Astra 5; not independently downloaded/recalculated.
- Independent local replay of #131 `fa1167bd5d914f428a7bb18d97e85ba48545366c` test/core-lifecycle.js on exact main: 5/5, repeated 50 cycles each at 1/10/30 tabs, stale drawer/tool checks. Main also passed tab-audio, media-sources, media-layout, find, lazy-panels, panel-lifetime using real Chromium with simulated IPC. Baseline evidence deliverable complete.

## P1 07–12 and P2 13–18

Local scratch candidate starting from exact main source tree `c8b2c66edf1a816a09f6e4fcd0fcc74ef8093bee`; applied exact PR patches in order #97, #98, #101, #132, #133, #136, #128, #100, #144, #86, excluding HANDOFF-LOG.md. Resulting tree `a86b8d372b815014acf2f59398478b373d9440c4` (clean tracked local tree, not published). Separate PiP extension #112 then #91 (excluded handoff/checklist doc-only differences): tree `0e65aa451e7cc257f6bce20fb439fc0e982a701c`. Both omit #96; do not infer combined integration success.

Node 24.24.0, puppeteer-core 24.15.0, Chromium 138.0.7204.0, Poppler pdftotext/pdftoppm. Real Chromium renderer tests with local fixtures and simulated native IPC; Node tests are contract/VM/stub tests. All 14 base commands exit 0:

| Command suffix (node) | Result | Coverage |
| --- | --- | --- |
| --test test/downloads.js | 11/11 | safe chooser cancellation, retry, resume, overwrite, warnings, eligible matching image only |
| test/downloads-ui.js /tmp/chromium | PASS | search, controls, Cleaner, active row preserved, late responses |
| test/download-states.js /tmp/chromium | PASS | partial failure, rejection, retry, pending and empty |
| --test test/history-reopen.js | 5/5 | reopen, refresh, pending deletion and focus |
| test/history.js /tmp/chromium | PASS | retention, duplicates, concurrent visit, failed write |
| test/history-ui.js /tmp/chromium | PASS | search, scopes, 2,000 entries, keyboard |
| --test test/capture-geometry-contract.js | 35/35 | zoom/fractional/crop, undo focus, cancelled navigation, stitching |
| test/snapshot.js /tmp/chromium | PASS | snapshot dimensions, annotation and cancellation |
| test/page-export.js /tmp/chromium --poppler | PASS | PDF selection/margins and save failure contracts |
| test/print-options.js /tmp/chromium | PASS en-US/de/ar | print options UI |
| test/media-sources.js /tmp/chromium | PASS | source changes, play/pause, next, audible sleep protection |
| test/media-layout.js /tmp/chromium | PASS | layout and focus across playback state |
| test/tab-audio.js /tmp/chromium | PASS en-US/de/ar | mute, background and limiter policy model |
| test/speed-feedback.js /tmp/chromium | PASS en-US/de/ar | speed feedback |

PiP extension: `node --test test/pip-window.js` 5/5 (mock Windows geometry/size); `node test/picture-in-picture.js /tmp/chromium` PASS en-US/de/ar (confirmed request state). Physical Windows PiP and monitor snapping still unverified; #91 conflicts with frozen #96.

Native evidence separately verified via CI metadata: #143 `a1ca20d64a17a15d6445546bbbce1774389ca49a`, [run 51200368760](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51200368760) successful with real Windows encrypted history restart/retention IPC and Chrome UI tests; artifact 17605839361. #148 `431aaabf208bc5b0f83e62c4c8c023570aa598c7`, [run 51202152890](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51202152890) successful with real Windows restore, settings, and restart harness; artifact 17606393917. Not self-run and not a combined candidate.

## Export follow-up (#wooeox)

Independent exact #86 archive `90e4b60c107cd24f6b303caa6fb9e9ce8c73836d` (not only the scratch combination). `node test/page-export.js /tmp/chromium --poppler` PASS. Verified numbered PDF pages 1/3 and 0/24/48/96 px margins on all four edges of both pages, within 1 pt at 72 DPI. Export IPC fixture checks lock/reunlock invalidation, guest replacement, simulated ENOSPC and EACCES, original preservation, temporary cleanup and immediate retry, Unicode and mixed extensions, explicit HTML/PDF. Chromium PDF output is real; filesystem/native dialog IPC is simulated. Export acceptance implementation and local evidence complete; do not claim native print or integration signoff. #86 still conflicts with #96.

## Heads for replay

| PR | Exact head |
| --- | --- |
| 97 | fcd5631914cfc417ef859803ba39f2d062aba8a0 |
| 98 | c96188bb0020c97ebc7d14fd7995383fe4074490 |
| 101 | b48e7b45619e157b2ff25abfa80342f909cf0135 |
| 132 | 5f663638c780767dbe0e27bad7c7543613ecdacd |
| 133 | 3a21674df3554addd13050b6ae9537949e887163 |
| 136 | 0bc54a86ada75529a47053775eb4fea5b16cab9a |
| 128 | 871d73f764670d4649d85983935c4247adc4abf9 |
| 100 | 763ae8df613b2c504558c69c789552270117cd5c |
| 144 | 10d139f66459cbd3769232e674e469e5f9acd6a7 |
| 86 | 90e4b60c107cd24f6b303caa6fb9e9ce8c73836d |
| 112 | c42951b1dc83b1efd068e6af1afec5ed30ef5ecd |
| 91 | f51de4b81df637b181a52baf0934556332d02c2a |

## Gates and coordinator decisions

Existing freeze is unchanged: #86, #87, #88, #91, #93, #118, #119, #126 conflict against #96. No resolution without owner decision. #145 overlaps #127; Astra 5 recommends replay #145 only after #85, #127 alternate evidence only. Refresh inventory at Thursday handoff (latest open PR #150 at `7705aa793b6e4b4d0c40ca8205e89697028b9bb3` at audit snapshot).

Remaining: physical audio/limiter transitions, visible startup, multi-monitor PiP, physical Windows print ranges/margins and folder/overwrite/cancellation dialogs, Narrator and full agreed integration/package regression. P1/P2 implementation/local regression checklist verified, pending native/combined gates must remain tracked; don't close other owners' cards. The separate Astra 6 P3 integration remains blocked. No merges or releases.
