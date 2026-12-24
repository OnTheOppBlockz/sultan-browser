# Visual and native verification status — 24 December 2026

This document records only repository pull-request metadata and GitHub Actions results as observed on 24 December 2026 (refreshed after the additional Windows replays). It is not a new test execution or a release authorization. GitHub compare reports the current `main` identical to `edf5d67213961e9c6f7b380b3b1fa8d4eb161feb`.

## Product candidate and prerequisites

- [#87](https://github.com/OnTheOppBlockz/sultan-browser/pull/87), original print accessibility change, is open and non-mergeable. [#248](https://github.com/OnTheOppBlockz/sultan-browser/pull/248) is the seven-file current-main port at `3ee30493b3ff77abeeb447686d656f85d4493ec1`. Its base is [#240](https://github.com/OnTheOppBlockz/sultan-browser/pull/240), Settings locale/IME fix at `084f40b93fa80a062e754748e8a3766b07cade4e`. Review the prerequisite before the dependent product port. Do not apply #87 and #248 together.
- [#245](https://github.com/OnTheOppBlockz/sultan-browser/pull/245) and [#250](https://github.com/OnTheOppBlockz/sultan-browser/pull/250) are verification-only. The #245 original head is not the successful takeover head. Neither verification wrapper is a product merge target. #245 records the exact 11-file candidate identity check against the corresponding product/test drafts.
- The historical warning, sidebar, tab-group and preview-scale fixes #114, #122, #99, #113 and #115 are marked merged in GitHub. The prior [#123](https://github.com/OnTheOppBlockz/sultan-browser/pull/123) review was recorded against an older Linux simulation baseline; use this new status record for current verification pointers rather than interpreting the older findings as freshly reproduced.

## Run evidence

| Run and checkout | Repository-reported scope | Independently observed job result |
| --- | --- | --- |
| [51456306931](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51456306931), `c335dab3d3812faf57d2c87a001299004a1792ff` | #235, current-main replacement for #137; native source and unsigned unpacked build/package smoke 10/10 each | Job 159010122239 completed successfully, no failed steps |
| [51466138939](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51466138939), `19cd58d1f1af9d41bae2eeb42e50a3b8789ff4ef` | #245 takeover with #260; 160/160 sign-off, 160/160 default visual repeat, 48/48 print views per pass, 40 axe scans, 8/8 real menu mouse/keyboard checks, native source/package smoke | Job 159043435765 completed successfully; default 160/160 also recorded in job log |
| [51465350625](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51465350625), `0141a580208a2c6ab1f4718934f4db22f194019e` | #250, 132/132 static and 159/159 full suite, native source/package smoke; controlled visual-only full raster | Job 159040777835 completed successfully; log explicitly labels the visual flag, not a default repeat |
| [51503754888](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51503754888), `7c4e232c90acfebbfa4ea84c2c345b68cdfe8e47` | #271, 18/18 observations, 54/54 single-guest checkpoints, 900/900 panel cycles | Job 159168359676 completed successfully, no failed steps |
| [51504552204](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51504552204), `199f2c72a7af0b09c015ac960db897f9d5a6f0e5` | #275, focused six-lane raster diagnostic on #274 and #248; 72 captures, 102/102 strict within-configuration comparisons, 8/8 model checks, 10/10 source and package each | Job 159170976946 completed successfully, no failed steps; diagnostic only, not universal pixel stability |

Detailed assertion totals are attributed to the corresponding GitHub PR reports. The job statuses above were checked via the Actions job records; artifact ZIPs were not independently extracted. Keep earlier red runs 51462079599 (overall fixture failures despite default matrix matching) and 51463528135 (print corner variations) distinct from controlled and later default green runs.

## Other independent lanes and combined rehearsal

These runs verify other named candidate trees; their green results are not transferable to #240/#248, the entire integration queue, or a future combined SHA.

| Run and checkout | Repository-reported scope | Independently observed job result |
| --- | --- | --- |
| [51506285426](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51506285426), `a4a190fcd67898bc7c8089f1570f67ce11a63d97` | [#281](https://github.com/OnTheOppBlockz/sultan-browser/pull/281): exact #264/#273 history plus #280 CRLF tooling; 4/4 line endings, 5/5 history model, native history IPC/restart, both Chrome history fixtures, catalogue 54/55 and no generated diff, source/package smoke | Job 159176659698 completed successfully; prior #278 catalogue red retained |
| [51507599721](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51507599721), `0e6d96f42427c9850c160646262905b12f3c08a8` | [#286](https://github.com/OnTheOppBlockz/sultan-browser/pull/286): exact #284 workspace port; 40-tab, cleanup, reopen-group and tab-groups browser fixtures; native source/package 10/10 each | Job 159180975306 completed successfully |
| [51508291450](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51508291450), `3baabcc4e97de6616a5046c092216b6b12131cfa` | [#289](https://github.com/OnTheOppBlockz/sultan-browser/pull/289): exact #285/#287 Find ports plus #280 tooling. Models 10/10, Chrome 55/55 locale inventory, source/package native Find IPC 5/5 and smoke 10/10 each | Job 159183268305 completed successfully; prior #288 setup red retained; native CSS registration count not directly measured |
| [51508417810](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51508417810), `58f145143f49d1a6abb6d8fe32a0f15eff791268` | [#291](https://github.com/OnTheOppBlockz/sultan-browser/pull/291): limited [#290](https://github.com/OnTheOppBlockz/sultan-browser/pull/290) integration rehearsal, not the complete queue or the critical print/IME pair; catalogue, bookmark model/stress and site-search completed, original search-engines fixture timed out | Job 159183687065 failed during Windows Chrome address-bar/workspace regressions; full bookmark UI, native source, build and package stages were skipped, not passed |
| [51509438557](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51509438557), `fef24bbb289410eff6b91f8d348300afed3dc788` | [#294](https://github.com/OnTheOppBlockz/sultan-browser/pull/294): fresh replay on #293, exact foreground-only browser fixture port; no product changes or assertion waiver | Job 159187054028 in progress at inspection; no final result claimed |

Keep the successful independent lanes and both combined rehearsal attempts separate. A failed or pending replay does not invalidate already observed independent greens, but cannot be used as evidence that the combined product passed. Do not merge verification-only wrappers.

## Remaining review and verification

- [#235](https://github.com/OnTheOppBlockz/sultan-browser/pull/235) is the successful current-main verification-only replacement for #137; retain original historical runs separately.
- [#127](https://github.com/OnTheOppBlockz/sultan-browser/pull/127) documents current-main replay of both persistence-test alternatives, 60/60 each. Its own report recommends #145 after prerequisite #85 is reconciled; do not stack both overlapping test bodies.
- [#270](https://github.com/OnTheOppBlockz/sultan-browser/pull/270) is the mergeable review-only port of #139; #271 is its native measurement lane, not a product merge target. [#274](https://github.com/OnTheOppBlockz/sultan-browser/pull/274) is the focused #134 diagnostic port, with [#275](https://github.com/OnTheOppBlockz/sultan-browser/pull/275) now completed successfully (run above); neither is a product merge target, and historical red artifacts remain relevant.
- Recheck product and test file identities and repeat the complete gates on the actual combined target SHA after approved integration. Do not infer native physical Narrator, touch/pen, DPI, OS IME, physical print/save, packaged performance, installation, or release acceptance from these runs. No change to comparator tolerance or shipping runtime flags is proposed here.
