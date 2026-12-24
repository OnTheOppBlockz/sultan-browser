# All-queue integration rehearsal — Astra 6, 2026-12-22

This supplements and supersedes the limited integration portion of `ASTRA6-P3-REVIEW.md`. C15 is now implemented and tested in draft PR #126; C13 remains explicitly deferred because it would require a vault-backed notes interface. No native Windows or installer run, main change, merge, or release was performed.

## Decision and scope

Main snapshot `3d84eea7148c0494f55b08f701900c363b3e81f4`, tree `c8b2c66edf1a816a09f6e4fcd0fcc74ef8093bee`. Examined all 42 open PRs numbered #85–126 at the pinned heads below; historical integrated stacks were not replayed. Two isolated local Git branches were created using each PR's exact base-to-head patch. This is a source rehearsal, not a production merge approval.

| Lane | Result | Local tree |
| --- | --- | --- |
| Before core extraction | 39/39 selected PRs applied; hold #96, #104, #107 | `c7136d949bad8dbf39c047aaae712b748e8d6efa` |
| Core extraction first | 34/42 applied, 8 source conflicts | `794e7129954ce92b0d5e75862596999cfa6f566e` |

**Recommendation:** review the passing pre-extraction lane first as an integration reference (not as a single merge). Review individual PRs in dependency order. Have the core-refactor owner and relevant feature owners reconcile the eight conflicts, retain both sets of requirements, update old test extraction assumptions, and repeat the complete suite before accepting any all-queue candidate. Native Windows Electron checks remain a separate gate.

## Merge map and replay instructions

Use a disposable clone at the pinned main. Generate each patch with `https://github.com/OnTheOppBlockz/sultan-browser/compare/<base SHA>...<head SHA>.diff` (or `git diff <base SHA>...<head SHA>` with those objects fetched). Apply using `git apply --3way --index --whitespace=nowarn`, commit each successful patch individually. The #104 and #107 bases are #96, and #122 is based on #114: avoid reapplying parent changes. If only HANDOFF-LOG.md conflicts, retry excluding that path and append that patch's newly added log lines under a PR-specific heading; preserve prior notes. No source conflict was resolved by blindly taking either side.

Lane A sequence: #85–126 ascending, except #96/#104/#107 held and #91 applied last. #91's Windows checklist overlapped #112; both additions were kept and the #91 pre-#112 behavioral baseline labeled explicitly. Lane B sequence: #96 → #104 → #107, then remaining PRs ascending. Failed source patches were rolled back entirely (including otherwise clean files). Both lanes are local only; tree IDs identify the tested content, not published commits.

