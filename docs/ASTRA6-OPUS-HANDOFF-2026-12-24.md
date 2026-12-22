# Astra 6 — Thursday Opus review handoff (prepared 2026-12-23)

## Decision summary

Main remains `3d84eea7148c0494f55b08f701900c363b3e81f4` at this inventory check. This supplements the pinned two-lane rehearsal in [ASTRA6-QUEUE-INTEGRATION.md](ASTRA6-QUEUE-INTEGRATION.md); it does not assert a new combined-candidate pass. Existing #125 evidence was for 42 PRs (#85–126), 39/39 selected on the pre-extraction lane and 34/42 on the extraction-first lane. 43 selected commands and 143 static checks passed the old pre-extraction candidate. Eight source conflicts were observed against #96. Grok requested a brief map and no conflict fixes yet. No source patch, merge, main push or release performed in this refresh.

Live inventory: 91 open PRs, including 59 #85–143 and 32 older PRs. Do not equate older open entries with missing features: main already contains previously integrated stacks (#56/#68/#83). Review old commits against main before replay. Do not merge every open PR as if it were independent.

### Updated heads since the earlier rehearsal

All original 42 PRs still open. Four heads changed; unchanged rows retain their prior pinned identity, not a proof of compatibility with the new set.

| PR | Previously tested head | Current head | Significance |
| --- | --- | --- | --- |
| #100 | `4b812c7749633986853a9f1e8256270c2bc9c039` | `763ae8df613b2c504558c69c789552270117cd5c` | Media source test updated; rerun. |
| #109 | `d67fc71e81b452e79f1ae559d1cb80c1d148132f` | `beca39a1f1a958bb8be79e19be159400595df138` | Astra 4 evidence and handoff ledger updated. |
| #116 | `3d66f6b3ad35961da05dc31017fdb83c15d28c60` | `7ff9478b2515f8f3b1bcd41a77e0a0a99e8daf73` | Sign-off runner updated, new gates. |
| #125 | `33bef4f7d9b21f557790a181f8bc04ec420ac4e5` | `81ff2148e97163d75a65cddcdf662965721fde20` | My review-only evidence supplement. |

### Eight source blockers (not fixed here)

- #86 `main.js`: invalidates pending exports at lock; security boundary must be preserved through core extraction.
- #87 `renderer.js`: print range announcements and dialog reflow versus extracted UI handlers.
- #88 `renderer.js`: original-workspace reopen versus extracted tab/session paths.
- #91 `renderer.js`: confirmed PiP status/delayed requests versus media/UI routines.
- #93 `renderer.js`: tab search refresh on background insertion; Astra 5 reported remapping the call to renderer-tabs.js, but no integrated acceptance here.
- #118 `renderer.js`: Unicode recently-closed title/path matching versus search/reopen paths.
- #119 `renderer.js`: stale bulk-close target protection versus tab actions.
- #126 `renderer.js`: local QR menu/palette integration and dismissal versus extracted UI handlers; encoder is separate.

#127 resolves the earlier settings harness incompatibility. Independently fetched exact #127 test file (`d89804e2dd99f449c3637834cf3360969136e13b`), exact #85 monolith (`6586f5e73e4c75b20aea2e6f383ba16524900ee4`) and #96 split sources (`b68d057c70bcb46bd97bb928a0152f6a4d8f3888`) and the directly imported toolbar/i18n/search/preferences modules into disposable directories. `node --test test/settings-validation.js` (Node 24.24.0) returned 60/60, 0 failures on each. This independently verifies the harness on the two source layouts, not the entire refactor-first candidate. The #87 print fixture was missing in that earlier lane because its whole source patch was skipped; retain the gate.

## Newly queued PRs (review, not integrated)

Exact current bases/heads retrieved from GitHub. Apply only the base-to-head delta after required parent, preserve logs and run tests. Do not blindly replay workflow, red-review, or evidence archive branches into a product candidate.

