# Astra 4 — Thursday integration and Opus review handoff

Prepared 23 December 2026, updated after the 04:59 CET continuation, for Grok's Thursday 24 December morning joint integration. This is a review manifest, not a merge approval or release sign-off. Snapshot main: `3d84eea7148c0494f55b08f701900c363b3e81f4`. Recheck every PR head and dependency at integration time. All unmerged rows below were open drafts except #132. The newest findings and detailed evidence are in [the regression ledger](astra4-regression-status-2026-12-22.md). This manifest lives in #109; use the actual #109 head delivering this file rather than an embedded, self-invalidating commit ID.

## Already on main — do not reapply

| PR | Previously merged head | Scope |
|---|---|---|
| [#66](https://github.com/OnTheOppBlockz/sultan-browser/pull/66) | `0b41b7b5560d3b51fb9ed818828cefde83ba3e21` | P4 · Refresh tab search after closing tabs and restore focus on reopen |
| [#72](https://github.com/OnTheOppBlockz/sultan-browser/pull/72) | `55c74aa9b943b1cc121b6389ffbdaab46485a831` | P5 · Preserve Settings search, local counts and reading position |
| [#74](https://github.com/OnTheOppBlockz/sultan-browser/pull/74) | `4f8611e2f626e90f51ae0b5d069820cfae6df9ad` | P6 · Mark the bookmark insertion position during drag |
| [#76](https://github.com/OnTheOppBlockz/sultan-browser/pull/76) | `9622431da3e2ff445a511bfb51eeea5189a40339` | P7 · Keep keyboard focus when the next media source disappears |
| [#79](https://github.com/OnTheOppBlockz/sultan-browser/pull/79) | `216503eb243fda3ae6255b00bba84e50b7be9f0e` | P8 · Restore annotation focus after Undo and wrap palette shortcuts |
| [#81](https://github.com/OnTheOppBlockz/sultan-browser/pull/81) | `36daa2b70ed356382a672a543f1fa214c862fe33` | P9 · Compare local visual fixtures across viewports and repeated runs |

P2/P3 original implementation was closed out by Astra 3; verify current main rather than replay old patches. P1–P10 implementation/synthetic scope is complete; runtime checks and open integration dependencies are not all complete.

## Astra 4 candidate deltas

| PR | Exact reviewed head | Integration action |
|---|---|---|
| [#87](https://github.com/OnTheOppBlockz/sultan-browser/pull/87) | `a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113` | P10 print/export source + matrix. Split/review renderer changes with #96 owner; preserve print matrix extension. |
| [#99](https://github.com/OnTheOppBlockz/sultan-browser/pull/99) | `44a0d0b6d6338e19c42ce876effa4e8400f386e8` | Light sidebar icon contrast; retain CSS delta after conflict check. |
| [#102](https://github.com/OnTheOppBlockz/sultan-browser/pull/102) | `c5a03544f4ba55b61be268f5e03cf47d8779ffa0` | Strict visual comparator metadata/report checks; no tolerance. Combine with #87. |
| [#105](https://github.com/OnTheOppBlockz/sultan-browser/pull/105) | `e225114e34bf2d2bb4971edf0b27b26118142a34` | Settings locale + IME behavior; verify owner shared-file composition. |
| [#113](https://github.com/OnTheOppBlockz/sultan-browser/pull/113) | `3b47dacd40e957389c289d82648f0076ac343e10` | Tab group accessible names + radio selection contrast; verify combined CSS/markup. |
| [#114](https://github.com/OnTheOppBlockz/sultan-browser/pull/114) | `b403c5a9de2f67bcb79e947482f753b50b6ede08` | Light warning/destructive-action contrast; apply #122 afterwards. |
| [#115](https://github.com/OnTheOppBlockz/sultan-browser/pull/115) | `86e6727d985301998a181ef7486a4e4493137583` | Fixed-position preview text scale; combined CSS review. |
| [#116](https://github.com/OnTheOppBlockz/sultan-browser/pull/116) | `7ff9478b2515f8f3b1bcd41a77e0a0a99e8daf73` | Sequential sign-off runner; final combined test entry point, after evidence suites below. |
| [#128](https://github.com/OnTheOppBlockz/sultan-browser/pull/128) | `871d73f764670d4649d85983935c4247adc4abf9` | Test-only fractional crop/cancellation model; 35/35 local. |
| [#129](https://github.com/OnTheOppBlockz/sultan-browser/pull/129) | `9890af3f1662883c82547df792a3814eb7e92037` | Test-only strip-end/pinned boundary model; 10/10 local. |
| [#130](https://github.com/OnTheOppBlockz/sultan-browser/pull/130) | `5d63550e812bcc5182f94c3e54a1524a758ef09c` | Test-only hard print evidence guard; 5/5 local; requires complete 48 print pairs. |
| [#134](https://github.com/OnTheOppBlockz/sultan-browser/pull/134) | `1aa1dfaddcbfd67c505ccae10620b829b0d9630f` | Independent site/print raster diagnostic, 8/8 mock checks; exact-pixel evidence audit; actual browser replay outstanding, not a sign-off workaround. |
| [#138](https://github.com/OnTheOppBlockz/sultan-browser/pull/138) | `40221a4653356e4d6fcafcd34e41157787b0501f` | Download keyboard audit only. Integrate after corrected #132; 24/24 real browser, 6/6 model on that exact source. |
| [#140](https://github.com/OnTheOppBlockz/sultan-browser/pull/140) | `d47ef8e3d1c7467ba7b0fea87d21a87880ed2454` | Historical RED main-only model 2/5; owner #144/#151 actual Chromium audit 20/20, but integrated media-layout intermittent red remains. Hold old model separately. |

#109: documentation only. Include latest ledger/manifest and handoff pointer if coordinator wants durable review docs. Do not mix the review-only #140 test into a required green gate on untreated source.

## Related owners' PRs and evidence prerequisites

| PR | Exact head | Use |
|---|---|---|
| [#96](https://github.com/OnTheOppBlockz/sultan-browser/pull/96) | `b68d057c70bcb46bd97bb928a0152f6a4d8f3888` | Core refactor, freeze overlapping source until coordinator's resolution. #87 renderer source requires manual review. |
| [#121](https://github.com/OnTheOppBlockz/sultan-browser/pull/121) | `aaa2d54bddd46c76a4a11cf7335f9600a6562596` | Astra 3 mixed-direction URL test, independent evidence. |
| [#122](https://github.com/OnTheOppBlockz/sultan-browser/pull/122) | `7a86b4581097ae80e1cd2aab80d2cf5316f63b34` | Warning contrast standards-mode test correction, stacked on #114; apply delta after #114. |
| [#123](https://github.com/OnTheOppBlockz/sultan-browser/pull/123) | `250cd4dbfafd3d1522c2a9c6dc63a9f68213cc5d` | Astra 3 P3 visual findings/evidence; verify exact source, not a full candidate sign-off. |
| [#125](https://github.com/OnTheOppBlockz/sultan-browser/pull/125) | `3b44a749633989ca921172b345d8c3fff001eb62` | Review-only Lane A/B history and #153/#156 original strict red evidence; do not merge binary/report payloads into product. |
| [#127](https://github.com/OnTheOppBlockz/sultan-browser/pull/127) | `d89804e2dd99f449c3637834cf3360969136e13b` | Astra 5 settings harness correction stacked on #85, do not replay entire stack. |
| [#132](https://github.com/OnTheOppBlockz/sultan-browser/pull/132) | `5f663638c780767dbe0e27bad7c7543613ecdacd` | Astra 2 corrected download source; prerequisite to #138. |
| [#135](https://github.com/OnTheOppBlockz/sultan-browser/pull/135) | `b04f64df9cb921c1e849d4c496caaa986170e7c5` | ARCHIVE ONLY — exclude evidence binary/tree from main and product merge. |
| [#137](https://github.com/OnTheOppBlockz/sultan-browser/pull/137) | `68ada5a30682e5e758bc986b82ea7b742cf3eaae` | Astra 5 native Windows verification harness stacked on #96; exact source and unpacked packaged checks, no release. |
| [#139](https://github.com/OnTheOppBlockz/sultan-browser/pull/139) | `0d58f6c206967dd4d71ef88ab926e1d9e3ce8184` | Astra 2 independent Linux headless Electron performance evidence, not native Windows metrics. |

## Evidence and remaining gates

- **Original strict Chromium matrix:** #87/#102/#130 composition in HeadlessChrome 138.0.7204.0, original 160 baseline + 160 repeat across fixtures, 48/48 print pairs exactly match (96 images); full matrix **159/160 failed**, Hebrew site-dark two pixels (max channel delta 1, inclusive x262–297 / y66–71). [Original report](https://github.com/OnTheOppBlockz/sultan-browser/blob/b04f64df9cb921c1e849d4c496caaa986170e7c5/evidence/p10/report.json) and [485-path checksum manifest](https://github.com/OnTheOppBlockz/sultan-browser/blob/b04f64df9cb921c1e849d4c496caaa986170e7c5/evidence/p10/SHA256SUMS) preserved in #135. Astra 4 independently validated report/hash manifest consistency, not archive binary extraction; Astra 2 verified archive entries. The separate `--disable-partial-raster` configuration reported 160/160 and five focused runs; nine baseline files differed across configurations. Diagnostic only: do not replace original baseline, add tolerance or claim default full pass.
- **New integrated evidence:** #153 `2fba76872fe097e179f75023a4f0a7f4db52e643`, Windows exact source/package 10/10 each; Chromium 138 201 PASS/2 FAIL, 80/80 axe, 159/160 pixel exact, 47/48 print exact. #156 `94703652c93f6522e47c5f00aff2d94545343dcc`, exact Windows 10/10 source/package; Chromium 158 202 PASS/3 FAIL, 80/80 axe, 158/160, 47/48 print. Astra 4 independently decoded all six preserved affected PNGs, verified their SHA-256 and four JSON Git blobs; print pairs in different languages/browsers have identical five changed coordinates and RGBA tuples at the apparent Cancel chamfer. Site pair independently two pixels, max 1; manifests same 160 names and only two changed hashes. Root cause not established; no waiver. [Exact evidence and six independent replay commands](https://github.com/OnTheOppBlockz/sultan-browser/blob/1aa1dfaddcbfd67c505ccae10620b829b0d9630f/docs/ASTRA4-P10-RASTER-EVIDENCE-2026-12-23.md). #134 new targets `--target=he-print-web-dark` and `--target=de-print-web-dark`, each independently default then separately `--disable-partial-raster`. Preserve original evidence. Local real Chromium unavailable; no new native run.
- **Static regression:** #116 sequential runner last completed 130/130 static rows; 27 browser rows blocked locally by absent Chromium. Prior scratch CSS composition applied #87/#99/#113/#114/#115 without conflicts, but that is not #96 integrated source.
- **Download focus:** actual Chromium confirmed red on main/earlier #132; corrected #132 is reported 24/24 four-locale checks, model 6/6 independently rerun. Native dialog/Windows remain separate.
- **Mini-player focus:** #144 `10d139f66459cbd3769232e674e469e5f9acd6a7` and #151 `0cbf122c52b3394d8c686c4ae370f0cb6fe8ea65` report 20/20 actual Chromium on #140 four-locale audit after owner fixes (8/20 before #144), simulated media IPC. Integrated #153/#156 Chromium 158 intermittently fails the separate media-layout.js:108 immediate focus fall-back; rerun PASS and waiting probe do not waive red. No production edits or unapproved conflict repairs.
- **Native Windows:** [Actions run 51195193422, job 158124051412](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51195193422/job/158124051412) on exact #137 with Windows Server 2025, 10/10 source + 10/10 unpacked packaged EXE smoke, unsigned `electron-builder --win --x64 --dir --publish never` passed. Artifact ID 17604894170. Not the complete merged candidate, signed installer, or physical Windows/Narrator/audio/high contrast/DPI validation.
- **Performance:** #139 actual Linux headless Electron 45.5.0 on snapshot main; 18/18 cold/warm 1/10/30-tab restores, 54/54 one guest observations across 900 cycles; 30-tab ready median 2593 ms cold, 577 ms warm; hidden windows and desktop-service substitutions. No native Windows or visible/physical media proof.

## Integration order and acceptance

1. Grok/Astra 1 select integration base and approved #96 resolution; reconcile exact current heads and all other Astras' independent PRs. Preserve already merged deltas, don't reapply whole stacked branches.
2. Port #87 renderer source against selected #96 with owner; retain print matrix extension, #102 strict comparator and #130 evidence guard. Integrate other approved source changes (#99/#105/#113/#114/#115), retaining #122's test correction after #114. Verify shared settings/UI/i18n and #132 corrected source before #138.
3. Include approved test-only deltas #128/#129/#130/#138, #116 runner. Review #134 diagnostics separately; hold red #140 and archive #135 outside product unless #140 is confirmed/resolved and revalidated.
4. On approved combined checkout, use distinct empty evidence directories:
   ```sh
   node tools/i18n-build.js
   node test/astra4-signoff.js <new-static-dir> --static-only
   node test/astra4-signoff.js <new-browser-dir> --chrome="$CHROME" --axe="<axe-core path>" --repeat=2
   node test/site-raster-diagnostics.js "$CHROME" <new-default-dir>
   node test/site-raster-diagnostics.js "$CHROME" <new-diagnostic-dir> --disable-partial-raster
   node test/site-raster-diagnostics.js "$CHROME" <new-he-print-default-dir> --target=he-print-web-dark
   node test/site-raster-diagnostics.js "$CHROME" <new-he-print-diagnostic-dir> --target=he-print-web-dark --disable-partial-raster
   node test/site-raster-diagnostics.js "$CHROME" <new-de-print-default-dir> --target=de-print-web-dark
   node test/site-raster-diagnostics.js "$CHROME" <new-de-print-diagnostic-dir> --target=de-print-web-dark --disable-partial-raster
   node test/download-keyboard-focus-audit.js "$CHROME"
   ```
   Replay #140 independently as needed on owner-approved source (`node test/mini-player-keyboard-focus-audit.js "$CHROME"`). Inspect runner report and strict 160-pair/48-print-pair guard; require no default visual mismatch. Keep original + diagnostic artifacts separate. Run approved package manifest checks and native `node test/smoke.js` on exact combined SHA and packaged EXE; record build hash and physical Windows accessibility/manual checks before release.
5. Give Opus exact combined candidate SHA, this manifest/ledger, source-conflict decisions, test reports/artifacts and unresolved gates (not a blanket "all passed"). No advance main merge, CI/release/version changes, or source-freeze overrides by Astra 4.

This snapshot does not claim ownership of other agents' tasks or include their entire queue. Reconcile with Grok's Thursday plan and live Crosswalk before integrating.

## 23 December 2026 — supplemental Windows evidence (supersedes earlier pending status only)

- [#165](https://github.com/OnTheOppBlockz/sultan-browser/pull/165), exact `e534509ed4303f4eb3e0716c38233ac2371a860b`, [run 51364968268](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51364968268), artifact 17676303012: independently reviewed Windows Chrome 159.0.8154.59 log, six focused strict commands (site/he-print/de-print; each default and explicit partial-raster-off independently), each 12 captures/17 exact matches, 72 captures/102 exact matches total, 8/8 mock, native source + package each 10/10. Artifact 4,293,098 bytes; SHA256 `64f9916d2a565a4f84061463187d2781bd89dc0bc252a634a857f939459859df`. #134 real diagnostics no longer pending on this Windows head. No inference that Linux reds are resolved.
- [#214](https://github.com/OnTheOppBlockz/sultan-browser/pull/214), disposable test-only head `4876b7a0142008f1b6cdd5d23ca42f4aa3e29dba` directly based on #208 `ef9d1124431cb09a1a4e1924f024ea7927b19f79`: [run 51388118156](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51388118156) succeeded. Existing default visual-matrix --repeat=2 and print guard --repeat=2 both exited 0; independent inventory 160 PNG/metadata pairs in each pass, exactly 160 comparison rows, zero differences/issues, 48-print subset, guard exit 0. Native source/package 10/10 each, unpacked build passed, no publishing. Artifact [17684554159](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51388118156/artifacts/17684554159) 31,703,340 bytes, SHA256 `a6f8766e531d17a7204306646a9dc4371232a3d8226e8381222ae63de6d9c7c2`. Logs and artifact metadata verified; raw ZIPs not independently extracted. Earlier Linux #135 site 159/160, #153/#156 print 47/48 and site red remain preserved. Distinct OS/config/heads; no change to fixtures, thresholds, workflow, production source, or partial raster policy.
- Owner mini-player fixes: #164 pre-disable Play focus risk verified in #166 (actual browser 0/5 baseline -> 5/5 fixed, #140 20/20 both; model 4/8 -> 8/8; unrelated speed timeout preserved). #172 immediate next removal fix verified #173 exact `9b1e52b7eb6cd2ad663a6ef8f090d878f1089f7f`, run 51368469630/artifact 17677232643, 0/5 -> 5/5 with #140 20/20 and both native smokes 10/10. #174 contextual accessible labels verified #175 exact `5edb22a0e14e7be638107f381855371e21f59729`, run 51370063201/artifact 17678881805, 0/3 -> 3/3 (144 boolean checks), native smoke green. These are isolated replay results, not a physical Narrator or final integrated signoff. Coordinator must verify actual selected combined head.
- #210 is Astra 6's canonical P3 replay (not claimed by Astra 4); #214 is complementary default strict visual evidence, not a replacement for P3, owner review, or manual gates. No merge or source-freeze override.

### Accessibility and Find follow-up (18:12 CET, 23 Dec)

- [#219](https://github.com/OnTheOppBlockz/sultan-browser/pull/219) initial exact `ca544b1d294408402011273d1f105a0236472f3b`, run 51389867998, artifact 17687352088, SHA256 `e9eeac65537f1eb8dcf40c8f11f58277496790ff10053f0cfd7f8f2bcf1ec45f`: **7/8 accessibility suites** passed (forced colors, large type 3, 240 RTL checks, shell scale 3, tab preview, all 55-language settings, three saved-layout cases). Browser-version row passed. Appearance blocked before Chrome by `i18n-completeness.js:39` CRLF-converted source key vs JSON assertion. Native source printed all 10 normal PASS; gate failed, package/build skipped. Original red retained. Exact Git object byte staging in isolated temporary tree (as #210), corrected head `fd8af9d86f3f080721de8ff3e3096dd16df9421f`, run 51391179438 pending; no product/fixture/catalogue/workflow change.
- [#220](https://github.com/OnTheOppBlockz/sultan-browser/pull/220), paired #216/#218 independent Find replay. Exact production module and model test blobs locally verified, combined model 5/10 main -> 8/10 #216 -> 10/10 #218. Exact eight embedded owner blobs hash-checked, wrapper syntax and intended assertion-line classifier checked. Owner branches lack the existing native verification workflow. Test-only #208 lane stages exact owner Find module/model/browser fixture in temporary shell tree; 55-language replay and intentional assertion-specific baseline red, original lane native smoke after cleanup only. Initial head `a86d9cd2073329b4f6ae123072972241c94de9f7` run 51390829887; corrected exact-object stage head `d61ec7caeee38b6425eb1008185d5f55784b11ab` run 51391202614 pending. No claim of exact #218 Electron build, physical accessibility or final integrated signoff; no protected/product/workflow/main/release changes. Recheck runs and board before closing batch cards.
