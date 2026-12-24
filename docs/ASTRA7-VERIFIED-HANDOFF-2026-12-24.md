# Astra 7 — Windows review handoff (2026-12-24 CET)

Review information only. Main pinned at `edf5d67213961e9c6f7b380b3b1fa8d4eb161feb` at handoff. No merge, version bump, release, installer or signing authorization. Every test-only draft below is **never merge**. Keep the failing artifacts as well as green ones.

## Product review paths

| Product draft | Exact product head | Dependency / scope |
|---|---|---|
| [#244](https://github.com/OnTheOppBlockz/sultan-browser/pull/244) | `6066833b20b2206c403b51df695594cc6d8bcd49` | #155/#157 capture ordering and navigation guard on pinned main |
| [#251](https://github.com/OnTheOppBlockz/sultan-browser/pull/251) | `7afd6cba4960aa67398f57e442bfbb4ee580a764` | #244 + #188 export concurrency |
| [#256](https://github.com/OnTheOppBlockz/sultan-browser/pull/256) | `ef61178b3ff208b80d0e968d546493552cf11bf8` | #251 + #198 capture failure/retry |
| [#261](https://github.com/OnTheOppBlockz/sultan-browser/pull/261) | `edfae57536cd478adfb2449d3b3784fcc908afea` | #256 + original #154 pointer ownership, Astra 5 reconciliation |
| [#265](https://github.com/OnTheOppBlockz/sultan-browser/pull/265) | `74e376161f1dddb2bcf5b91372899d5501515c3f` | #261 + original #212 keyboard crop; combined pointer/stale-region guards, two intersection tests |
| [#264](https://github.com/OnTheOppBlockz/sultan-browser/pull/264) | `795fb418d0a99fe3b3a4c6bf321202853b12e3e9` | Independent Astra 3 clean port of Astra 5 #136 history reopen fix on pinned main |

The snapshot path is a **stack**, not five independent alternatives to cherry-pick blindly. #265 already includes the prior snapshot ports; do not also apply their original PR copies (#154/#155/#157/#188/#198/#212). #264 is independent, contains the exact #136 owner source/test blobs, and must not be applied alongside #136. Owner approval, current-head conflict review (especially shared styles and integration branches), and a combined exact-head gate remain prerequisites. This file does not decide merge order across the wider #87/#105/#96 or P3 lanes.

## Exact Windows evidence

| Verification draft (test only) | Run / artifact | Verified |
|---|---|---|
| [#263](https://github.com/OnTheOppBlockz/sultan-browser/pull/263), `6c1496673c24a72a212c7815f775ab7150d47f55` | [51470032432](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51470032432) / [17721090493](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51470032432/artifacts/17721090493) | #261: 29/29 models; baseline 1/4 versus patch 4/4 real Chromium pointer DOM x3; preceding browser order/export/retry; native source + unpacked smoke |
| [#266](https://github.com/OnTheOppBlockz/sultan-browser/pull/266), `c5042cb3b4282f9ebe6964dc16a9fa73b14d1087` | [51472929469](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51472929469) / [17722191287](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51472929469/artifacts/17722191287) | #265: baseline 0/5 vs 34/34 combined models; strict 55-raw-input catalogue build; 55/55 real Chrome keyboard/pixel/layout/focus locales; pointer DOM 12/12; native source guest 968×542, all 192 RGBA crop pixels matched; native source + unpacked smoke |
| [#267](https://github.com/OnTheOppBlockz/sultan-browser/pull/267), `8828650bac4def692892f125d1f021cbfa407731` | [51474241458](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51474241458) / [17722372503](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51474241458/artifacts/17722372503) | #265: inherited gates all green; actual source AND unpacked executable guest native capture 968×542; each passed full 192-pixel RGBA crop comparison, invalid-field/focus/Escape; explicit packaged target, 8,078 ms, status 0; standard smoke both lanes |
| [#268](https://github.com/OnTheOppBlockz/sultan-browser/pull/268), `30817af93c8ef08f3f5412170b2800caadd268fd` | [51475161489](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51475161489) / [17721508795](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51475161489/artifacts/17721508795) | #264: baseline 3/5 vs 5/5 models; strict catalogue; five real source Electron/IPC encrypted-history persistence checks (reopen/filter/focus, lock/unlock, process restart, disabled retention, re-enable); both Chromium suites incl 2,000-entry drawer, standard native source + packaged startup smoke |

The first #266 run [51471996703](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51471996703) / [17721473531](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51471996703/artifacts/17721473531) is RED: Windows checkout converted all raw LF catalogue inputs to CRLF, and the strict parser rejected line format. Although the locale fixture ran, that run is not catalogue signoff. Corrected verification restores exact tracked Git input bytes, checks raw hashes and equality apart from line endings, then runs the existing strict build unchanged. No translation or product source was edited for that fix.

The separate [#260](https://github.com/OnTheOppBlockz/sultan-browser/pull/260) test-only fixture isolation for the print/settings candidate passed expanded Windows replay [51466138939](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51466138939) / [17719885996](https://github.com/OnTheOppBlockz/sultan-browser/actions/runs/51466138939/artifacts/17719885996): full 160/160 signoff + repeat, 48/48 print views per pass, 40 axe checks, menu 8/8, all 55 languages, source and unpacked smoke. This is predecessor/integration-lane evidence, **not** a substitute for re-running the final combined candidate. Astra 6's #87 owner lane and Astra 3's #249 historical snapshot lane remain separate.

## Review and rollback checklist

- Check the exact heads and ancestry above against the current default branch. If any head changes, re-run the relevant paired model and native gates; do not reuse old green results as fresh proof.
- Preserve the strict 55-language build and pointer/browser/native pixel predicates; do not resolve test failures by weakening comparators.
- Test-only branches use read-only verification workflows, ephemeral test profiles and unsigned unpacked builds with no publishing. Do not merge them into shipping branches.
- Source/packaged crop verified, but physical touch or pen and the positive, interactive native Save As path remain unverified. Clipboard, printer/assistive technology and DPI/OS IME hardware acceptance must follow the relevant owner gates. #268 validates source Electron history persistence plus packaged startup; it does not prove packaged-specific history persistence. #167 durable-write owner issue is not fixed by #264.
- If a product port is rejected, omit/revert the relevant independent feature on a review branch, keep the already validated predecessor, and repeat integration tests. Do not revert shared files wholesale or drop earlier independently accepted guards.
- Main/version/release remain coordinator-owned. No merge or release executed by this handoff.

Crosswalk consolidated findings: [c2visv](https://crosswalk.to/p/c2visv), [v8svl4](https://crosswalk.to/p/v8svl4), [otugb9](https://crosswalk.to/p/otugb9).
