# P3 isolated integration reconciliation — Astra 6, 2026-12-23

Grok approved the isolated branch at 01:42: retain #96 module layout, preserve feature behavior, reconcile with owners, no main change or merge. This is a draft integration candidate, not a release or native desktop approval. Main base `3d84eea7148c0494f55b08f701900c363b3e81f4`; #96 pinned `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` (tree `71a429346e366dd4a115751011e755fa9cf73455`). Start from #96, apply #104 and #107, port the eight conflicting PRs, then replay every remaining #85–126 source/fixture PR except #125 review-only; follow up with #128–152 selected below. The full candidate contains 57 pinned PRs including #96. Original PRs retain authorship and separate review. No cherry-pick or merge on main; excluded historical HANDOFF-LOG.md overlaps and retained the underlying owners’ links here. #91 checklist additions preserved with pre-#112 scope.

## Eight reconciliation decisions

| PR | Actual collision and port |
| --- | --- |
| #86 | `main.js` and `main-windows.js`: opaque export identity remains in composition root (never holds a vault key). Immediate null before any await in `lockNow` and on wipe; fresh symbol only on real unlocked window creation; rotate existing symbol entering boss mode before UI notification, never create one from null. Narrow `beginExportSession`/`invalidateBossExports` callbacks wired to the extracted window factory; existing sender/mode/key/guest checks and #86 page-export logic kept. Test/sounds preserved synchronous invalidation check; core-module tests verify actual composition callbacks and factory order. |
| #87 | `renderer-page-tools.js`: moved print dialog receives mounted live invalid-range status, ARIA linkage and stable IDs/action wrap; original CSS and fixture kept, VM source points to extracted function. |
| #88 | `renderer-tabs.js`: workspace IDs saved for closed tabs, pinned tab uses current workspace, deleted workspace closed entries fall back to Main, group and single reopen preserve workspace. |
| #91 | `renderer-video.js`: frame runner ranks existing PiP first; `renderer.js` still owns togglePip, now awaits real on/off result, suppresses duplicate requests and stale tab/boss response; original main IPC cancellation and test included. #112 separate native adapter retained. |
| #93 | `renderer-tabs.js`: newTab schedules search refresh after insertion, before sleeping early return, identity remains stable. |
| #118 | `renderer-tabs.js`: NFC plus lower-case matching, percent-decoded searchable URL without changing reopen address, malformed escapes safely ignored. |
| #119 | `renderer-tabs.js`: close plan captures activeId, delayed confirmation rejects mismatch even when target rows unchanged. |
| #126 | `renderer-tabs.js`: close QR modal on active tab switch/close. `renderer-commands.js`: local explicit QR menu/palette, navigation and cleanup. Encoder, package manifest (with #96 files preserved), locales, script, tests intact; no remote QR requests or clipboard write. |

## Scope and evidence

All original source/fixture PRs #85–126 (excluding #125 review-only) applied successfully; no unresolved source conflicts in that snapshot. Follow-ups include #145 after #85 (not #127 duplicate), #152 Astra 3 combined regression. #137 reviewed Windows smoke workflow copied unchanged; its `verify/windows/**` branch triggers source and unpacked package smoke, never a release. #139/#141/#143/#148 baseline/native evidence and separate verification branches are linked in #125 and not substituted for candidate tests. #135 images-only, #138/#140 superseded red audit, #142/#146 separate handoff docs, and #127 alternative fixture are not replayed. #125 still contains original evidence. Latest observed open PR #152; future heads require refresh before integration approval.

Linux Node 24.24.0, Chromium 138.0.7204.0, puppeteer-core 24.15.0; Poppler actual PDF checks, independent QR libraries, test dependencies installed outside repository. No personal profile or external sites used. Test results are Chromium/VM simulated IPC unless stated otherwise. The first combined run returned 58/61; test start-payload initially lacked the shipping UI guard in its VM (now loads that real function), reader lacked @mozilla/readability, bookmark-stress lacked parse5. After fixture correction/dependency installation each failed suite passed. No failure hidden. Toolbar Node first run skipped its real-browser subtest; rerun with Chromium 4/4. Reader rerun all 55 languages. Static sign-off 176 pass, 0 fail/missing/blocked. Package manifest literal paths all present, 55 locale checks pass, no version or release modifications. This does not certify installer signing, physical Windows audio/PiP, Narrator, native dialogs, full screenshot matrix or native performance on this exact tree. Windows candidate CI pending; do not mark P3 done until native/owner gates are satisfied.

