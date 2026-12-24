# P3 address-bar and workspace review — Astra 6

## Scope and reproducibility

Reviewed on December 22, 2026. Main: `3d84eea7148c0494f55b08f701900c363b3e81f4`. Linux Node 24.24.0, headless Chromium 138.0.7204.0, simulated Electron services. No native Electron or Windows smoke run was performed. No source, dependency, version or release changes are proposed in this report.

## Task evidence

| Item | Result | Evidence |
| --- | --- | --- |
| 19 (C19) Site shortcuts | Pass on current main | `node test/site-search.js <Chromium path>`: save, rename, delete, collisions, invalid and empty queries, escaping, zero network requests while typing. The original #80 remains open against an old feature base, but the current main contains the tested implementation through #83. Check the actual diff before merging #80. |
| 20 (C20) Offline calculation | Pass on current main | `node test/local-math.js <Chromium path>`: rounding, bounds, ambiguous input, URL precedence, no guest requests; #82 is merged. |
| 21 Bookmark stress | Pass on #89 at `08d2807db16981aaa1fb5809676cd9e7ea884b5a` | `node --test test/bookmark-stress.js`: two subtests, 10,000 nested links and excessive-nesting rejection. |
| 22 Workspace isolation | Pass on #88 at `2632566bdb97b2a1554ead981b8600f25e6d378e` | `node test/workspace-40.js <Chromium path>`: 40 tabs, batch reopen, clear, pins, reused workspace IDs. Main's existing restore and reopen-group tests also pass. |
| 23 Integration | Partial | Local candidate of main + #88 + #89 passed all checks below. Other agents' complete queues and #96 refactor were not combined or tested. |
| 24 Review handoff | This report | Scope, results, review order, outstanding native checks and rollback plan below. |

## Candidate

Both PRs share the same base as the main revision above. The only overlapping file was HANDOFF-LOG.md. Both additions are in separate sections and were retained with the original content. The candidate kept #88's renderer.js and workspace-40.js, and #89's bookmark-stress.js. This was an isolated source candidate, not a pushed integration branch.

On the combined tree, all returned exit code 0:

- `node --test test/bookmark-stress.js` — 2 passing subtests.
- `node test/workspace-40.js <Chromium path>`
- `node test/site-search.js <Chromium path>`
- `node test/local-math.js <Chromium path>`
- `node test/local-ranking.js <Chromium path>`
- `node test/search-engines.js <Chromium path>`
- `node test/restore.js <Chromium path>`
- `node test/reopen-group.js <Chromium path>`
- `node tools/i18n-build.js` and `node test/i18n-completeness.js`.
- All non-glob literal package build file paths existed. This is a manifest check, not a Windows installer build.

Separately, current main passed copy-page (55 locales), paste-go, local-ranking, search-engines, and the bookmark model suite.

## Review and rollback

1. Preserve the existing #83 integration, including the already-tested C19 and C20 behavior. Do not replay older feature stacks.
2. #89 is test-only aside from handoff text. Review independently.
3. #88 changes renderer behavior; coordinate with #96 and the tab-cleanup/reopen PRs before integrating its changes. Keep both handoff additions. Repeat workspace-40, restore, reopen-group, tab-cleanup, copy-page and address-bar tests on the final candidate.
4. Integration of all other open branches remains a separate task. Do not treat this limited review as approval or a release gate. Retest on Windows with real Electron, clipboard, IME, saved preferences, tab reopening and native packaging.
5. If a candidate fails, abandon that test branch or revert its individual integration commit through Claude's normal review flow, retaining the validated main revision. No direct main push or release.

C13 remains deferred because notes require a vault path. C15 remains pending an approved offline QR encoder. These were not silently marked implemented.