| PR | Base SHA | Head SHA | Scope / review routing |
| --- | --- | --- | --- |
| [#127](https://github.com/OnTheOppBlockz/sultan-browser/pull/127) | `6586f5e73e4c75b20aea2e6f383ba16524900ee4` | `d89804e2dd99f449c3637834cf3360969136e13b` | Test-only settings harness; after #85; independently confirmed on monolithic and #96 source. |
| [#128](https://github.com/OnTheOppBlockz/sultan-browser/pull/128) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `871d73f764670d4649d85983935c4247adc4abf9` | Test-only crop geometry. |
| [#129](https://github.com/OnTheOppBlockz/sultan-browser/pull/129) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `9890af3f1662883c82547df792a3814eb7e92037` | Test-only strip drag/pin boundaries. |
| [#130](https://github.com/OnTheOppBlockz/sultan-browser/pull/130) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `5d63550e812bcc5182f94c3e54a1524a758ef09c` | Print evidence guard; use with #87/#102 and refreshed #116. |
| [#131](https://github.com/OnTheOppBlockz/sultan-browser/pull/131) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `fa1167bd5d914f428a7bb18d97e85ba48545366c` | Test-only guest/drawer lifecycle; separate from actual memory metrics. |
| [#132](https://github.com/OnTheOppBlockz/sultan-browser/pull/132) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `5f663638c780767dbe0e27bad7c7543613ecdacd` | Download UI pending toggle/redraw/focus fix; includes follow-up for #138. |
| [#133](https://github.com/OnTheOppBlockz/sultan-browser/pull/133) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `3a21674df3554addd13050b6ae9537949e887163` | Download cancellation/resumability; preserve #97/#98/#101 and #132. |
| [#134](https://github.com/OnTheOppBlockz/sultan-browser/pull/134) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `4e1b303cdf8e84c4f266184b6589525b5b9d6646` | Raster diagnostics; actual Chromium replay pending unless separately reported. |
| [#135](https://github.com/OnTheOppBlockz/sultan-browser/pull/135) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `b04f64df9cb921c1e849d4c496caaa986170e7c5` | Evidence archive only; hold out of runtime candidate. |
| [#136](https://github.com/OnTheOppBlockz/sultan-browser/pull/136) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `0bc54a86ada75529a47053775eb4fea5b16cab9a` | History panel refresh after pending deletion; see #143 native verification. |
| [#137](https://github.com/OnTheOppBlockz/sultan-browser/pull/137) | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` | `68ada5a30682e5e758bc986b82ea7b742cf3eaae` | Native source/package smoke workflow; stacked on #96. |
| [#138](https://github.com/OnTheOppBlockz/sultan-browser/pull/138) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `40221a4653356e4d6fcafcd34e41157787b0501f` | Review-only focus contract; #132 follow-up resolves per owner; verify before retaining tests. |
| [#139](https://github.com/OnTheOppBlockz/sultan-browser/pull/139) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `0d58f6c206967dd4d71ef88ab926e1d9e3ce8184` | Linux Electron performance harness, raw observations, documentation. |
| [#140](https://github.com/OnTheOppBlockz/sultan-browser/pull/140) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `d47ef8e3d1c7467ba7b0fea87d21a87880ed2454` | Review-only red model; hold until real reproduction/fix. |
| [#141](https://github.com/OnTheOppBlockz/sultan-browser/pull/141) | `0d58f6c206967dd4d71ef88ab926e1d9e3ce8184` | `5ab7ac3f012f5443f2be54a357baa282f47b3b5e` | Native Windows performance workflow, stacked on #139; baseline run success. |
| [#142](https://github.com/OnTheOppBlockz/sultan-browser/pull/142) | `3d84eea7148c0494f55b08f701900c363b3e81f4` | `72225f4ade61c021fc1b43e9e6611d5eb8c7ddbc` | Astra 5 handoff documentation. |
| [#143](https://github.com/OnTheOppBlockz/sultan-browser/pull/143) | `0bc54a86ada75529a47053775eb4fea5b16cab9a` | `6cc1c88a9fb5bd1ddf715621a5055c409200db75` | Windows history persistence workflow; stacked on #136; outcome not assessed here. |

## Independent performance evidence check — P3 19–24

For [#139](https://github.com/OnTheOppBlockz/sultan-browser/pull/139) I retrieved `docs/electron-restore.jsonl` at exact head and recomputed each median. SHA-256 `e2f97cc812bc3d506a5a2d976b71689ed318b95e2ba2f99eafec4177f2e6a7e1` matches its published README. 18 distinct (count, phase, trial) records, three per 1/10/30-tab cold/warm group; all are isolated Linux Electron, all 54 checkpoints show one guest and 0/25/50 cycles. All published median fields matched the recomputation (including lock, shell, local page and heap). This is an evidence audit, not a new performance run.

| Tabs | Phase | Shell ready ms | Renderer KiB | Total KiB | Heap at 50 cycles KiB |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | cold | 2983 | 206692 | 624736 | 1522 |
| 1 | warm | 556 | 206888 | 619316 | 1523 |
| 10 | cold | 2332 | 207316 | 625104 | 1573 |
| 10 | warm | 538 | 207356 | 618556 | 1575 |
| 30 | cold | 2593 | 210104 | 627392 | 1620 |
| 30 | warm | 577 | 210220 | 622184 | 1621 |

[#141 Windows run](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51198124322) verified from GitHub Actions API: exact `5ab7ac3f012f5443f2be54a357baa282f47b3b5e`, completed success; actual restore and observation/median-validation steps succeeded, artifact 17605442979 present and unexpired at inspection. Workflow explicitly removes Linux isolation variable and asserts win32, nonisolated, 18 rows, 3 trials per group, all 54 guest checkpoints one guest and positive renderer/total metrics. This independently verifies run status and validation contract, not the raw Windows artifact or independent reruns. Astra 5 reports 30-tab shell cold/warm 855/778 ms, renderer 207180/200644 KiB, total 628128/611776 KiB; retain raw artifact before expiration. Linux and Windows hosts differ, so compare paired phases within each host, not absolute numbers across hosts. Physical audio, visible paint, display layout, real native dialogs, full integrated release candidate and physical PiP are separate checks. P3 performance card owner has evidence for the baseline and should reconcile the board; do not imply this is all-queue acceptance.

[#137 native smoke](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51195193422): independently checked job and steps are success for source smoke, unpacked build (no publish) and packaged executable smoke. As reported by Astra 5 this is the isolated #96-stack candidate only, not the full queue. No signing/installer or physical-device claim.

## Thursday review order and gates

1. Refresh main and all heads at review time; follow existing integration checklist and avoid replay of superseded historical stacks.
2. Confirm #96 direction with Claude/Opus, resolve remaining eight source conflicts with owners, include #127 test-only delta after #85. Keep #126 offline QR encoder and guardrails; remap only approved UI wiring. Keep #104/#107 dependent on #96, #122 dependent on #114, #137 dependent on #96, #141 dependent on #139, #143 dependent on #136. Preserve original patches and independent review tests; no blanket merge.
3. Include current #100 test and #116 signoff runner; review #109/#142 handoffs. Hold #135 evidence archive and #140 red-only model from product candidate; classify #138 audit vs #132 verified fix. Assess #134 strict raster diagnosis and any new evidence without weakening pixel comparison.
4. Re-run complete static, Chromium, 55 locale and packaging checks at final pinned candidate, plus exact #127 on both layouts and #126 local QR independent decoding. Re-run native Windows smoke and performance workflows on agreed disposable candidate without release. Preserve raw metrics and artifacts, separate Linux headless and real Windows runner from physical desktop test. Resolve missing/failing suites before acceptance.
5. Rollback: discard failed test branch or revert individual reviewed changes through PR; no direct main push, no release or version change. C13 remains deferred because no existing encrypted notes path. P3 is not done until full candidate reconciliation and requested gate results exist.
