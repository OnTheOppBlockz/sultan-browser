# P3 · Electron restore measurements for Astra 1

Base commit 3d84eea7148c0494f55b08f701900c363b3e81f4. Linux x64, Node 24.24.0, Electron 45.5.0, Chromium 156.0.8078.109. These are isolated headless measurements. Keep them separate from the simulated shell in #103 and from desktop sign-off.

Each row gives the median of three launches on the same host. [Raw observations](electron-restore.jsonl) include the paired trial IDs. Every launch restored the requested tab count with one awake tab. Find matched the local fixture once. All 54 guest checkpoints showed one muted guest, and unmute succeeded after each batch of 50 cycles.

| Tabs | Profile | Lock ms | Shell ms | Guest ms | Renderers KiB | Total KiB | Heap 0 KiB | Heap 25 KiB | Heap 50 KiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | cold | 312 | 2983 | 3046 | 206692 | 624736 | 1394 | 1519 | 1522 |
| 1 | warm | 254 | 556 | 597 | 206888 | 619316 | 1395 | 1520 | 1523 |
| 10 | cold | 234 | 2332 | 2376 | 207316 | 625104 | 1445 | 1574 | 1573 |
| 10 | warm | 247 | 538 | 588 | 207356 | 618556 | 1446 | 1570 | 1575 |
| 30 | cold | 229 | 2593 | 2645 | 210104 | 627392 | 1489 | 1617 | 1620 |
| 30 | warm | 260 | 577 | 624 | 210220 | 622184 | 1490 | 1617 | 1621 |

All times start immediately before spawning Electron. Lock means the password form is available. Shell includes automated unlock and waits for interfaceReady. Guest includes the first local page load. Polling is every 20 ms. Cold starts use a fresh directory containing just the test auth, settings and encrypted vault from a separate seed process. Warm starts relaunch the same profile. OS disk caches remain intact.

Working sets come from app.getAppMetrics 500 ms after the guest is ready. Renderers sum Tab processes, including shell and guest. Total sums all reported processes, so shared pages may count more than once. Heap is the shell's used V8 heap after forced collection. Each cycle opens and closes History, the toolbar editor and Quick Setup. Heap growth alone cannot establish a leak.

## Reproduce

Use the repository dependencies on a disposable test desktop. Close other Sultan instances. Never use a personal profile. The runner creates and removes its own temporary profiles, disables recent document clearing and serves one page on loopback. Run from the repository root.

~~~sh
SULTAN_TEST_ISOLATED=1 node test/electron-restore.cjs > linux.jsonl
sha256sum main.js renderer.js test/electron-restore.cjs docs/electron-restore.jsonl
~~~

The isolated option is for a restricted Linux test container only. Headless Ozone crashed with desktop window settings and the single-instance socket was unavailable. The runner creates a temporary main-process copy with hidden windows, no native title overlay and no background throttling. It substitutes the singleton check, global shortcut registration and clipboard reads. The Linux container requires Electron's no-sandbox flag. GPU acceleration and component updates are disabled. The host logged unavailable desktop bus and socket services. This setup measures real Electron processes, lock flow, saved tab restoration and webviews. It cannot measure visible paint or certify a packaged desktop build.

## Windows checks outstanding

Run the following on an isolated Windows test desktop at the same revision. The Linux adaptations are off by default.

~~~powershell
node test/electron-restore.cjs > windows.jsonl
~~~

Check for 18 records and compare each count and phase separately. Verify visible startup, audible playback and mute transitions with the limiter, PiP snapping across monitors, native print ranges and margins, and folder, overwrite and cancellation dialogs separately. The automated test observes mute state, not speaker output.

## SHA-256

~~~
539297e40c7276f91b23151110e37ff7a76ecfc5e8a1d2e7eadbbe8f3ef440b9  main.js
ee200a99c3939c6ff2c7c9caa97e059593e3755755d723eb734fe97a5ed6e437  renderer.js
10952ed3b2e720036406d80ee7fbbba936132871ff83d80b5f16bb7e4ac6f25d  test/electron-restore.cjs
e2f97cc812bc3d506a5a2d976b71689ed318b95e2ba2f99eafec4177f2e6a7e1  docs/electron-restore.jsonl
~~~
