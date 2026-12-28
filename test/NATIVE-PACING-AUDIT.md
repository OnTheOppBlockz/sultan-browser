# Native test pacing audit — JOBS-325 #4

Base: 75f7bdd30e1cf8138a31417c557085c270513cb7. Source scan of 95 workflow-invoked script paths (including non-UI checks and dynamically named evening suites). Reviewed candidates for immediate UI clicks/typing after panel opening and insufficient failure context. This is a static candidate audit, not a native Windows run; async/native event timing needs the real runner.

| File / original line(s) | Adjustment |
| --- | --- |
| app.js:52; everyday.js:68 | Shared and independent step handlers include the failure message and a source location. |
| saved-tabs.js:22,32,38,45,55 | 400 ms after opening the saved-tabs dialog before input/click or its settled list check. |
| one-day.js:167,170,177,179,198 | 400 ms after saved-tab, print, Find, and history dialogs/controls; wait for visible history confirmation before its click. |
| native-first-hour.js:133,217,237,243 | 400 ms before input in the freshly open favorite/sync panes or update dismissal. |
| native-downloads-evening.js:92–93 | Wait 400 ms after the list appears before typing. |
| native-video-day.js:44,66 | Explicit complete document and 700 ms settling for ordinary fixture page loads; 400 ms after mini sources appear. |
| other failure handlers | Report an error message plus source line; see test/error-detail.js. |

No blanket sleeps on intentional speed, immediate-click protection, gesture, burst navigation or throughput assertions. Existing native-first-hour label and page helpers already wait 400/700 ms; native-groups-evening's rename helper already waits 400 ms. No assertion, timeout, retry, or workflow configuration loosened. Other source paths scanned but not changed where no unambiguous actionable candidate was found; unfamiliar paths may require follow-up on Windows.

## Workflow paths scanned

- test/update-signed.cjs
- test/url-skip.js
- test/list-formats.js
- test/replace-file.js
- test/dns-live.cjs
- test/file-layout.js
- test/ipc-senders.js
- test/smoke.js
- test/extensions.js
- test/popups.js
- test/lists-live.js
- test/my-filters.js
- test/scoreboard.js
- test/first-start.js
- test/passkeys.js
- test/everyday.js
- test/link-tabs.js
- test/sound-stays.js
- test/glow.js
- test/startup-swords.js
- test/signins.js
- test/full-screen.js
- test/back.js
- test/side-panel.js
- test/decoy.js
- test/web.js
- test/link-hint.js
- test/address.js
- test/lock-download.js
- test/page-keys.js
- test/media-keys.js
- test/strict-pages.js
- test/list-retry.js
- test/promises.js
- test/robot.js
- test/recovery.js
- test/several-tabs.js
- test/saved-tabs.js
- test/safe-answers.js
- test/popup-ads.js
- test/native-ads-day.js
- test/native-video-day.js
- test/native-groups-100.js
- test/sign-in-forms.js
- test/sign-in-forms-2.js
- test/ad-20-local.js
- test/saved-tabs-rename.js
- test/file-pages.js
- test/sidebar-foot.js
- test/one-day.js
- test/one-day-bad.js
- test/native-restore-day.js
- test/address-card-forms.js
- test/faults.js
- test/notices.js
- test/login-fill.js
- test/restore-tabs.js
- test/redirects.js
- test/taken-over.js
- test/fits-window.js
- test/ad-tricks.js
- test/click-traps.js
- test/home-network.js
- test/home-workers.js
- test/pages-apart.js
- test/way-back-in.js
- test/restless-page.js
- test/shown-password.js
- test/firebase-signin.js
- test/first-requests.js
- test/special.js
- test/upgrade.js
- test/hardened.js
- test/two-pcs.js
- test/saved-tabs-two-pcs.js
- test/theater.js
- test/every-command.js
- test/look-choices.js
- test/download-folder.js
- test/download-locked.js
- test/download-resume.js
- test/virus-check.js
- test/locked-meanwhile.js
- test/page-identity.js
- test/many-tabs.js
- test/backup.js
- test/gestures.js
- test/slow-pages.js
- test/long-session.js
- test/heavy.js
- test/wanted-or-not.js
- test/way-to-the-video.js
- test/native-downloads-evening.js
- test/native-groups-evening.js
- test/native-first-hour.js
