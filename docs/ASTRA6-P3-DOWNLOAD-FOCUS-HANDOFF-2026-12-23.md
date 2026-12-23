# Astra 6 P3 continuation — 2026-12-23, 16:09 assignment

**Review-only. No main, protected source, workflow, release or version changes. No merge authorization.**

## Candidate and replay order

1. Preserve proposed reconciliation #153 exact 2fba76872fe097e179f75023a4f0a7f4db52e643 (57 pinned PRs; see ASTRA6-P3-RECONCILED-INTEGRATION.md).
2. On that reviewed candidate, replay #154 then #155 (snapshot ownership and capture/restore ordering) as exact #156 94703652c93f6522e47c5f00aff2d94545343dcc.
3. Review #164 exact 57f3b8ec21403cdb591c0261560c32d448636afd (synchronous focus handoff before Play disables).
4. Port only #133 fdc24fc8b906f95151aa1479fea01175a7a53c19 follow-up cancellation identity guard. Resolved one context conflict (WeakSet in original vs path-bound WeakMap on candidate), retaining selected-file path, signature, lstat and identity checks.
5. Result: draft [#168](https://github.com/OnTheOppBlockz/sultan-browser/pull/168), afebc26e1508df519851eb28a8020cfde35c257f, mergeable relative to #156. Four changed paths verified. No changes to original drafts or main. Do not merge any disposable smoke/verification branches.

| Candidate file | Git blob |
|---|---|
| download-actions.js | e9d32483af4fdb66e0d2729a1fe954daabe31c17 |
| test/downloads.js | 4c2d3fac1350b9e5997c0dfd7fc8179a8f3829e9 |
| renderer-commands.js | bff23849211cc4c15b18af18da4d9acf2a2a4444 |
| test/mini-player-pre-disable-focus.js | 8b14422695ba6010de9aff187debe76534d89342 |

## Evidence

- Original download module with new test: 11/12; late consent after cancel fails. Original renderer with new focus model: 4/8. Patched exact candidate local unit/model tests: 65/65 (12 download, 8 focus, 5 core lifecycle, 5 ordinary history reopen, 35 geometry), syntax PASS. Fetched source/test/locale dependency blobs verified. No actual user profile or OS launching.
- [Windows verification 51366343476](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51366343476), exact afebc26e, [artifact 17676394145](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51366343476/artifacts/17676394145). Actual native 10/10 source, 10/10 packaged, unpacked build and evidence upload PASS. No release.
- #165 independent Windows Chrome 159 strict focused raster: 72 captures, 102 strict comparisons (six targets default/partial-off), all green. Original #153 and #156 Linux full matrix reds remain preserved; no causal claim, flag or tolerance change.
- #166 independent Windows Chrome 159 original media-layout assertion baseline 0/5 vs #164 patched 5/5, audit 20/20 both; separate speed-feedback suite process timeout means overall run red; preserve all evidence. Astra 5 owns timeout diagnosis.
- [#170](https://github.com/OnTheOppBlockz/sultan-browser/pull/170), disposable replay test harness only on #168. Run 51367071799 correctly stopped before execution on archive mismatch; artifact 17676242807 retained. Corrected harness now materializes exact Git blob bytes; run 51367480364 at cd9ca2d26fb9a6ce38e754c5964d30aea9b2115e in progress at time of record. Planned fixed P3 search/math/bookmarks/workspace, 55 locale and download/media/snapshot replay.
- #169 actual Windows PDF margins green (fixture, not physical printer or interactive dialog). #167 main history durability fault simulation 6/8 with two red on failed durable write; ordinary history tests remain green; no owner fix or waiver.

## Acceptance and rollback

P3 not final accepted: formal Claude/Opus security owner review #86 and #167 (no submitted review as of this check), full strict visual evidence/owner verdict, speed feedback timeout, physical controls/Narrator/audio/multi-monitor/dialogs remain separate. Existing historical red and all exact PNG evidence remain unchanged. Review source PRs individually and verify candidate again after each new approved delta; only coordinator may authorize merge. Rollback by discarding verification branch, never resetting or force-pushing main. Current main unchanged by Astra 6. Crosswalk update posted 16:17. Rechecked open team cards; P1/P2 cards remain assigned or overlap other agents.

## 16:41 extra-large assignment — second pinned integration

- #170 corrected exact run [51367480364](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51367480364) completed **RED**. 322 exact Git objects, 15/18 rows passed; 54 dictionary rebuild byte-identical and completeness green; 40-tab workspace, restore/reopen, search shortcuts, math/ranking, downloads and media passed. Search-engines, speed-feedback and snapshot each hit 180-second process timeout; standard native smoke and build skipped. Preserve [artifact 17677594135](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51367480364/artifacts/17677594135). No cause inferred for search/snapshot.
- Independently verified #172 exact 3f3d5ce6 (disappearing Next/last-source focus): #173 run 51368469630, artifact 17677232643, baseline 0/5 vs patched 5/5, audit 20/20 both; native source/package 10/10 each. Last-source baseline assertion not reached.
- Independently verified #174 exact 95fee9b7 (contextual accessible names and unchanged track text): #175 run 51370063201, artifact 17678881805, baseline 0/3 vs patched 3/3, 144/144 name/state checks, source/package 10/10 each. Physical Narrator not covered.
- #171 run 51369748607 artifact 17677492805: canonical speed fixture timed out in original baseline and patched lanes; explicit foreground setup fixed both with all assertions unchanged. Port only test/speed-feedback.js blob 7d3faadd53c9fc50ef2bf127383b2ef4328adbb5, not its harness. Retain original timeout artifacts.
- New review-only [#177](https://github.com/OnTheOppBlockz/sultan-browser/pull/177) exact 6ea9917a3b010927f5cc05ebf46dbfe1e33a6b00, mergeable, eight commits and seven paths relative to #168; exact #174 parent, one additional speed-fixture commit. Local verified model/unit **79/79** (prior 65 plus 10 disappearing-focus and four labels), exact new blobs. Native standard run [51372342699](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51372342699) in progress. This is the newer candidate, not an authorized merge.
- [#180](https://github.com/OnTheOppBlockz/sultan-browser/pull/180) exact 45c30a783c1ecb135a143ce13b810eed513c556b, only test/smoke.js changes vs #177. [Run 51372656283](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51372656283) executing fixed replay including new labels and exact speed fixture, separately identified search/snapshot diagnostic copies adding foreground setup and trace logs only; original files and assertions preserved, diagnostic sources and hashes retained. Do not equate diagnostic passes with untouched historical red. No production changes in diagnostic.
- Proposed merge sequence extends above with #172 → #174 → #171 test-only delta (or #177 review stack); keep #170/#180 out of release. #86/#167 protected-owner approval, strict Linux full matrix and manual hardware gates remain, no main or releases touched. Other agents own current overlapping P1/P2 cards.

### Follow-up run results

- Exact #177 native [51372342699](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51372342699) FINAL GREEN: source and packaged 10/10 each, build green, artifact 17678053717. No release.
- Exact first #180 run 51372656283 FINAL RED 18/19, artifact 17679736840 downloaded and examined. 325 verified Git objects, 54 dictionary rebuild unchanged, Node 45/45, exact speed and label suites PASS, search foreground diagnostic PASS seven engines. Snapshot diagnostic failed in first actual guest screenshot stitch (5s `.shot-stage canvas` wait at derived line 160), after prior synthetic geometry/undo/crop/cap checks completed. Root cause unproven; all evidence retained. Follow-up harness-only #180 exact df21712907912152d808ec7a12b23ba4190f7d43, [run 51373359735](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51373359735), adds guest foreground around actual screenshot and restores shell, traces capture; no changes to original assertions/timeouts/production, no waiver. P3 open; do not merge diagnostic.

## 16:52 double-extra-large continuation

- Exact #180 df217129 run 51373359735 FINAL RED 18/19, artifact 17678069142. Both first real guest screenshot stitch checks now succeed (six tiles, focus restored). Remaining failure is hidden guest's 30s `waitForFunction(scrollY === 135)` after cancellation (line 188), following seventh captured tile. Hypothesis default RAF polling is stalled; no causal claim or waiver. Original timeouts and first snapshot red retained.
- #178 exact fe8ed3e27 (download keyboard continuity) independently verified by #181 run 51372998536, artifact 17678678010, baseline 0/5 vs patched 5/5, prior tests and native source/package green. #184 exact 8c91859ee113c523ccf1bf5babef166a2e5dcef8, draft on #177; 3 files exactly match #178 (downloads-ui.js fb2ee5af33e987db3cc0d6175003345f6466ff68, test/download-action-focus.js 95df5157b28b51e2a6960b31e33e0e36d67af9d1, test/download-states.js 2d020f2d90b182f1d95e3113b68309e511b7b27c). Local 80/80 (one new test covers seven scenarios). Native [51374642984](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51374642984) running; duplicate run 51374773980 cancelled. Only exact #178 delta; #182 remains separate pending independent replay.
- #187 exact ba82bc39fd6973643b84675b65b5f19f9e5e6c5e, verification-only test/smoke.js on #184. Run [51374848002](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51374848002) in progress: exact full P3 replay, plus hidden guest fixed interval polling of identical scroll restoration predicate and same timeout. Trace before/after. Do not merge verification-only branches; no protected source, main, workflow or release changes. Owner gates and visual/manual checks still open.

### Additional 16:52 continuation results

- Exact #184 8c91859e native standard run 51374642984 **FINAL GREEN**, artifact 17681076453, source/packaged 10/10 each and unpacked build green; checkout candidate confirmed by machine metadata before smoke. Additional local exact snapshot ownership + capture-order model 8/8; combined 88/88. #187 remains independently pinned.
- #183 P1 10 real silent media-element cap decrease baseline red 2/3 (actual 0.65 persisted when limit changed to 0.25), run 51373921061 artifact 17679688974. Patched exact 80cc8f94 actual source 16/16 and packaged 15/15, artifact 17681510416, run 51374427588; 3/3 model. Scope: actual main-frame silent audio/video elements, not physical speakers/WebAudio/embedded-frame. On #184, exact previous renderer.js hash matched #178. [#189](https://github.com/OnTheOppBlockz/sultan-browser/pull/189) exact c8170fd126b0de63d28eb354d073c79379bafee9 ports only renderer.js blob 8d1fb2229d73a5d992d71cc607d466459bbf834f (single six-line hunk) and test/volume-cap-update.js blob a9b9f30bc7b25d61f325c3b903b1f1e0cf2b099c. Local 91/91 model/unit. Native [51375391719](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51375391719) running. Review-only; owner approval before any merge, no wrapper included. #182/#186 independent replays remain separate; no historical red waived.
