# Session restore measurements

The baseline is `c07a1f2f6f57eff47786e621f2954badccf4d7ac`. Each row shows the median before and after the restore changes. The test ran the real Sultan interface in HeadlessChrome 158.0.8127.0 on Linux at 1280 × 800. Each configuration received one warm-up and 11 measured page loads in alternating order.

| Restored tabs | UI ready (ms) | Restore (ms) | Renderer JS heap (KiB) | Attached webview elements | Mute calls | Tab scrolls |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 68.1 → 64.6 | 13.2 → 10.2 | 938.96 → 941.86 | 1 → 1 | 2 → 1 | 2 → 1 |
| 10 | 100.2 → 94.7 | 26.2 → 14.5 | 1033.17 → 984.11 | 10 → 1 | 65 → 1 | 11 → 1 |
| 30 | 140.1 → 96.3 | 65.2 → 19.2 | 1074.87 → 1014.48 | 30 → 1 | 495 → 1 | 31 → 1 |

**Scope.** The fixture returns saved tabs with the first one selected. Animation is off. Electron services and webview methods are simulated. No live sites are loaded. UI ready starts at document navigation. Restore starts when the fixture returns the initial settings and saved tabs. Both end when a tab-strip mutation observer sees the interface ready flag. The heap sample uses Chromium's JSHeapUsedSize after two animation frames and a forced garbage collection. It includes the fixture. The single-tab heap grew about 3 KiB. Small time and heap differences can vary between runs.

The call counts cover the UI during startup. They do not measure transport latency or the later events from real guests. This test excludes process launch, unlocking, first paint of the website, guest processes and total application memory.

## Reproduce the renderer comparison

Run in a checkout of this branch with dependencies installed. Set the first argument to your Chrome or Chromium executable. The comparison uses the same test harness for both directories. The detached checkout only supplies local UI assets.

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
git worktree add --detach ../sultan-before c07a1f2f6f57eff47786e621f2954badccf4d7ac
node test/performance.js "$chrome" ../sultan-before 11
node test/restore.js "$chrome"
```

The restore test also covers selection in another workspace, pinned tabs, split view, audio changes, sleep and wake, closing an unopened tab, Fresh start, and a session missing an active marker.

## Windows measurements still needed

Electron exited before its first window on the Linux host. Please use the same Windows computer and engine for both revisions. Run the native smoke test in each checkout. Use separate temporary test profiles and the same set of lightweight local HTTP pages. Enable **Reopen my tabs**, choose the first tab and close Sultan normally. Repeat with 1, 10, 30 and 40 saved web tabs. The native session list is capped at 40 entries before pins are filtered out, so use unpinned pages for the timing run. Confirm the restored tab count each time.

1. Time process launch to the lock window becoming usable.
2. Separately time submitting the unlock form to the active restored page becoming usable. Exclude password entry time.
3. After 10 seconds idle, record total working-set memory in MiB from Sultan Control and the number of attached page guests. Repeat after visiting every restored tab once.
4. Record medians over repeated runs, including the sample count, Windows version, engine and whether the runs were warm or cold. Check mute and split view with live media as well.

Use the same measurement method on both revisions. The table above should remain separate from any Windows results.

## 50-tab stress test

On 21 December 2026 the expanded runner compared the integrated source at `7ebd7192a788758ce62a6f65f728acd0db4b5b33` with the Astra 4 changes. Both directories use the same test runner and simulated Electron services. Measurements used HeadlessChrome 158.0.8127.0 on Linux at 1280 × 800, animations off, one warm-up per case and the median of 11 alternating measured loads. The metrics and forced garbage collection follow the method above. These runs precede the update-notice label correction and the subsequent Astra 2 integration. Repeat on the combined candidate before release.

For each pair the original checkout is on the left and the candidate on the right. Every row on both sides had one attached element, one created view, one mute call and one tab scroll. The 50-tab fixture supplies a synthetic list directly. The native session saver caps the list at 40.

| Run | Tabs | UI ready (ms) | Restore (ms) | Renderer JS heap (KiB) |
| --- | ---: | ---: | ---: | ---: |
| During other checks | 1 | 959.7 → 1027.9 | 53.9 → 56.5 | 982.49 → 980.09 |
| During other checks | 10 | 935.6 → 1300.2 | 86.3 → 104.7 | 1031.75 → 1029.34 |
| During other checks | 30 | 846.5 → 820.7 | 78.0 → 56.1 | 1080.18 → 1077.52 |
| During other checks | 50 | 2400.8 → 1486.6 | 270.8 → 249.4 | 1098.28 → 1096.14 |
| Separate repeat | 1 | 894.3 → 721.3 | 51.2 → 54.0 | 982.49 → 980.20 |
| Separate repeat | 10 | 1327.0 → 1384.0 | 152.5 → 106.6 | 1031.73 → 1029.46 |
| Separate repeat | 30 | 1111.2 → 1198.7 | 122.8 → 112.4 | 1080.18 → 1078.02 |
| Separate repeat | 50 | 709.8 → 687.9 | 87.4 → 69.5 | 1097.57 → 1095.42 |

**Threshold warning.** The first candidate restore jumped from 56.1 ms at 30 tabs to 249.4 ms at 50, or 4.45×. The original source also crossed 2× at 3.47×. Candidate readiness rose 1.81× and heap rose 1.02×. The separate repeat started after the other suites finished. Its 50-to-30 ratios were 0.57× for readiness, 0.62× for restore and 1.02× for heap. Even the repeat’s absolute times exceed twice the historical 30-tab values of 96.3 and 19.2 ms above. The large variation in both checkouts prevents a reliable speed claim. Repeat on a stable Windows machine before deciding whether the timing issue is reproducible.

In a Git checkout with the baseline commit available, use an unused sibling directory and an installed Chrome executable.

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
git worktree add --detach ../sultan-integrated 7ebd7192a788758ce62a6f65f728acd0db4b5b33
node test/performance.js "$chrome" ../sultan-integrated 11
```

With a source ZIP, extract the baseline revision separately and supply its repository root as the second argument. Keep Windows launch time, audio behavior and whole-app memory measurements separate from renderer measurements.