| PR | Pinned base | Pinned head | Lane A | Lane B |
| --- | --- | --- | --- | --- |
| [#85](https://github.com/OnTheOppBlockz/sultan-browser/pull/85) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `6586f5e73e4c75b20aea2e6f383ba16524900ee4` | applied | applied (handoff notes appended) |
| [#86](https://github.com/OnTheOppBlockz/sultan-browser/pull/86) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `90e4b60c107cd24f6b303caa6fb9e9ce8c73836d` | applied | conflict: main.js |
| [#87](https://github.com/OnTheOppBlockz/sultan-browser/pull/87) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113` | applied (handoff notes appended) | conflict: renderer.js |
| [#88](https://github.com/OnTheOppBlockz/sultan-browser/pull/88) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `2632566bdb97b2a1554ead981b8600f25e6d378e` | applied | conflict: renderer.js |
| [#89](https://github.com/OnTheOppBlockz/sultan-browser/pull/89) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `08d2807db16981aaa1fb5809676cd9e7ea884b5a` | applied | applied |
| [#90](https://github.com/OnTheOppBlockz/sultan-browser/pull/90) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `6787e19f7f81cbdeee6546f5f485f99929f68004` | applied | applied |
| [#91](https://github.com/OnTheOppBlockz/sultan-browser/pull/91) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `f51de4b81df637b181a52baf0934556332d02c2a` | applied (both checklist additions preserved, prior behavior explicitly marked) | conflict: renderer.js |
| [#92](https://github.com/OnTheOppBlockz/sultan-browser/pull/92) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `8905890c9774af873003448b94f3e1c0188fe60b` | applied | applied |
| [#93](https://github.com/OnTheOppBlockz/sultan-browser/pull/93) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `5a9810c399a9f1037cb130ea69d193b3e6583e7c` | applied (handoff notes appended) | conflict: renderer.js |
| [#94](https://github.com/OnTheOppBlockz/sultan-browser/pull/94) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `d7ea72ddf190d7841d35110ba3f997cd502617c7` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#95](https://github.com/OnTheOppBlockz/sultan-browser/pull/95) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `c9d54a326f4ddc4d850968bece4732d4e17fbb35` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#96](https://github.com/OnTheOppBlockz/sultan-browser/pull/96) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` | held | applied |
| [#97](https://github.com/OnTheOppBlockz/sultan-browser/pull/97) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `fcd5631914cfc417ef859803ba39f2d062aba8a0` | applied | applied |
| [#98](https://github.com/OnTheOppBlockz/sultan-browser/pull/98) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `c96188bb0020c97ebc7d14fd7995383fe4074490` | applied | applied |
| [#99](https://github.com/OnTheOppBlockz/sultan-browser/pull/99) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `44a0d0b6d6338e19c42ce876effa4e8400f386e8` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#100](https://github.com/OnTheOppBlockz/sultan-browser/pull/100) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `4b812c7749633986853a9f1e8256270c2bc9c039` | applied | applied |
| [#101](https://github.com/OnTheOppBlockz/sultan-browser/pull/101) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `b48e7b45619e157b2ff25abfa80342f909cf0135` | applied | applied |
| [#102](https://github.com/OnTheOppBlockz/sultan-browser/pull/102) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `c5a03544f4ba55b61be268f5e03cf47d8779ffa0` | applied | applied |
| [#103](https://github.com/OnTheOppBlockz/sultan-browser/pull/103) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `52649dad929638de559cccf6412ecfa3786c2ae4` | applied | applied |
| [#104](https://github.com/OnTheOppBlockz/sultan-browser/pull/104) | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` | `1648939e005eaddbed5880f79d517e22c6b0d23b` | held | applied |
| [#105](https://github.com/OnTheOppBlockz/sultan-browser/pull/105) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `e225114e34bf2d2bb4971edf0b27b26118142a34` | applied | applied |
| [#106](https://github.com/OnTheOppBlockz/sultan-browser/pull/106) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `7c70652de9477687a965dad95569a578b9ba8e68` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#107](https://github.com/OnTheOppBlockz/sultan-browser/pull/107) | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` | `70d59ed8e38bb9e516339963d1fbd2b8e337cbb4` | held | applied |
| [#108](https://github.com/OnTheOppBlockz/sultan-browser/pull/108) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `c5b3bc8277225ca9cfc073d91d47d844ad8c9355` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#109](https://github.com/OnTheOppBlockz/sultan-browser/pull/109) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `d67fc71e81b452e79f1ae559d1cb80c1d148132f` | applied | applied |
| [#110](https://github.com/OnTheOppBlockz/sultan-browser/pull/110) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `28eb15c2346425e18be9b2fd4309340e1e4ebb6b` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#111](https://github.com/OnTheOppBlockz/sultan-browser/pull/111) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `621038c48f14cab8fecdd778ec575df58bc0bdcd` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#112](https://github.com/OnTheOppBlockz/sultan-browser/pull/112) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `c42951b1dc83b1efd068e6af1afec5ed30ef5ecd` | applied | applied |
| [#113](https://github.com/OnTheOppBlockz/sultan-browser/pull/113) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `3b47dacd40e957389c289d82648f0076ac343e10` | applied | applied |
| [#114](https://github.com/OnTheOppBlockz/sultan-browser/pull/114) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `b403c5a9de2f67bcb79e947482f753b50b6ede08` | applied | applied |
| [#115](https://github.com/OnTheOppBlockz/sultan-browser/pull/115) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `86e6727d985301998a181ef7486a4e4493137583` | applied | applied |
| [#116](https://github.com/OnTheOppBlockz/sultan-browser/pull/116) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `3d66f6b3ad35961da05dc31017fdb83c15d28c60` | applied | applied |
| [#117](https://github.com/OnTheOppBlockz/sultan-browser/pull/117) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `3640a6a3adbba4c7f82304d91ebf067699c44b12` | applied | applied |
| [#118](https://github.com/OnTheOppBlockz/sultan-browser/pull/118) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `bff38db975d102b86786a4073df4e025ec6ae489` | applied | conflict: renderer.js |
| [#119](https://github.com/OnTheOppBlockz/sultan-browser/pull/119) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `0ad40cefa1df896622ebc597872a9cfca0225f47` | applied (handoff notes appended) | conflict: renderer.js |
| [#120](https://github.com/OnTheOppBlockz/sultan-browser/pull/120) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `5bd09b131a93364c5b9d00cf5b9e078f514a18dc` | applied | applied |
| [#121](https://github.com/OnTheOppBlockz/sultan-browser/pull/121) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `aaa2d54bddd46c76a4a11cf7335f9600a6562596` | applied | applied |
| [#122](https://github.com/OnTheOppBlockz/sultan-browser/pull/122) | `b403c5a9de2f67bcb79e947482f753b50b6ede08` | `7a86b4581097ae80e1cd2aab80d2cf5316f63b34` | applied (handoff notes appended) | applied (handoff notes appended) |
| [#123](https://github.com/OnTheOppBlockz/sultan-browser/pull/123) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `250cd4dbfafd3d1522c2a9c6dc63a9f68213cc5d` | applied | applied |
| [#124](https://github.com/OnTheOppBlockz/sultan-browser/pull/124) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `d9b69cf1a90737c103ab03a732f2666126b2581e` | applied | applied |
| [#125](https://github.com/OnTheOppBlockz/sultan-browser/pull/125) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `33bef4f7d9b21f557790a181f8bc04ec420ac4e5` | applied | applied |
| [#126](https://github.com/OnTheOppBlockz/sultan-browser/pull/126) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `71dd5e2420961ffb0ab2b61f41aa33b615272879` | applied | conflict: renderer.js |

## Lane A test evidence

Node 24.24.0, Linux, headless Chromium 138.0.7204.0 with simulated Electron services. All 43 selected commands exited zero. Static sign-off individually reported 143 pass, 0 fail, 0 missing, 0 blocked. The package manifest's literal file paths all exist, including `local-qr.js`; this is not a packaged installer. All 55 locales passed build/completeness (English plus 54 locale files). Test-only QR reference dependencies were installed outside the repository. No runtime dependency or release/version change.

| Command | Result | Seconds |
| --- | --- | ---: |
| `node tools/i18n-build.js` | pass | 0.3 |
| `node test/i18n-completeness.js` | pass | 0.6 |
| `node test/astra4-signoff.js <new-output-dir> --static-only` | pass | 16.5 |
| `node --test test/bookmark-stress.js` | pass | 1.2 |
| `node test/local-qr.js <chrome> <zxing> <qrcode>` | pass | 2.5 |
| `node test/site-search.js <chrome>` | pass | 1.7 |
| `node test/local-math.js <chrome>` | pass | 1.0 |
| `node test/local-ranking.js <chrome>` | pass | 1.1 |
| `node test/search-engines.js <chrome>` | pass | 2.9 |
| `node test/workspace-40.js <chrome>` | pass | 1.1 |
| `node test/restore.js <chrome>` | pass | 3.2 |
| `node test/reopen-group.js <chrome>` | pass | 2.0 |
| `node test/tab-management.js <chrome>` | pass | 14.4 |
| `node test/tab-overflow.js <chrome>` | pass | 4.4 |
| `node test/tab-search-selection.js <chrome>` | pass | 2.5 |
| `node test/tab-cleanup.js <chrome>` | pass | 2.4 |
| `node test/tab-preview-scale.js <chrome>` | pass | 0.8 |
| `node test/group-contrast.js <chrome>` | pass | 0.5 |
| `node test/alert-contrast.js <chrome>` | pass | 0.5 |
| `node test/sidebar-contrast.js <chrome>` | pass | 0.5 |
| `node test/copy-page.js <chrome>` | pass | 1.0 |
| `node test/paste-go.js <chrome>` | pass | 1.3 |
| `node test/settings-locale-search.js <chrome>` | pass | 0.2 |
| `node test/settings-recovery.js <chrome>` | pass | 2.7 |
| `node test/site-zoom.js <chrome>` | pass | 1.0 |
| `node test/site-info.js <chrome>` | pass | 2.3 |
| `node test/print-accessibility.js <chrome>` | pass | 6.1 |
| `node test/picture-in-picture.js <chrome>` | pass | 2.2 |
| `node test/pip-window.js <chrome>` | pass | 0.6 |
| `node test/media-sources.js <chrome>` | pass | 1.0 |
| `node test/download-states.js <chrome>` | pass | 1.2 |
| `node test/downloads-ui.js <chrome>` | pass | 1.1 |
| `node test/page-export.js <chrome>` | pass | 0.6 |
| `node test/bookmark-bar-focus.js <chrome>` | pass | 0.1 |
| `node test/start-dial-focus.js <chrome>` | pass | 0.1 |
| `node test/start-recent-focus.js <chrome>` | pass | 0.1 |
| `node test/start-payload.js <chrome>` | pass | 0.1 |
| `node test/keyboard-panel-walk.js <chrome>` | pass | 4.4 |
| `node test/recently-closed-contract.js <chrome>` | pass | 0.1 |
| `node test/reader.js <chrome>` | pass | 1.2 |
| `node test/panel-keys.js <chrome>` | pass | 2.9 |
| `node test/appearance.js <chrome>` | pass | 12.3 |
| `node test/appearance-locales.js <chrome>` | pass | 26.3 |

The QR suite independently decodes all 40 versions and checks independent reference matrix equality, Unicode, length boundaries, packaging, 55 locale labels, actual rendered canvas, explicit invocation, zero network/clipboard writes and dismissal. The tab/workspace suite verifies 40 tabs; bookmark stress verifies 10,000 nested links. Appearance tests include all 55 languages. The tests exercise Chromium/web harnesses and fake native APIs, not real native operating-system behavior.

## Lane B findings

The exact same literal package manifest check passed. Of nine selected commands, eight passed and the static sign-off command returned 1. Its breakdown was 155 pass, 1 fail, 1 missing. Settings-validation had 59/60 subtests pass; the remaining fresh settings-load test failed because its source extraction expected `function loadSettings(` in `main.js`, which the refactor moves. This is a harness incompatibility, not evidence that native persistence works or fails. The print accessibility suite is absent because #87 could not be applied. Do not waive either check.

| Command | Result |
| --- | --- |
| local-math | pass |
| site-search | pass |
| bookmark-stress | pass |
| i18n-build | pass |
| i18n-completeness | pass |
| static-signoff | fail (see above) |
| tab-management | pass |
| tab-overflow | pass |
| paste-go | pass |

The eight source conflicts requiring owner review: #86 lock/export invalidation (main.js; reserved security boundary), #87 print dialog accessibility, #88 workspace reopening, #91 confirmed PiP state, #93 background tab search refresh, #118 Unicode recently-closed matching, #119 stale bulk-close commands, and #126 offline QR integration (all seven in renderer.js). The #126 encoder is independently tested on its existing draft branch; after the core split, Astra 6 should rebase the UI wiring on the approved refactor rather than choose one side of overlapping edits.

## Rollback and acceptance gates

- Keep main unchanged; discard a failing local branch, or undo a single rehearsal commit on that branch. If a reviewed feature later needs a revert, use the normal maintainer PR flow. Do not amend merged history.
- Preserve the existing integrated #56/#68/#83 work, review older overlapping PRs for duplication rather than replaying them.
- Re-run the listed commands, the complete visual/accessibility sign-off and real Windows smoke/checklist after every owner-approved conflict resolution; verify lock and export cancellation, PiP size and state, downloads, IME, clipboard, persistence, real guest behavior and native packaging. No native result is asserted here.
- P3 items 19–22 and review deliverable 24 have evidence. Item 23 has an extensive local integration rehearsal, but the complete all-queue candidate cannot be accepted until the source conflicts and native gate are cleared. Keep P3 blocked, not falsely marked done.