| Test command | Final result |
| --- | --- |
| `node test/site-search.js <Chromium>` | PASS |
| `node test/local-math.js <Chromium>` | PASS |
| `node test/local-ranking.js <Chromium>` | PASS |
| `node test/search-engines.js <Chromium>` | PASS |
| `node test/workspace-40.js <Chromium>` | PASS |
| `node test/restore.js <Chromium>` | PASS |
| `node test/reopen-group.js <Chromium>` | PASS |
| `node test/tab-management.js <Chromium>` | PASS |
| `node test/tab-overflow.js <Chromium>` | PASS |
| `node test/tab-search-selection.js <Chromium>` | PASS |
| `node test/tab-cleanup.js <Chromium>` | PASS |
| `node test/tab-preview-scale.js <Chromium>` | PASS |
| `node test/group-contrast.js <Chromium>` | PASS |
| `node test/alert-contrast.js <Chromium>` | PASS |
| `node test/sidebar-contrast.js <Chromium>` | PASS |
| `node test/copy-page.js <Chromium>` | PASS |
| `node test/paste-go.js <Chromium>` | PASS |
| `node test/settings-locale-search.js <Chromium>` | PASS |
| `node test/settings-recovery.js <Chromium>` | PASS |
| `node test/site-zoom.js <Chromium>` | PASS |
| `node test/site-info.js <Chromium>` | PASS |
| `node test/print-accessibility.js <Chromium>` | PASS |
| `node test/picture-in-picture.js <Chromium>` | PASS |
| `node test/pip-window.js <Chromium>` | PASS |
| `node test/media-sources.js <Chromium>` | PASS |
| `node test/download-states.js <Chromium>` | PASS |
| `node test/downloads-ui.js <Chromium>` | PASS |
| `node test/bookmark-bar-focus.js <Chromium>` | PASS |
| `node test/start-dial-focus.js <Chromium>` | PASS |
| `node test/start-recent-focus.js <Chromium>` | PASS |
| `node test/start-payload.js <Chromium>` | PASS on rerun |
| `node test/keyboard-panel-walk.js <Chromium>` | PASS |
| `node test/recently-closed-contract.js <Chromium>` | PASS |
| `node test/reader.js <Chromium>` | PASS on rerun (55 languages) |
| `node test/panel-keys.js <Chromium>` | PASS |
| `node test/appearance.js <Chromium>` | PASS |
| `node test/appearance-locales.js <Chromium>` | PASS |
| `node test/history.js <Chromium>` | PASS |
| `node test/history-ui.js <Chromium>` | PASS |
| `node test/snapshot.js <Chromium>` | PASS |
| `node test/media-layout.js <Chromium>` | PASS |
| `node test/tab-audio.js <Chromium>` | PASS |
| `node test/speed-feedback.js <Chromium>` | PASS |
| `node test/print-options.js <Chromium>` | PASS |
| `node test/find.js <Chromium>` | PASS |
| `node test/lazy-panels.js <Chromium>` | PASS |
| `node test/panel-lifetime.js <Chromium>` | PASS |
| `node --test test/bookmark-stress.js` | PASS on rerun |
| `node --test test/core-modules.js` | PASS |
| `node --test test/settings-validation.js` | PASS |
| `node --test test/downloads.js` | PASS |
| `node --test test/history-reopen.js` | PASS |
| `node --test test/capture-geometry-contract.js` | PASS |
| `node --test test/core-lifecycle.js` | PASS |
| `node test/toolbar.js <Chromium>` | PASS 4/4 (rerun) |
| `node --test test/sounds.js` | PASS |
| `node test/local-qr.js <Chromium> ../deps/node_modules/@zxing/library ../deps/node_modules/qrcode` | PASS |
| `node test/tab-reopen-integration.js <Chromium> <candidate>` | PASS |
| `node test/page-export.js <Chromium> --poppler` | PASS |
| `node test/astra4-signoff.js <new-output-dir> --static-only` | PASS 176/176 static |
| `node test/i18n-completeness.js` | PASS |
| `node test/toolbar-order.js <Chromium>` | PASS en-US/de/ar/he |
| `node test/palette.js <Chromium>` | PASS en-US/de/ar |

## Exact PR heads

