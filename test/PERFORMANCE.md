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

Electron exited before its first window on the Linux host. Please use the same Windows computer and engine for both revisions. Run the native smoke test in each checkout. Use separate temporary test profiles and the same set of lightweight local HTTP pages. Enable **Reopen my tabs**, choose the first tab and close Sultan normally. Repeat with 1, 10 and 30 saved tabs. Confirm the restored tab count each time.

1. Time process launch to the lock window becoming usable.
2. Separately time submitting the unlock form to the active restored page becoming usable. Exclude password entry time.
3. After 10 seconds idle, record total working-set memory in MiB from Sultan Control and the number of attached page guests. Repeat after visiting every restored tab once.
4. Record medians over repeated runs, including the sample count, Windows version, engine and whether the runs were warm or cold. Check mute and split view with live media as well.

Use the same measurement method on both revisions. The table above should remain separate from any Windows results.