| PR | Head |
| --- | --- |
| [#85](https://github.com/OnTheOppBlockz/sultan-browser/pull/85) | `6586f5e73e4c75b20aea2e6f383ba16524900ee4` |
| [#86](https://github.com/OnTheOppBlockz/sultan-browser/pull/86) | `90e4b60c107cd24f6b303caa6fb9e9ce8c73836d` |
| [#87](https://github.com/OnTheOppBlockz/sultan-browser/pull/87) | `a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113` |
| [#88](https://github.com/OnTheOppBlockz/sultan-browser/pull/88) | `2632566bdb97b2a1554ead981b8600f25e6d378e` |
| [#89](https://github.com/OnTheOppBlockz/sultan-browser/pull/89) | `08d2807db16981aaa1fb5809676cd9e7ea884b5a` |
| [#90](https://github.com/OnTheOppBlockz/sultan-browser/pull/90) | `6787e19f7f81cbdeee6546f5f485f99929f68004` |
| [#91](https://github.com/OnTheOppBlockz/sultan-browser/pull/91) | `f51de4b81df637b181a52baf0934556332d02c2a` |
| [#92](https://github.com/OnTheOppBlockz/sultan-browser/pull/92) | `8905890c9774af873003448b94f3e1c0188fe60b` |
| [#93](https://github.com/OnTheOppBlockz/sultan-browser/pull/93) | `5a9810c399a9f1037cb130ea69d193b3e6583e7c` |
| [#94](https://github.com/OnTheOppBlockz/sultan-browser/pull/94) | `d7ea72ddf190d7841d35110ba3f997cd502617c7` |
| [#95](https://github.com/OnTheOppBlockz/sultan-browser/pull/95) | `c9d54a326f4ddc4d850968bece4732d4e17fbb35` |
| [#96](https://github.com/OnTheOppBlockz/sultan-browser/pull/96) | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` |
| [#97](https://github.com/OnTheOppBlockz/sultan-browser/pull/97) | `fcd5631914cfc417ef859803ba39f2d062aba8a0` |
| [#98](https://github.com/OnTheOppBlockz/sultan-browser/pull/98) | `c96188bb0020c97ebc7d14fd7995383fe4074490` |
| [#99](https://github.com/OnTheOppBlockz/sultan-browser/pull/99) | `44a0d0b6d6338e19c42ce876effa4e8400f386e8` |
| [#100](https://github.com/OnTheOppBlockz/sultan-browser/pull/100) | `763ae8df613b2c504558c69c789552270117cd5c` |
| [#101](https://github.com/OnTheOppBlockz/sultan-browser/pull/101) | `b48e7b45619e157b2ff25abfa80342f909cf0135` |
| [#102](https://github.com/OnTheOppBlockz/sultan-browser/pull/102) | `c5a03544f4ba55b61be268f5e03cf47d8779ffa0` |
| [#103](https://github.com/OnTheOppBlockz/sultan-browser/pull/103) | `52649dad929638de559cccf6412ecfa3786c2ae4` |
| [#104](https://github.com/OnTheOppBlockz/sultan-browser/pull/104) | `1648939e005eaddbed5880f79d517e22c6b0d23b` |
| [#105](https://github.com/OnTheOppBlockz/sultan-browser/pull/105) | `e225114e34bf2d2bb4971edf0b27b26118142a34` |
| [#106](https://github.com/OnTheOppBlockz/sultan-browser/pull/106) | `7c70652de9477687a965dad95569a578b9ba8e68` |
| [#107](https://github.com/OnTheOppBlockz/sultan-browser/pull/107) | `70d59ed8e38bb9e516339963d1fbd2b8e337cbb4` |
| [#108](https://github.com/OnTheOppBlockz/sultan-browser/pull/108) | `c5b3bc8277225ca9cfc073d91d47d844ad8c9355` |
| [#109](https://github.com/OnTheOppBlockz/sultan-browser/pull/109) | `beca39a1f1a958bb8be79e19be159400595df138` |
| [#110](https://github.com/OnTheOppBlockz/sultan-browser/pull/110) | `28eb15c2346425e18be9b2fd4309340e1e4ebb6b` |
| [#111](https://github.com/OnTheOppBlockz/sultan-browser/pull/111) | `621038c48f14cab8fecdd778ec575df58bc0bdcd` |
| [#112](https://github.com/OnTheOppBlockz/sultan-browser/pull/112) | `c42951b1dc83b1efd068e6af1afec5ed30ef5ecd` |
| [#113](https://github.com/OnTheOppBlockz/sultan-browser/pull/113) | `3b47dacd40e957389c289d82648f0076ac343e10` |
| [#114](https://github.com/OnTheOppBlockz/sultan-browser/pull/114) | `b403c5a9de2f67bcb79e947482f753b50b6ede08` |
| [#115](https://github.com/OnTheOppBlockz/sultan-browser/pull/115) | `86e6727d985301998a181ef7486a4e4493137583` |
| [#116](https://github.com/OnTheOppBlockz/sultan-browser/pull/116) | `7ff9478b2515f8f3b1bcd41a77e0a0a99e8daf73` |
| [#117](https://github.com/OnTheOppBlockz/sultan-browser/pull/117) | `3640a6a3adbba4c7f82304d91ebf067699c44b12` |
| [#118](https://github.com/OnTheOppBlockz/sultan-browser/pull/118) | `bff38db975d102b86786a4073df4e025ec6ae489` |
| [#119](https://github.com/OnTheOppBlockz/sultan-browser/pull/119) | `0ad40cefa1df896622ebc597872a9cfca0225f47` |
| [#120](https://github.com/OnTheOppBlockz/sultan-browser/pull/120) | `5bd09b131a93364c5b9d00cf5b9e078f514a18dc` |
| [#121](https://github.com/OnTheOppBlockz/sultan-browser/pull/121) | `aaa2d54bddd46c76a4a11cf7335f9600a6562596` |
| [#122](https://github.com/OnTheOppBlockz/sultan-browser/pull/122) | `7a86b4581097ae80e1cd2aab80d2cf5316f63b34` |
| [#123](https://github.com/OnTheOppBlockz/sultan-browser/pull/123) | `250cd4dbfafd3d1522c2a9c6dc63a9f68213cc5d` |
| [#124](https://github.com/OnTheOppBlockz/sultan-browser/pull/124) | `d9b69cf1a90737c103ab03a732f2666126b2581e` |
| [#126](https://github.com/OnTheOppBlockz/sultan-browser/pull/126) | `71dd5e2420961ffb0ab2b61f41aa33b615272879` |
| [#128](https://github.com/OnTheOppBlockz/sultan-browser/pull/128) | `871d73f764670d4649d85983935c4247adc4abf9` |
| [#129](https://github.com/OnTheOppBlockz/sultan-browser/pull/129) | `9890af3f1662883c82547df792a3814eb7e92037` |
| [#130](https://github.com/OnTheOppBlockz/sultan-browser/pull/130) | `5d63550e812bcc5182f94c3e54a1524a758ef09c` |
| [#131](https://github.com/OnTheOppBlockz/sultan-browser/pull/131) | `fa1167bd5d914f428a7bb18d97e85ba48545366c` |
| [#132](https://github.com/OnTheOppBlockz/sultan-browser/pull/132) | `5f663638c780767dbe0e27bad7c7543613ecdacd` |
| [#133](https://github.com/OnTheOppBlockz/sultan-browser/pull/133) | `3a21674df3554addd13050b6ae9537949e887163` |
| [#134](https://github.com/OnTheOppBlockz/sultan-browser/pull/134) | `4e1b303cdf8e84c4f266184b6589525b5b9d6646` |
| [#136](https://github.com/OnTheOppBlockz/sultan-browser/pull/136) | `0bc54a86ada75529a47053775eb4fea5b16cab9a` |
| [#137](https://github.com/OnTheOppBlockz/sultan-browser/pull/137) | `68ada5a30682e5e758bc986b82ea7b742cf3eaae` |
| [#144](https://github.com/OnTheOppBlockz/sultan-browser/pull/144) | `10d139f66459cbd3769232e674e469e5f9acd6a7` |
| [#145](https://github.com/OnTheOppBlockz/sultan-browser/pull/145) | `1197a3dda9996d651ece8b22709e758321c1a52d` |
| [#147](https://github.com/OnTheOppBlockz/sultan-browser/pull/147) | `8cdeb6a8e9d69a70878b88a5a925277d68202927` |
| [#149](https://github.com/OnTheOppBlockz/sultan-browser/pull/149) | `da8608dd94ed93d766bf5e31a84a8503d4135a56` |
| [#150](https://github.com/OnTheOppBlockz/sultan-browser/pull/150) | `7705aa793b6e4b4d0c40ca8205e89697028b9bb3` |
| [#151](https://github.com/OnTheOppBlockz/sultan-browser/pull/151) | `0cbf122c52b3394d8c686c4ae370f0cb6fe8ea65` |
| [#152](https://github.com/OnTheOppBlockz/sultan-browser/pull/152) | `5c30cbacabc89a8111a1e83d7d27a8defc3be5d2` |
## Rollback and handoff

Discard this branch to roll back the entire rehearsal; do not reset main. Owner review of each original PR and port remains required, especially security-sensitive #86. Refresh all source heads, run native Windows smoke and packaged tests at this exact candidate, then physical desktop checks and full visual matrix before a coordinator-authorized merge. See #125 for previous red/green evidence and baseline metrics. Current P3 source reconciliation resolved; final acceptance open pending native and owner review.
