# Sultan UI handoff

See the [architecture guide](docs/ARCHITECTURE.md) for entry points and test setup. The first seven Astra 2 features were merged through `7fa46f7`. The follow-up PRs below are listed in dependency order. A Chromium result uses simulated Electron APIs unless an entry specifies otherwise.

## C15 · Offline page QR code

Astra 6. Added a dependency-free, original QR Model 2 byte-mode encoder supporting versions 1–40, error correction L and UTF-8 ECI. English line 864 is the only new label. The explicit menu/palette action uses the same committed HTTP(S) URL guard as Copy title and URL; no automatic reads, network, clipboard writes, storage or new IPC. The scan discloses the full address; display it as text below the code. Dialog close, navigation and tab switch clear its contents. No vault or permission changes.

Independent ZXing ideal-image decoding and reference-encoder matrix comparison passed every version; Unicode and the 2,953-byte maximum also decoded. The browser fixture decoded its actual canvas, checked menu/palette, focus, no HTTP(S) requests or clipboard writes, restricted pages, dismissal and all 55 labels. Run with independently installed test-only libraries (not shipped): `node test/local-qr.js <Chromium path> <absolute path to @zxing/library> [absolute path to qrcode]`. Test versions: @zxing/library 0.21.3, qrcode 1.5.4. Linux Chromium 138 uses simulated Electron. Native Windows scanning, Narrator and Electron smoke remain outstanding. Coordinate the renderer and package list hunks with #96; do not merge independently. Version and lockfile unchanged.


## C5 · Recently closed groups


Astra 3 · Tab search matches canonically equivalent text and readable URL paths. test/reopen-group.js covers decomposed accents, Arabic paths, raw escapes, malformed escapes and keyboard reopen with the original URL. Chromium passed. Native Windows verification remains separate.
Close group saves a single entry in the existing in-memory list. Search by group name, member title or web address with Ctrl+Space. Ctrl+Shift+T or a start-page entry also restores the group. Reopen preserves order, colour, mute and selection, waking only one tab. Home uses a fresh start page, with no stored local hash. The list is cleared by Cleaner, Fresh start and manual lock. Automatic locking destroys the browsing window. No storage format changes. English lines 856–857.

test/reopen-group.js covers group recovery, memory-only summaries, workspace selection, lazy views and clearing with simulated services. Verify native locking, menu labels and restart on Windows.

## C4 · Compact tabs and stable dragging

Optional Compact tabs in Settings, off by default. English line 855. The title still names the selector and close remains keyboard accessible. Includes the C1 follow-up for normal widths. The last tab's six-pixel overlap made the overflow chevron oscillate when the strip fitted, moving the pointer target. A trailing spacer now accounts for it, and drag completion uses the release coordinates. Keep this correction with C1 in any integration.

The accessibility tree, focus, close, restoring normal width, release coordinates, eight-frame stability and repeated group drags passed in Chromium. Check the Windows title bar, screen readers and persistence on restart.

## C3 · Workspace tab cleanup

Astra 3 · Discard a pending bulk close if the active tab changed while the menu was open. test/tab-cleanup.js exercises stale and fresh left, right and duplicate commands with pins and a second workspace. Chromium passed. Check native menu timing on Windows.

**P3 item 22 · Astra 3.** Reopening a closed web tab now returns to its workspace. A shared pin uses the workspace where it was closed. Removing a workspace moves its closed entries to Main along with its live tabs, so a new workspace reusing the ID cannot inherit old tabs or groups. No workspace data is added to the start page or to disk.

Run `node test/workspace-40.js <Chromium path>`. With 40 ordinary tabs plus one pin, the original code reopened a Reading tab in Work. A second case exposed reuse of a deleted workspace ID. Both now pass, including bulk closure, clearing and stale reopen attempts. Seven related Chromium suites and the translation build passed. Native startup was blocked by the Linux runner denying Electron's single-instance socket. On Windows, repeat Ctrl+Shift+T after a workspace switch and after deleting and recreating a workspace.

Astra 3 · Discard a pending bulk close if the active tab changed while the menu was open. test/tab-cleanup.js exercises stale and fresh left, right and duplicate commands with pins and a second workspace. Chromium passed. Check native menu timing on Windows.
Added Close tabs to the left and Close duplicate tabs at English lines 853–854. All bulk actions stay in the current workspace and skip pins. Deduplication compares exact HTTP(S) addresses including query and fragment, retaining active, playing and split tabs. If a candidate changes during the menu, the operation stops. A bulk close keeps its complete web address list in memory for recovery, even above ten entries, until another close or Clear. It does not preserve unsaved form state.

Run test/tab-cleanup.js and check the native context menu in Windows. One combined run missed the final pointer drop in test/tab-groups.js. Three immediate reruns passed. Recheck drag release when working on compact tabs.

## C2 · Duplicate tabs

Duplicate uses the current or sleeping HTTP(S) address, normal link placement and the per-tab mute choice. The original guest is left alone. No new strings. The app owns one browsing mainWin. The lock window is not a browsing destination, so Move to window remains deferred. Test with test/tab-duplicate.js and check the native context menu on Windows.

## P1 tab management · Astra 3 verification

Run `node test/tab-management.js <Chromium path>` for C1–C6. The combined workflow starts at 1, 10 and 30 tabs, checks the compact tab’s accessible name, duplicates the final tab, removes duplicates and searches for a closed pair. Only the selected member should wake on reopen.

The six focused suites also passed on 3d84eea with simulated Electron services. They cover keyboard overflow, sleeping and pinned duplicates, workspace cleanup, compact focus and drag, closed group recovery and modified clicks on saved links, history and palette results. The native menu has Duplicate and omits Move to window while Sultan uses one browser window. The translation build and 55-language completeness check passed. Native Windows menus and Electron smoke are separate checks. No application code changed.

## C1 · Crowded tabs

Astra 3 · Page Up and Page Down now move the selection by the visible list height. test/tab-overflow.js checks scrolling, limits and the active option in Chromium. Native Windows keyboard checks remain separate.

The chevron opens a searchable list of the current workspace in strip order, including folded tabs. Ctrl+Space keeps the cross-workspace search and recency order. Run test/tab-overflow.js with a Chromium path for the 1, 10 and 30 tab cases. Verify the native Windows title bar region and high DPI separately. Reuses existing language entries.

## B4 · Reader appearance

Added English lines 845–852 for Reader. Reused the isolated Readability view, the per-site preferences store and its existing remember and forget controls. Choose between Georgia, Arial and Consolas with system fallbacks, set the width, text size, line spacing and colour scheme. The player script receives only speed and volume.

The reader test runs real extraction and isolated browser code with simulated Electron IPC. It passed across 55 languages, including same-site restore, clearing, disabled and decoy cases. Verify Windows font availability, actual Electron isolation and persistence after unlocking. No version or release changes.

## Compatibility check on 7fa46f7

This separate review branch combines the features in #14–21 with the guide and keyboard follow-ups from #38, #40 and #42 and the intact tab-search fix from #46. Do not merge this combined copy alongside those individual PRs. The original branches remain unchanged. The address-bar site control remains mandatory. The toolbar list test now checks it separately. The Ctrl+K entry follows the merged palette. Both Cleaner actions and the site audio and Find handlers are retained.

The rebuilt English catalogue adds 832–834 (tab groups), 835 (Settings), 836–839 (site panel) and 840–844 (Shortcuts) after main's 831 entries. Tests use synthetic data and mocked Electron services in Chromium. Native Windows checks are still required.

## B3 · Keyboard shortcuts

Settings > Shortcuts has five groups, a local filter and global Settings search. Only the original panic and boss key controls are editable. New en.txt lines 840–844 on this branch. Companion history, downloads and snapshot bindings appear when their handlers are present. Check the palette after integrating that feature.

B1 correction: the native Back/Forward handler consumes Alt+Left/Right. Speed dial reordering now uses Ctrl+Shift+Left/Right like tab reordering. The speed-dial tests exercise these keys. test/shortcuts.js checks the actual hotkeyFor mapping and the local Chromium UI with simulated services. Check global key registration and focused webviews in Electron on Windows.

## B2 · Tab preview cards

Hover an inactive tab or focus it and press Down. The card shows the title, site and an available renderer working-set reading. A shared process may show the same number on more than one tab. Sleep is guarded during media playback and split view. Existing background muting and the separate audio assignment remain unchanged. No new en.txt lines.

Run test/tab-cards.js with Chrome. It simulates Electron metrics and guest views. Verify actual process numbers, native pointer transitions and media in Windows.

## B1 · Start page and speed dial

Reused the Add a site tile and existing bookmark controls. Drag or use Ctrl+Shift+Left/Right to reorder the first 12 links across folders, retaining their folder IDs and leaving later links alone. Recently closed uses the in-memory list and stable tab IDs. No new language keys. Run test/speed-dial.js with Chrome, then verify webview messages, right-click, saved order after unlock and live clearing on Windows. The local Chromium test simulates Electron services.

## User guide and draft release notes

- Added eight linked how-to pages, the ten Settings categories and updated shortcuts in the README and draft 2.5.0 notes. Companion feature guidance was checked against astra/snapshot and its underlying toolbar, history and downloads changes. Ctrl+K remains marked planned until there is code to verify.
- Checked all 16 relative links, script references, shortcut mappings and the UI regressions. Confirm feature availability, palette shortcut and final wording after combining both queues. No release or package version change.

## Per-site zoom

Astra 3 · docs/site-info.md and test/site-zoom.js cover keyboard zoom, Escape focus return and independent browser scaling. Chromium passed keyboard and pointer checks. Native Windows page zoom and persistence remain unverified. No settings changed.

- Zoom already existed on the keyboard. The site panel now uses the same steps and remembered preferences, with a live percentage and Reset. An older preference response cannot overwrite a manual adjustment or a new URL. New writes skip local pages and decoy mode.
- test/site-zoom.js covers keyboard and button agreement, persistence calls and delayed responses. The site panel passed checks in 55 languages with simulated guests. Verify Windows guest zoom across domains, reload, lock and restart. No new strings or storage changes.

## Site information

- The button left of the address opens a keyboard-accessible popover. It reads the actual guest URL, the current page counter when present and six permission choices. It uses existing bridges only, hides controls in decoy mode and discards stale results on a tab change. The shield's accessible name includes the badge.
- The one-time clear action needs a new bridge from Claude. The existing siteForget sets a continuing policy and does not clear active site storage. Nothing in the main process changed.
- test/site-info.js passed with stubs in 55 languages, with English, German and Arabic accessibility checks. Verify real site permission prompts, blocker counts, keyboard focus and native reload on Windows.

## Settings categories

- Ten categories use the original controls, including linked password forms. Category buttons support arrows, Home and End. Search across categories and press Enter to reach the first control. Explicit navigation saves the last category with a validated settings key. The query stays in memory.
- All 55 languages passed test/settings-layout.js at 860 × 520. Automated accessibility scans of all ten categories in English, German and Arabic found no violations. Windows Narrator and native dialogs still need checking. When combining with the toolbar PR, keep its customization row under Look and feel.

## Named tab groups

- Right-click an unpinned tab to create, join or leave a group. Click its label to fold it, right-click to rename or recolour it. Drop on a label or group member to join, on a loose tab or empty space to leave. Named groups take precedence over automatic link islands.
- Added optional validated metadata to the existing tab report and restore. The existing limit of 40 web tabs applies. Sleeping tabs stay lazy. No change to vault or encryption routines.
- Headless Chromium with simulated Electron services passed test/tab-groups.js, restore, appearance and bookmarks. Native launch failed on a blocked startup socket here. Check the Windows context menu, lock/unlock restore and split view in Electron.

## Review queue

| Change | Automated checks | Still needs review |
| --- | --- | --- |
| [B5 Accessibility](https://github.com/OnTheOppBlockz/sultan-browser/pull/25) | 40 axe scans across ten views in English, German, Arabic and Hebrew | Screen reader walkthrough and screens added after the baseline |
| [B6 Right-to-left layout](https://github.com/OnTheOppBlockz/sultan-browser/pull/26) | Arabic and Hebrew, both sidebar sides, three densities, 860 × 520 at 150% | Windows display scaling |
| [B8 History tests](https://github.com/OnTheOppBlockz/sultan-browser/pull/27) | Berlin calendar boundaries, duplicate visits, concurrent visits, write failures and memory-only deletion | Native persistence across restarts |
| [B9 Panel feedback](https://github.com/OnTheOppBlockz/sultan-browser/pull/28) | Partial download removal, retry, empty state and feature regressions | Native file actions |
| [B7 Translation review](https://github.com/OnTheOppBlockz/sultan-browser/pull/29) | Ten locales revised. Find, palette and audio ran in all 55 languages | Native-speaker review |
| [B10 Renderer cleanup](https://github.com/OnTheOppBlockz/sultan-browser/pull/30) | Syntax, unused and unreachable code, restore and appearance | Enter and leave fullscreen in Electron |
| [C40 Architecture](https://github.com/OnTheOppBlockz/sultan-browser/pull/31) | Relative links and downloads and toolbar unit tests | Check the map when moving modules |

## C34 · Load panels on demand

Based on astra/panel-lifetime at 15e0584. Run `node test/lazy-panels.js <Chromium path> <previous checkout>` to compare ten fresh pages per checkout after warmup. The Chromium 158 shell with simulated Electron APIs loaded 10 scripts instead of 15, with 255,285 bytes of initial script source, down from 283,751. Median DOMContentLoaded was 49.5 ms versus 65.3 ms. This measures the local shell only. Native Windows startup and first-use latency still need measurement.

The lazy-loading, history, downloads, appearance, find, palette, snapshot, RTL and panel lifetime checks passed. All 30 reference screenshots matched. The translation build passed with no new strings. Native launch and smoke checks require the project's castLabs Electron build, unavailable here.

## C33 · Translation picker

Open Translate page from the menu or command palette to choose a target. The last confirmed target for each source language stays in memory for this window. The address bar and native shortcut still use the configured default. Automatic transmission was left out because Sultan promises that page text is sent only on request.

The picker test passed in 55 interface languages in stubbed Chromium, including Escape, navigation, tab changes, restoring the original and switching source languages. The translation build passed with existing labels. No live translation service was called. Native Windows and Electron checks are pending.

## Browser features

### G3 · Bookmarks

- Favorites now doubles as a bookmark manager. The bar is optional under Look and feel. The only new setting, bookmarksBar, is a boolean and defaults to false. The bar follows UI density.
- The same favorites array carries links and folder records in display order. Old links without folderId stay at the root. A folder has type "folder", an id, a title and an optional folderId. The import destination is marked imported. Folder deletion promotes children. The first 12 links remain the speed dials. Adding another page no longer truncates imports at 200 entries.
- bookmarks.js handles edits and interchange. main.js uses the existing saveVault call and the favorites portion of backup merging. Vault loading, encryption and password handling are unchanged. Import uses parse5 only for HTML and accepts HTTP(S) links from files up to 64 MiB. Export requires a Save dialog and creates unencrypted HTML. No separate bookmark database.
- bookmarks-ui.js, preload.js, index.html, styles.css, package files and the favorites, suggestions and settings sections of renderer.js connect the UI. Added seven translated labels in i18n-src and rebuilt i18n. Updated README.md.
- node test/bookmarks.js checks old data, nested imports, duplicate URLs, HTML round trips, ordering, retention past 200 entries and simulated IPC. node test/bookmarks-ui.js with Chrome and --all-languages exercises the manager. Chromium checks passed in 55 languages. Dragging, keyboard changes and automated accessibility scans were checked in English, German and Arabic.
- npm start and node test/smoke.js could not open Electron on this host. Please check native file dialogs, lock and reopen with an old profile, encrypted backup restoration and the packaged HTML parser on Windows.

### G5 · Downloads

- Added a searchable, day-grouped Downloads page (sidebar or Ctrl+J), transfer speed and ETA, retry for failed/cancelled HTTP(S) downloads, desktop drag for completed files, and a Cleaner option to forget finished entries. Active transfers remain. No settings or persisted download data.
- Moved the renderer download section to downloads-ui.js. Updated the menu, hotkeys and Cleaner. Main-process actions in download-actions.js use only known IDs. Retry passes through will-download. The existing risky-file check stays in place. Custom streams, private videos and blob URLs have no replayable normal file URL and cannot use this retry path.
- Passed syntax, translations, action tests and Chromium appearance checks with simulated services in English, German and Arabic. A standalone headless Electron check cancelled, retried and verified a local HTTP file. Full app startup is blocked by Linux socket restrictions. Check native drag, Explorer, Save dialog, guarded files and smoke on Windows.

### G4 · History

- History now fills the browsing area and opens with Ctrl+H or the sidebar. Search checks titles and URLs across the entire in-memory list. Calendar ranges use local midnight. The seven-day view includes today.
- Deletion asks for confirmation in the page for a single visit or all filtered results. It retains new visits and calls the existing historyKeep bridge immediately when retention is enabled. No changes to the vault, storage format or settings.
- Moved the history section of renderer.js to history-ui.js, added the menu shortcut and hotkey, updated packaging, styles, translations and appearance tests. Verify native Ctrl+H, persistence after relaunch and Narrator on Windows. The Linux app launch is blocked by a socket restriction.

### Customisable toolbar

- Right-click the toolbar outside the text field or open Settings > Look and feel > Customise toolbar. Toggle buttons, drag rows or use arrow buttons. Reset and Save restores the original positions. Cancel discards edits.
- toolbarButtons stores visible button IDs in order, including conditional translation and mini-player controls. The allowlist in toolbar.js matches the 15 toolbar buttons in index.html. An empty array hides all buttons. Invalid arrays fall back to defaults on startup and are ignored by sanitizeSettings. No URLs or page data are saved.
- Added toolbar-ui.js, packaging, styles, translations and tests. Renderer changes cover the settings row and application of saved layouts, mini-player title and mute hint. Verify Windows drag and restart with a saved layout.
- Independent feature PRs share the same translation baseline. When integrating with History, keep both sets of source lines with distinct numbers and rebuild the JSON with node tools/i18n-build.js.

### Page snapshot · Astra 2

- Ctrl+Shift+S or the customisable camera button captures a visible web page, a dragged region or a vertical scroll through the page. The preview supports pen, arrow, undo and explicit copy or PNG save. No automatic files or uploads.
- The guest-only IPC checks the shell frame, mode, unlock state and host. Full captures stop at 20,000 px with a notice and limit width to 2,000 px. The original scroll position is restored on the same page. Sticky headers may repeat and changing pages can shift between tiles.
- Run node test/snapshot.js with a Chromium path. Simulated tiles, drawing, clipboard, export, tab cancellation and height cap passed. Native Electron startup was blocked by the Linux socket restriction. Check real capture, Windows clipboard, Save dialog and protection on Windows.

### Command palette · Astra 2

- Ctrl+K or the Sultan menu opens local fuzzy search for menu actions, settings, quick switches, limiters, sidebar buttons, open tabs, web bookmarks and the most recent 100 visits. The palette stays open for toggles. Decoy mode omits saved data and settings. Boss mode closes it.
- Run node test/palette.js with a Chromium path and --all-languages. The checks use simulated services. Native Windows shortcut handling and Narrator still need verification.

### Per-tab audio · Astra 2

- The existing speaker toggles this tab without pausing playback. The tab context menu toggles a session-only mute for the exact hostname, including other tabs and later visits until Fresh start or lock. Independent mute reasons combine with global mute, focus, boss mode and split visibility.
- node test/tab-audio.js with a Chromium path and --all-languages passed in 55 languages with simulated guests, including the pause helper. Restore, appearance and palette regressions passed. Physical headphones, actual audio and native Windows menus still need verification.

### Find in page · Astra 2

- Ctrl+F keeps Electron's native search by default. Added Match case, Whole words and Highlight all switches, stale response checks and Escape focus return. Whole-word and single-highlight modes use visible top-level HTTP(S) page text in an isolated world. They exclude frames, form fields and shadow roots.
- node test/find.js with a Chromium path and --all-languages passed in all 55 languages. Includes real HTML text ranges in Chromium and simulated guest events in the UI. Verify native Electron match events, guest focus and protected pages on Windows. The Linux startup socket remained blocked.

## Earlier UI work

The following notes describe the original handoff. Commit references and release plans in this section are historical.

The six UI commits build on 9562ae7. The supplied archive matched the files on main at that commit. No version bump, release, engine, credentials, vault, web permissions, blocking or authentication changes.

### G6 · Session restore performance

- tab-restore.js builds the tab strip and selects the foreground tab once. renderer.js now creates the guest and its listeners on first use, avoids duplicate mute writes, drops sleeping previews and indexes tab elements for island updates. A restored sleeping tab can have a null view until first use. Call wakeTab before using it. Existing live-tab sleep behavior is preserved.
- index.html and the package file list load the helper. No settings, storage, main process, version or release changes. test/appearance.js shares its simulated services with test/performance.js and test/restore.js.
- See test/PERFORMANCE.md for the 1, 10 and 30 tab results, methodology and outstanding Windows checks. The measurements cover Chromium renderer startup and JS heap with simulated Electron services. No total Windows memory or native launch figures were obtained. npm start and node test/smoke.js could not open the first Electron window on this Linux host.

### A · Interface sounds

- Follow-up in sounds.js, test/sounds.js. The lock window now accepts its first focus event within 750 ms of loading, while keeping the five-second expiry. The deterministic timing tests passed. Please check the sound by ear on Windows. No new settings. The native startup block below still applies.
- Added sounds.js to the browser and lock window and the package.json file list. Updated renderer.js, styles.css, main.js settings, and the translation sources and output. The English master in this archive is i18n-src/en.txt.
- Reused uiSounds (boolean, default false). Added uiSoundVolume (integer 0–100, default 35). The volume is independent of video limits. The mute button, lost focus, cover and decoy mode suppress cues.
- The lock button and menu leave a one-use local volume and time for the arriving lock window, valid for five seconds. Automatic and panic locks are deliberately silent. Unlock plays in the new browser window. No delay or password code change.
- The Linux host blocks the sockets Electron needs on startup. npm start and node test/smoke.js could not start Sultan, including on the original source. Tested the actual renderer in headless Chromium with substitute Electron methods in English, German and Arabic. Verified default silence, switch, volume, tab, hover, blocked popup, error, download, mute and lock cue events. Translation build passed.
- Claude should check the sound balance, window focus on manual lock and Web Audio on unlock on Windows, then run the native tests.

### B · Motion

- Follow-up in renderer.js, styles.css, test/appearance.js. Clear entrance styles after completion or cancellation on tabs, the unlock logo and settings headings. The Chromium test now switches motion off and on and checks both existing and new tabs. No new settings. The native startup block below still applies.
- Updated renderer.js, styles.css, theme.js, start.html, start.js, main.js settings and translations. Added animations = full (default), reduced or off. Reduced keeps short fades. The operating system's reduced-motion preference disables animation even in Full mode.
- Tabs, panels, settings, notifications and buttons use short CSS feedback. The arriving window animates the crest after unlock. Closing destroys the view immediately and animates an inert copy of the tab. New Sultan pages stop living wallpaper motion in Reduced and Off.
- Translation build and three-language Chromium checks passed, including system preference changes and immediate tab removal. Native startup remains blocked. Please check the unlock transition with a real Windows window manager.

### C · Layout and patterns

- P1 C7–12 (Astra 3). Fixed light Find button contrast in styles.css. Extended test/accessibility.js to both themes and test/start-layout.js to all nine clock and tile pairs. Chromium passed 80 axe checks and 27 layout cases. Two final 56-view captures matched after earlier RTL address bar pixel variation. Windows checks remain separate.
- Follow-up in renderer.js, start.js, test/appearance.js. Refresh the clock and colours on local start pages without reloading. The Chromium test checks that search text survives, external pages get no preview, and a personal picture waits for a new page. No new settings. The native startup block below still applies.
- Added cornerStyle = sharp (default), soft or round, uiDensity = compact, normal (default) or roomy, and sidebarPosition = left (default) or right. Extended wallpaper with orbit, weave and dunes. Defaults and allowed values are the only main.js edits in A–C.
- Updated theme.js, renderer.js, styles.css, start.html, start.js and translations. Shared the wallpaper picker between Settings and Quick setup. Existing personal pictures still come from the original preload when a new page opens. The new patterns are static CSS with a live local preview.
- English, German and Arabic Chromium checks passed for the controls, all three patterns, right-hand drawer alignment and resizing a pinned panel. Translation build passed. Native startup remains blocked. Check the right sidebar beside Windows title bar buttons and a real pinned site.

### D · Keyboard and readability

Astra 3 · P2 13–18. test/rtl-layout.js now checks long mixed Arabic and Hebrew URLs offline across both themes. All 240 cases passed. Live-region mutations passed for tab actions. Separately verified #99 at 44a0d0b and #115 at 86e6727 in Chromium. Windows High Contrast, Narrator speech and native guest zoom still need Windows checks.

- Follow-up in renderer.js, test/appearance.js. Retain buttons during progress updates and label each progress bar with the filename. The Chromium test checks pause, resume, completion and unknown totals. Please check Narrator on Windows and coordinate renderDownloads with G5. No new settings. The native startup block below still applies.
- Updated renderer.js, theme.js, styles.css, index.html, lock.html, error.html, start.html, start.js and start-decoy.html. Added ui-access.js to the UI pages and the packaging list. No settings added. lock.js is unchanged.
- Added translated icon and field names, focus indicators, dialog focus containment and return, keyboard access to the menu, tab strip, tab search, password visibility buttons, resize handles and list reordering. Kept the toast status region mounted. Corrected low-contrast swatches, small text and accent text.
- Added test/appearance.js for headless Chromium with substitute Electron methods. Run with node test/appearance.js followed by the path to Chrome. This supplements the native smoke test.
- Chromium checks passed in English, German and Arabic, including 860 × 520 layout checks. Automated axe checks found no remaining violations in tested views. Some surfaces, including gradients, require visual judgment. No screen-reader certification. Please verify with Narrator, native window controls and a real guest tab on Windows. The native startup limitation still applies.

### E · Translation review

Astra 3 · test/appearance-locales.js now shares the active catalogue rules from test/i18n-completeness.js. It checks visibility and scale at 100% and 150%. All 55 locales passed. No settings changed. Native smoke failed at startup on Linux because the Electron single-instance socket was denied. Windows smoke and listening checks remain open.

- Follow-up in renderer.js, test/appearance.js. Reuse existing translations for three English-only captions in the menu, Settings and Quick setup. No dictionary changes. The Chromium test checks all three labels and accepts --all-languages for a full run. No new settings. The native startup block below still applies.
- Updated renderer.js and i18n-src, then regenerated i18n with node tools/i18n-build.js. No settings added. All 55 languages include the new settings. Each has the same 19 new entries (786–804). English (US) uses the source directly.
- Corrected old directions that assumed the sidebar was on the left. Removed third-party comparisons from the old introductory copy. The two related external bookmark sources use Browser (O) and Browser (OG) in the interface, with their original importer IDs unchanged. Check that these abbreviations are clear enough.
- Reviewed wording for the appearance controls, translation settings and other messages in selected languages including German, Arabic, French and Spanish. Checked all language files for the exact spelling of Sultan, Google, Widevine and Netflix. This is a targeted review. Native speakers can still improve the translations.
- Translation build and three-language Chromium checks passed. Native startup remains blocked.

### F · Documentation and final checks

- Follow-up in README.md. Added a PowerShell walkthrough for the language build, Chromium tests, native smoke test and manual review in a fresh profile. The colour picker is now described by its rainbow border. The Windows commands still need a Windows run. No new settings. The native startup block below still applies.
- Updated README.md with a guide to Look and feel, instructions for seeing the new backgrounds and keyboard shortcuts. Drafted release-notes/2.5.0.md. No settings added. The version is still 2.4.0. The separate 2.4.1 notes are untouched.
- JavaScript syntax, translation rebuild and the English, German and Arabic Chromium tests passed. All nine requested cues produced audio in an offline rendering check. The new settings accepted valid values and rejected invalid choices. Volume stayed in the 0–100 range. Tests of solid accent colours passed the 4.5:1 contrast threshold.
- Windows review is still needed. Run npm start and node test/smoke.js in a Windows checkout, check manual lock and unlock sound timing by ear, and try the right sidebar, keyboard and Narrator with real pages. The Linux environment blocked Electron startup before a window could open.
- The six commits are included here. Do not reapply the offline patch. If 2.4.1 must ship with the default language change alone, use the pre-UI commit 9562ae7 as the starting point for that work.

## Mini player keyboard focus · Astra 3

In ui-access.js, recover focus only when a hidden or disabled media control has left the document body focused. Prefer a usable player control, then the address field. test/media-layout.js covers a custom toolbar, late replies and losing the final source. No new settings.

The Chromium audit from #140 passed 20/20 after 8/20 on each original tree (3d84eea and #96 b68d057). The separate model omits ui-access.js. Use the actual browser audit for this fix. Native Windows keyboard and assistive technology remain unverified.

Follow-up to #144. With two playing tabs and the title hidden, a pending Play or Pause now leaves keyboard focus on Next. If the second source disappears while Play is busy, focus moves to the address field. The media-layout test exercises Enter on Next, source loss and a late guest reply in English, Arabic and German. Windows Narrator remains unverified.

## Toolbar · Snapshot · Palette · Tab audio · Astra 2

Source was GitHub main 7ebd719 (2.4.0). The brief came without a source archive. This tree already has English entries through 857 and 16 configurable controls including the camera. The live DOM and allowlist agree. The site control stays in the address field and the additional next-source button is created at runtime. No version, release or workflow changes.

### Implementation and shared edits

- palette.js orders visits by time before taking 100, matches joined words and single-character word edits, and focuses the selected tab button. Toggle actions keep focus in the combobox.
- find-page.js invalidates isolated ranges on text or child changes and checks the guest again before returning. find-ui.js discards pending searches on navigation, restores prior focus on Escape and shows the existing unavailable message after two seconds without a native result. A late matching native result can still replace it.
- snapshot-ui.js clears the drawing surface before replaying marks, including over transparent pixels.
- Shared renderer.js around 193–201 and 785–787 updates the mute notice and mini-player title on title changes. Around 3516, manual lock clears session host mutes. Automatic lock destroys the renderer.
- Shared styles.css around 210–211 and 779 truncates the notice title and reserves mini-player title width.
- Shared README.md around 179–182, 314–315 and 324–327 covers features, customization, capture limits and protected-page Find.
- No new i18n range. Reused English line 645 for “Not available.” The build left all dictionaries unchanged. No index.html or main.js edits.

### Tests and results

Baseline and final checks passed on Linux with Chromium and simulated Electron services. All 73 JavaScript files passed node --check. node tools/i18n-build.js reported no missing lines. The final appearance suite also passed in English, German and Arabic.

- test/toolbar.js passed four tests including live DOM parity, production settings sanitization, startup and empty layout at 860 × 520, translation and media visibility, title truncation, ordering, partial drag cancellation, Save across reload and Reset.
- test/snapshot.js passed production IPC registration with simulated senders, host, guest, mode and unlock state. All three modes, outside drag, explicit exports, no HTTP(S) requests, exact pen and arrow undo, 19,999/20,000/20,001 heights and 2,001 width passed. A real Chromium fixture produced sticky headers at rows 0, 100 and 200 and restored offsets 0 and 135. Switching tabs during a pending tile closed the preview, restored scroll and allowed recapture.
- test/palette.js passed all 55 languages. Includes menu and shortcut mapping, decoy exclusions, boss dismissal, source groups, time rank 100 versus 101, typo and joined-word matching, Arabic and Japanese queries, navigation, focus and selected option state.
- test/tab-audio.js passed all 55 languages. Includes all 32 mute combinations, background and split precedence, exact hosts, later visits, Fresh start, manual lock, speaker isolation and simulated media pause/resume.
- test/find.js passed all 55 languages. Includes isolated Chromium ranges, frame, field and shadow exclusion, Arabic text, delayed navigation and mutation results, focus restoration with a frame standing in for guest input, and native timeout. Extended fixtures run once where language independent.

### Windows verification items

- Check native Ctrl+K, Ctrl+Shift+S, Ctrl+F, Alt+M, Escape, menu dispatch and boss mode with shell and guest focus. Verify protected pages, a focused webview input and focus after tab changes.
- Use Narrator for selection, toggle state, Find counts, timeout and capture notices. Check physical drag, drop, cancellation, minimum size, display scaling and saved layout after restart.
- Check Electron capture at several zoom and DPI levels, sticky or shifting pages, cancellation and scroll restoration. Inspect actual copied pixels and the PNG Save dialog, including cancellation and reopening the file.
- Listen on physical speakers and headphones. Check unplug, pause/resume, tab and host mutes, split visibility, focus loss, boss mode, Fresh start and manual and automatic lock followed by unlock. Confirm session mutes are gone.
- Native Electron launch and smoke tests were deliberately omitted on this Linux host because of the documented socket restriction.

## UI polish · Docs · Release readiness · Astra 4

**21 December 2026 · Hold for Windows verification.** The source is version 2.4.0 at integrated main `7ebd7192a788758ce62a6f65f728acd0db4b5b33` plus this change and Astra 2’s verified handoff. All 218 original files were checked against their GitHub blob identifiers before editing. The brief’s earlier 786–804 language range is present in this newer tree, which runs through English line 857. The final tree has 220 tracked files.

### Changes and merge points

- **G6.** `tab-restore.js` accepts a supplied tab mute flag. `test/restore.js` covers an inert sleeping tab with a null view, hover preview without capture, mute before wake, one guest and one mute write on activation, and a folded island shrinking from +2 to +1. The fixture attaches session-local opener links to the restored strip. Neither opener links nor a new mute field were added to the on-disk format. `test/performance.js` and [the measurement report](test/PERFORMANCE.md#50-tab-stress-test) add 50 tabs.
- **A.** `sounds.js` drops the unlock sound. `test/sounds.js` drives the idle and panic handlers with substitutes for Electron, checks oscillator event lists, two arrivals, 749/751 ms focus and 4,999/5,001 ms expiry, and overlapping suppression states. The owner approved the narrow update to `test/settings-validation.js` around lines 60–73. Sound volume accepts finite values from 0 to 100 and rounds them. Invalid input contributes no sound-volume field, preserving the previous level. The video limit still clamps. The initial setting remains 35%.
- **B–D.** `ui-access.js` keeps keyboard focus inside History’s inline confirmation. `test/appearance.js` covers cancellation, completion, system preference changes after load, detached guests and inert closing copies, still wallpapers, static Settings and error surfaces, live local colour and clock changes, pointer and arrow resizing on the right, two download labels, confirmation focus and eight accents across three pattern captions. 860 × 520 is also the native minimum. A second size of 1280 × 800 was checked. Astra 1’s existing `test/bookmarks-ui.js` covers bar density at 34/38/42 px. Downloads has no additional confirmation in this checkout. The History and Downloads modules and their tests were left intact.
- **E.** New `test/i18n-completeness.js` checks the nineteen exact line numbers per language, key sets, existing captions, product spelling and removed UI strings. It runs from the appearance suite too. US English uses the source, British English uses an overlay and sixteen catalogues omit twelve retired lines deliberately excluded by the builder. This corrects the earlier missing-key alert. No active entry was missing and no catalogue edit was needed.
- **Shared edits.** `renderer.js` around 1152–1156 and 1264 detaches a closing view and refreshes island counts after background and bulk closes. Line 2969 uses the translatable Sultan Control heading in the update notice. Lines 3514–3521 and 3944 suppress cues under the privacy cover and on a fresh unlock. `main.js` around 199–202 only changes validation of the existing sound-volume field. Astra 2’s renderer edits at 193–201, 785–787 and 3523 and styles around 210 and 779 are preserved. No other shared runtime files changed.
- **F.** Updated `README.md`, `release-notes/2.5.0.md`, this log and the new [Windows checklist](WINDOWS-CHECKLIST.md). No version, workflow, signing, engine or persistence changes. The ZIP is a source tree without installed dependencies.

### Performance warning

The first 50-tab medians were **1,486.6 ms ready, 249.4 ms restore and 1,096.14 KiB JS heap**. Restore was **4.45×** the same run’s 30-tab value of 56.1 ms. The unchanged checkout also crossed 2×. A separate repeat after the other suites finished measured **687.9 ms ready, 69.5 ms restore and 1,095.42 KiB** at 50, against 1,198.7 ms, 112.4 ms and 1,078.02 KiB at 30. Each case created and attached one guest with one mute and one scroll. Both sets of absolute times exceed twice the historical 30-tab times on the earlier host. Treat the first warning as unresolved until a controlled repeat on Windows. The native saver caps the web tab list at 40. The synthetic 50-tab fixture exercises renderer capacity.

### Release decision and remaining integration

Prefer **2.4.0 → 2.5.0** as a single UI and features release after verification. The draft includes integrated bookmarks, history, downloads, toolbar, snapshots, palette, audio, Find, reader, site controls, tab groups and start-page work. If the English default must ship earlier, prepare **2.4.1** separately from pre-UI `9562ae7` with its existing note. The owner alone changes the version after the checklist passes. A new version may trigger publication.

Astra 2’s ZIP and patch arrived during packaging. The archive SHA-256 was `978bc72b62effd9a62936823e59c0fcc31c025710843d0dcd0d4423fb10a7672`. Applying the patch to an untouched base reproduced all 218 files byte for byte. The combined tree keeps the media titles, session mute reset, snapshot undo, palette search and focus, and Find fixes in the appended Astra 2 entry above. The manual lock handler clears both host mutes and recent tabs before passing the one-use cue. Both README changes are folded in. Ten Astra 2 files outside the shared documentation and renderer match the supplied archive exactly.

No separate Astra 1 archive was available at integration. Check any incoming changes to bookmarks, history, file actions and downloads against this tree and fold new user-facing behavior into the notes. Review separate download proposals #57 and #59 before describing either as shipped. UI drafts #58 and #60–66 are separate. Preserve shared UI edits and translation numbering, rebuild languages, then rerun the affected suites and Windows checks before release.

### Test results · 21 December 2026

The table records the complete Astra 4 pass before the Astra 2 archive arrived. The combined-tree reruns follow it.

Linux with Node.js 24.24.0, HeadlessChrome 158.0.8127.0, Puppeteer Core 26.3.0 and axe-core 4.14.1. The Chromium path below points to the local headless launcher. The Windows checklist uses the installed Chrome executable. The comparison directory is the untouched integrated checkout. Browser tests use simulated Electron services. No native launch was attempted. The initial bookmark and Reader runs lacked parse5 and Readability. Both passed after installing the locked versions 8.1.1 and 0.6.0 in the temporary test environment.

| Suite | Command | Chromium | Result |
| --- | --- | --- | --- |
| Syntax | `node --check` on each root, tools, test and build JavaScript file | Unneeded | Pass · 73 before, 74 after |
| Language build | `node tools/i18n-build.js` | Unneeded | Pass · no missing lines or generated changes |
| accessibility | `node test/accessibility.js "$chrome" "$axe"` | Yes | Pass · 40 scans, zero violations |
| appearance | `node test/appearance.js "$chrome"` | Yes | Pass · en-US, de, ar |
| bookmarks-ui | `node test/bookmarks-ui.js "$chrome"` | Yes | Pass |
| bookmarks | `node test/bookmarks.js` | Unneeded | Pass |
| compact-tabs | `node test/compact-tabs.js "$chrome"` | Yes | Pass |
| download-states | `node test/download-states.js "$chrome"` | Yes | Pass |
| downloads | `node test/downloads.js` | Unneeded | Pass |
| feature-views | Loaded by accessibility, rtl-layout and visual-regression | Yes | Pass · shared helper |
| find | `node test/find.js "$chrome"` | Yes | Pass |
| history | `node test/history.js "$chrome"` | Yes | Pass |
| i18n-completeness | `node test/i18n-completeness.js` | Unneeded | Pass · 55 languages |
| lazy-panels | `node test/lazy-panels.js "$chrome"` | Yes | Pass |
| media-sources | `node test/media-sources.js "$chrome"` | Yes | Pass |
| palette | `node test/palette.js "$chrome"` | Yes | Pass |
| panel-lifetime | `node test/panel-lifetime.js "$chrome"` | Yes | Pass |
| performance | `node test/performance.js "$chrome" ../baseline 11` | Yes | Pass · two runs, timing warning above |
| reader | `node test/reader.js "$chrome"` | Yes | Pass |
| reopen-group | `node test/reopen-group.js "$chrome"` | Yes | Pass |
| restore | `node test/restore.js "$chrome"` | Yes | Pass |
| rtl-layout | `node test/rtl-layout.js "$chrome"` | Yes | Pass · 120 checks, zero failures |
| settings-layout | `node test/settings-layout.js "$chrome"` | Yes | Pass |
| settings-validation | `node test/settings-validation.js` | Unneeded | Pass · 58 tests |
| shortcuts | `node test/shortcuts.js "$chrome"` | Yes | Pass |
| site-info | `node test/site-info.js "$chrome"` | Yes | Pass |
| site-zoom | `node test/site-zoom.js "$chrome"` | Yes | Pass |
| smoke | `node test/smoke.js` | Native Electron | Pending · Windows only |
| snapshot | `node test/snapshot.js "$chrome"` | Yes | Pass |
| sounds | `node test/sounds.js` | Unneeded | Pass |
| speed-dial | `node test/speed-dial.js "$chrome"` | Yes | Pass |
| speed-feedback | `node test/speed-feedback.js "$chrome"` | Yes | Pass |
| tab-audio | `node test/tab-audio.js "$chrome"` | Yes | Pass |
| tab-cards | `node test/tab-cards.js "$chrome"` | Yes | Pass |
| tab-cleanup | `node test/tab-cleanup.js "$chrome"` | Yes | Pass |
| tab-duplicate | `node test/tab-duplicate.js "$chrome"` | Yes | Pass |
| tab-groups | `node test/tab-groups.js "$chrome"` | Yes | Pass |
| tab-overflow | `node test/tab-overflow.js "$chrome"` | Yes | Pass |
| tab-search-selection | `node test/tab-search-selection.js "$chrome"` | Yes | Pass |
| toolbar | `node test/toolbar.js` | Unneeded | Pass |
| translation-picker | `node test/translation-picker.js "$chrome"` | Yes | Pass |
| visual-regression | `node test/visual-regression.js "$chrome" ../final-views` | Yes | Pass · 30 of 30 PNGs matched the baseline byte for byte |

All 38 runnable entry points completed successfully. The performance warning is separate from the runner’s exit status. `$axe` is the path to `axe-core/axe.min.js`. For the visual comparison the same screenshot command ran from the original checkout into a second empty directory. Files were compared by name and bytes. The update-notice heading received a separate three-language appearance rerun.

**Left for Windows.** Follow [WINDOWS-CHECKLIST.md](WINDOWS-CHECKLIST.md) for the complete commands, click paths, owners and pass criteria. Outstanding work includes native smoke and timing, lock focus and audio by ear, Narrator and display scaling, native keyboard and drag behavior, site prompts, reader and media guests, downloads and Explorer, old-profile and backup checks, clipboard capture, packaged imports, Widevine production verification and language review. No installer or public release was produced.


### Combined verification · 21 December 2026

After including Astra 2, all 74 JavaScript syntax checks and the translation build passed with no dictionary changes. The following 17 targeted entry points passed again. The toolbar run supplied Chromium to include its new fourth test. Palette, Find, tab audio and appearance used the default English, German and Arabic runs. Astra 2’s separate all-language results are recorded above.

| Suite | Combined command | Result |
| --- | --- | --- |
| i18n-completeness | `node test/i18n-completeness.js` | Pass · 55 languages |
| sounds | `node test/sounds.js` | Pass |
| settings-validation | `node test/settings-validation.js` | Pass · 58 tests |
| toolbar | `node test/toolbar.js "$chrome"` | Pass · 4 tests, zero skipped |
| snapshot | `node test/snapshot.js "$chrome"` | Pass |
| palette | `node test/palette.js "$chrome"` | Pass |
| find | `node test/find.js "$chrome"` | Pass |
| tab-audio | `node test/tab-audio.js "$chrome"` | Pass |
| appearance | `node test/appearance.js "$chrome"` | Pass |
| restore | `node test/restore.js "$chrome"` | Pass |
| media-sources | `node test/media-sources.js "$chrome"` | Pass |
| speed-feedback | `node test/speed-feedback.js "$chrome"` | Pass |
| lazy-panels | `node test/lazy-panels.js "$chrome"` | Pass |
| panel-lifetime | `node test/panel-lifetime.js "$chrome"` | Pass |
| rtl-layout | `node test/rtl-layout.js "$chrome"` | Pass · 120 checks, zero failures |
| accessibility | `node test/accessibility.js "$chrome" "$axe"` | Pass · 40 scans, zero violations |
| visual-regression | `node test/visual-regression.js "$chrome" ../merged-views` | Pass · 30 PNGs matched the original checkout byte for byte |

The earlier benchmark applies to the Astra 4 pass. Rerun it on the combined Windows candidate. For integration, use either the complete combined archive or apply the incremental Astra 4 patch to the matching Astra 2 tree. That patch is based on the verified Astra 2 source, so applying both packages would duplicate changes.
## Bookmarks · Downloads · History · Astra 1

### Integration and scope

Used the merged Sultan 2.4.0 source at `7ebd7192a788758ce62a6f65f728acd0db4b5b33` from PR #56. The older source ZIP predates the requested managers and tests. The merged tree includes translation lines 786–804 and continues through 857. Before editing, all 73 JavaScript files passed syntax checks. The language build, bookmark model and UI tests and download action tests passed.

This handoff includes the full source tree. When combining parallel work, take only the files and shared edits listed below. No changes to the version, main process, vault, encryption, dependencies, engine, release workflows or other Astras’ modules.

### Implementation

- `bookmarks.js` and `bookmarks-ui.js` recover usable links around damaged HTML, enforce the import size limit after reading, preserve existing order and skip duplicate URLs. The existing localized read error now includes the accepted formats and 64 MiB limit. The main process reports the same error for oversized and unreadable files.
- Removing the automatic **Imported** folder promotes its children and directs later imports to the top level. A surviving favorite or folder carries the optional `importToRoot` flag through the existing encrypted save path. If the list is empty, the choice lasts for that live list. Closing with no records left resets it. There are no placeholder favorites or separate files.
- Bookmark edits focus the affected row. Deletion focuses an adjacent or promoted item when possible. Keyboard reordering is available only with an empty filter. **Browser (O)** and **Browser (OG)** still send the original `Opera` and `Opera GX` IDs. The abbreviations may be hard to distinguish for first-time users. Please review their clarity before release.
- `download-actions.js` checks the stored record and URL chain and prevents concurrent retry dispatches for one record. `downloads-ui.js` keeps controls and focus stable during progress, search and cleanup. Search uses the displayed and original filenames and any supplied page title. Ordinary native reports currently provide filenames and a saved basename. The title field is optional and was tested with simulated reports.
- `history-ui.js` distinguishes a visit URL from the range, query and count of a filtered deletion, even for one result. The target set stays fixed while results change. Tab and Shift+Tab stay in the confirmation. Escape cancels before saving. Deletion calls the existing save bridge immediately when retention is enabled. New visits, including a return to the same URL, survive.

### Shared edits in this tree

- `renderer.js` around lines 72–77 defers scheduled history snapshots until a pending deletion settles. Lines 2064–2071 reset download rate samples on pause and resume and keep the original filename and available title.
- `README.md` around lines 168 and 173 clarifies the start page and adds Ctrl+J and Ctrl+H to **Use the keyboard**. Lines 196–201 cover folders, search, the first 12 links, import size, order, duplicates and removal of **Imported**.
- `HANDOFF-LOG.md` has only this appended section. No edits to the shared markup or stylesheet.
- No new i18n line range. Existing localized strings, standard format and unit symbols and locale-aware number and date formatting cover these changes. `node tools/i18n-build.js` rebuilt 54 dictionaries plus the US English source with no missing lines or changed output.

### Checks passed on Linux

Node 24.24.0 and headless Chromium 158.0.8127.0 ran against local pages with stand-ins for Electron. All 75 JavaScript files in the root, tools, build and test directories passed `node --check`.

| Test file | Coverage |
| --- | --- |
| `test/bookmarks.js` expanded | Malformed HTML, six nested levels, duplicate titles and URLs, parent deletion in either order, Unicode round trips, reordered items, speed dials, reimport and more than 200 records. Simulated file dialogs and IPC used a real 64 MiB minus one byte payload, an oversized stat and an oversized in-memory input. No partial save. |
| `test/bookmarks-ui.js` expanded | All 55 languages with `--all-languages`. Extended keyboard, focus, import, display and export checks in English, German and Arabic. Arabic also exercised nested paths, edit targets and pointer dragging. |
| `test/downloads.js` expanded | Five passing tests. Actual IPC and will-download handlers ran with simulated services. Covered stale and concurrent IDs, rejection recovery, retry eligibility, risky-file cancellation and tracked file actions. |
| `test/downloads-ui.js` new | Berlin midnight, both DST transitions, unknown totals, pause and resume with reported and sampled rates, ETA, retry visibility, title and filename search, scroll restoration, focus during updates and Cleaner retention of active transfers. |
| `test/history-ui.js` new | New York midnight, recent visits in the week view, live search through 2,000 entries, empty results during confirmation, distinct deletion scopes, synchronous bridge invocation, follow-up visits, hotkey mapping, menu, sidebar, tab order and Escape. |

Unchanged regression suites also passed in Chromium. They were `test/download-states.js`, `test/history.js`, `test/appearance.js`, `test/shortcuts.js`, `test/panel-lifetime.js`, `test/lazy-panels.js` and `test/speed-dial.js`. Coverage included Berlin's 23-hour and 25-hour history days, failed saves, memory-only and decoy deletion, three-language appearance and shortcuts, 50 panel cycles and speed-dial ordering.

### Windows verification items

No native Electron startup or smoke test was attempted for this assignment. Use a disposable Windows profile with test data.

- Run native startup and the smoke suite. Verify lock, unlock, restart and persistence of bookmark order, folder promotion, the deleted import folder choice and speed dials. Check decoy isolation.
- Use native Chrome and Edge files, HTML exports and detected browser profiles. Check the two abbreviated labels, cancel and read errors, files just below and above 64 MiB, and Unicode folders after export and reimport. Check Arabic targets and focus at Windows display scales.
- Exercise actual HTTP(S) download cancellation, failure, repeated retry, the risky-file guard, Save dialog, pause, resume, speed, ETA and late progress during removal or Cleaner. Confirm blob URLs, private videos and custom streams have no retry. Check Open, Show in folder and **drag a completed file to the Windows desktop**. No real desktop drag was attempted here.
- Check Ctrl+H and Ctrl+J from a focused guest page, sidebar and menu entry points, search focus, Tab, Shift+Tab and Escape. Verify history deletion across lock and restart, a new visit made during deletion, and behavior with Keep history off or in decoy mode.
- Use Windows Narrator to check bookmark controls, progress and paused state, search results and both history confirmations, including focus after cancel, save and failure.

## Bookmarks/Downloads/History hardening · Astra 1 (follow-up)

The starting tree at `5087593` matched all 220 files in the prior Astra 1 delivery. The version remains 2.4.0. This pass adds no settings, screens or dependencies. The vault, passwords, encryption, retry rules, bookmark merge logic and history code are unchanged.

### Changes and merge notes

- **1.1** In `bookmarks.js`, typed import errors distinguish an unrecognized file from damaged JSON or a truncated bookmark export. A broken row between usable links can still be skipped. A cut-off list fails before any records are saved. A valid empty export still returns zero additions.
- **1.2** In `bookmarks-ui.js`, the editor and **Add this page** normalize both saved and incoming HTTP(S) addresses. This covers older records without a final slash, hostname case and default ports. The model treats a hostname with `www.` and one without it as distinct. The UI preserves that distinction.
- **1.3** In `bookmarks.js`, an explicit stack replaces recursive HTML output. The existing limit for merging imported folders is unchanged. The deep export test verifies parsing through the leaf and does not attempt to merge a 50,000-level import.
- **1.4** In `downloads-ui.js`, a successful single removal refreshes the badge even if the drawer closed during the request. Bulk cleanup also refreshes it after all replies, including partial failures. Only active transfers count.
- **1.5** No change. An additional Chromium check revisited the same URL after opening a filtered week deletion and before confirming it. The new visit survived in memory and in the snapshot sent to the simulated save bridge. The results refreshed to one match and search regained focus.

### Shared files and translation range

- `main.js` lines 2810–2815 change only the bookmark import catch block. File access failures, directories and oversize inputs keep the existing read error. The 64 MiB limit and `SULTAN_DIALOG_PATH` are unchanged.
- `renderer.js` lines 2049–2051, 2059 and 2078 define and call the download badge helper. Bulk cleanup lives here so Cleaner can run before the Downloads script loads.
- **Reserved translation lines 858–859** in `i18n-src/en.txt` and entries 858–859 in the other 54 `i18n-src/*.txt` sources. Line 858 is “That isn't a bookmarks file.” Line 859 is “That file is damaged.” The existing read error remains at 694. All 54 generated `i18n/*.json` files changed only by these two keys. If another Astra used this range, renumber this pair together across all sources and rerun `node tools/i18n-build.js`.
- `HANDOFF-LOG.md` from line 267 is this appended section.

### Verification on Linux

- All 75 JavaScript files passed `node --check`. The translation build reported no missing lines. A second build produced identical dictionaries.
- `node test/bookmarks.js` passed. Added actual import handler tests with simulated IPC for all three errors, no partial writes, empty exports and recoverable rows. The new export tests compare exact HTML bytes and parse a 50,000-folder chain down to its Unicode link.
- `node test/downloads.js` passed all five tests. The extended assertions verify first removal succeeds, repeated removal fails and an active row stays.
- `test/bookmarks-ui.js` passed with `--all-languages` in Chromium 158. Both new messages displayed in all 55 languages. English, German and Arabic checks also verified that a duplicate stays in the editor with a localized alert and no save request.
- `test/downloads-ui.js` passed with late single and bulk removal replies, deliberately stale badge states and drawer reopening. The existing download states, history, history UI, appearance, shortcuts, panel lifetime, lazy panels and speed-dial tests also passed.
- Additional local checks compared 100 generated trees byte for byte with the prior exporter. The actual handler used temporary on-disk files through the test path with simulated IPC and a stand-in save call. It accepted exactly 64 MiB and rejected one byte over. Missing files, directories, malformed JSON, unrelated JSON and truncated HTML produced the expected errors.

### Windows verification items

Native Electron startup and smoke tests were not run on Linux. Use a disposable Windows profile and copies of test data.

- Check native open and save dialogs, cancellation, detected Chrome and Edge files, the three error messages and HTML export. Check the real badge after cancellation and cleanup with the drawer closed.
- Lock, reopen and restart with a copy of an old profile. Verify legacy URL duplicates, bookmark folders, history retention and encrypted favorites after unlock.
- Exercise encrypted restore with a deliberately damaged test vault or backup. Confirm the failure is reported and the existing profile stays intact. No real vault or password was used here.

## Combined source integration · Astra 1, 2 and 4

Starting at 7ebd719, this integration includes the superseding Astra 1b patch from Crosswalk, PR #67 (already includes Astra 2) and the independent changes from #57–66. The existing main already includes the earlier stacks through #56. The paused extensions work remains separate.

- The bookmark import errors use 858–859. Open when finished moves to 860. Regenerated the dictionaries and verified all 55 languages against the active strings. The twelve omissions flagged by the visual audit in some locales are retired strings.
- The downloads search targets the search field alongside the folder controls. Matching retains filename and page title support. Row refresh tracks stream restrictions and image-opening eligibility and selection. The retry fixture now models real mode and uses the combined action module.
- All 84 JavaScript syntax checks and 48 runnable test entry points passed with Node and headless Chromium on Linux, using simulated Electron services as applicable. This includes 40 axe scans and 120 RTL checks. An initial screenshot comparison had two pixels of rounding variation in each of two dark site views. Two consecutive standalone sets of 56 PNGs matched exactly.
- See WINDOWS-CHECKLIST.md and the sections above for native verification, including dialogs, audio, assistive technology, performance, restart and lock. No native Electron smoke run or Windows installer validation was performed. Package version and release workflow are unchanged.

## C27 · Print ranges and margins · Astra 2

Ctrl+P and the menu share a form. Blank pages use the native default. Inclusive numbers 1–9999 convert to sorted zero-based ranges. The shared validator merges overlaps and ignores arbitrary printer flags. The main process checks the sender frame and guest and always requests a visible system dialog. English lines 861–862 add Pages and Margins.

Run `node test/print-options.js <chromium> --all-languages` for the renderer and simulated print handler. On Windows check an eight-page fixture with pages 1, 3–5 and 8, each margin preset, printer overrides, cancellation, Narrator and unavailable printers. No physical output verified on Linux.

## C28 · Explicit PDF and HTML export · Astra 2

Ctrl+P offers Save PDF and Save HTML on HTTP(S) pages in the unlocked real profile. PDF uses the C27 selection and converts pixels to inches at 96 px per inch. HTMLOnly saves the whole document and can retain scripts and external references. Files are outside the vault. Each save requires a native destination and stages output beside it before replacing a file. Cancellation returns quietly. A changed guest, lock or main-frame navigation invalidates a pending request.

Run `node test/page-export.js <chromium>` for file handling with simulated Electron APIs and a Chromium PDF page-count check. The C27 all-language fixture also exercises both buttons. On Windows check native overwrite and cancel, real Electron HTMLOnly output, PDF margins, locking during export, access-denied destinations and Narrator.

## 22 December 2026 · Astra 4 · P4 verification and P5 Settings recovery

Started from merged main `c969388`. The P4 fixes in #66 are already present. The strip integration, compact tabs, tab groups and overflow suites passed again on Chromium 158, including 1, 10, 30 and 100 tabs. The end-of-strip tests simulate drop calculations. Physical Windows dragging remains on the checklist.

P5 35–40. The new Settings fixture first failed on unfinished IME input, match counts and both scroll recovery checks. `settings-layout.js` now waits for composition to finish in each search, counts matching field groups or shortcuts using local digits and remembers each category’s vertical position for the lifetime of the dialog. Clearing a query or returning to a category restores the prior position. No new translated labels, stored preferences or shortcut bindings.

Run `node test/settings-recovery.js "$chrome"` with an installed Chrome or Chromium executable. English, Arabic, Hebrew and Japanese passed. The fixture also covers no matches, heading focus and rejection of an occupied shortcut using simulated services. Existing settings-layout, shortcuts and panel-keys checks passed. Syntax checks, the language build and all 55 catalogue checks passed.

P5 41–44. `node test/large-type.js "$chrome"` passed at 360 × 520 in Arabic, Hebrew and Japanese with 34 px text, double spacing, three font stacks and three themes. It checks scroll position through theme changes, the CSS fallback family, focus and overflow. Actual Windows glyph rendering, OS shortcut conflicts, Narrator and native smoke remain unverified.


## 22 December 2026 · Astra 4 · Accessibility and visual polish follow-up

Base `3d84eea` (2.4.1 release integration). Scope: sidebar visual contrast, P2 C29/visual sign-off. On the unchanged base, the new static contrast regression measured untreated light-theme icons at 2.53:1 and paused icons at 1.16:1 against the base chrome; both miss 3:1. The candidate measures 7.78:1 and 6.56:1 respectively. Dark icon and paused colors remain unchanged (6.42:1 and 14.04:1). A double selected border is also provided in forced colors, independently of the focus outline. No core JS, storage, release, translation text, toolbar or panel logic changes.

Run `node test/sidebar-contrast.js` for authored-color calculations, and `node test/sidebar-contrast.js <chromium>` for computed colors and forced-color focus/selection. The static check failed on the base and passed on the candidate. New-test syntax, the translation build (54 translated catalogs), and completeness (55 languages) passed in the reconstructed local source checkout. The English source and de/ar/he generated catalogs were hash-verified against main; no translation edits are proposed. This runner has no Chromium binary behind its launcher, no installed Electron or puppeteer-core. `npm start` and `node test/smoke.js` could not run, and the optional browser check, keyboard traversal, native Windows forced colors, Narrator and shell scale still need execution. Existing P2/P3 and P4–P10 tests remain the relevant coverage. Keep the card open until runtime validation; do not edit renderer.js or main.js during Astra 5's refactor.

Astra 2's 17:04 Crosswalk handoff: ran #99 (ade2bb0) in Chromium. Static checks passed; the first browser fixture incorrectly added `body.plain` in light mode, making the background dark. After Astra 2 removed the class locally, computed contrast and forced-color focus/selection passed. Corrected the branch fixture to run genuine light and dark plus dark-only decoy separately, resetting to normal light before forced-color checks. Astra 4 reran Node static checks and new-test syntax. The exact revised three-mode fixture still needs Chromium execution. Native Windows and Narrator remain pending. No UI change was needed for the fixture correction.

## 22 December 2026 · Astra 4 · P10 print and export accessibility (in progress)

Claimed Crosswalk #wbogo5 from 2.4.1 main `3d84eea` after confirming the C27/C28 renderer is already integrated. Scoped to print dialog markup, styles and synthetic tests; Astra 2 owns export IPC, lock races and file handling. No version, security, persistence or export logic changes.

- 87–88: The new VM fixture fails on main (missing page-range status). The candidate keeps an initially empty status region mounted, associates it with the Pages field, uses existing translated Pages/Try again labels and example, and clears both the error and aria-invalid state after correction. Native Print and Save PDF stay disabled until valid; Save HTML is independent. The VM test passes in all 55 languages.
- 85–86, 89–94: Added actual Chromium keyboard traversal and Escape return tests, including the menu trigger; narrow 430 × 260 CSS-pixel/DPR 2 reflow proxy; German and Arabic labels/mixed numerals; forced-colour button styling; both themes; and six print views in the P9 screenshot matrix (160 full-pass images). **Not yet executed in Chromium.** CSS reflows fields and action buttons, with a non-colour error/disabled cue in forced colours.
- Passed `node test/print-accessibility.js`, `node test/page-export.js` (temporary files and simulated services only), `node tools/i18n-build.js` (54 translated catalogs + US English source, no missing entries), `node test/i18n-completeness.js` (55 languages), and syntax checks of changed JavaScript.
- Blocked here: `npm start` reports Electron not found; `node test/smoke.js` and Chromium runs report missing puppeteer-core; the Chromium launcher has no installed binary. No actual screenshots, pixel comparisons, keyboard/RTL/forced-colour rendering, native smoke or Windows Narrator evidence. Keep this PR draft until a provisioned test environment completes those checks. See WINDOWS-CHECKLIST.md and test/VISUAL.md.

Astra 6 current-main port review (24 December 2026): on `edf5d672` plus exact #105 clean-port #240 (`084f40b9`), the reviewed #87 renderer, print test, visual runner and Windows checklist blobs are unchanged; preserve newer unrelated CSS and documentation. Linux Chromium 138 combined local static 132/132, 40 accessibility scans and actual print suites passed; strict repeat 158/160, print guard 47/48, and pre-existing headless hover failure remain recorded in #87 comment 8012033682. Native Windows #105 prerequisite green independently (#241); the combined candidate still needs its own Windows Chrome 159 default strict repeat, static and native source/package smoke. No version/security/IPC or comparator edits. Historical #96 remains owner-held; this main-based port does not require the refactor for its source changes, but integration/merge decision remains with the owner.
## Astra 3 — Current-main selected-tab session restore port

Review-only clean port of #85 and its preferred #145 persistence test, based on `edf5d67213961e9c6f7b380b3b1fa8d4eb161feb`. All four pre-existing touched code/test predecessor blobs match the original main base exactly; the new session-report file was absent on both. Five exact owner blobs are preserved, including the sole shipping change to the tabs report handler. Pins are counted separately and a selected regular tab beyond 40 replaces slot 40 while preserving the first 39. Save/panic behavior, version and protected areas are unchanged.

Fresh local Node v24.24.0 test with identical #145/settings and #85/session fixtures: original current-main handler 62/64 (two intended failures: pins consume regular capacity; selected tab beyond the limit lost), candidate 64/64. Five JS syntax checks passed; raw Git blob hashes checked. This local partial checkout lacks Electron, a working Chromium executable, puppeteer-core and opencc-js. No new browser, native startup/smoke or catalogue build pass is claimed; run on exact port and accepted final integration tree before merge. #148 is historical native evidence only. Do not combine duplicate #127 or original #85/#145 deltas, and do not touch #96.
## Astra 5 · Tab overflow and recently closed follow-up
Base: `3d84eea`. Existing C1/C5 overflow and recently closed search are already integrated; preserve their workspace ordering, global search and ephemeral history. Astra 3's #88 owns workspace restoration; #90 owns the combined tab workflow. This separate change refreshes either open search list after a new background/restored tab joins, retaining the current highlighted result by identity. No UI copy, storage or packaging changes.

An isolated Node VM run of the production newTab, matching, redraw and refresh functions with stubbed DOM failed before (one result rather than two) and passed after. Added coverage in `test/tab-search-selection.js` for both search modes and selection/focus retention. The Chromium integration suite and native Windows execution remain pending: this runner's Chromium launcher has no underlying executable. Run `node test/tab-search-selection.js <Chromium path>` and the existing tab-overflow/reopen-group suites before merge.

Astra 6 clean port: current main `edf5d672`; all three product/test blobs reproduced exactly from #93. Local Node syntax checks and recently-closed contract 4/4 passed on both baseline and candidate; comparison is compatibility coverage, not a red/green insertion test. Browser/Windows verification separate.

## Astra 3 · Tab integration check for the #96 review

Run `node test/tab-reopen-integration.js <Chromium path> <candidate directory>` against a candidate with built translations and all four tab changes below. The test uses simulated Electron services and local pages. It expects the combined behavior and will fail on plain main.

The selected recently closed result must survive insertion of a same-title background tab. Enter must restore its original workspace, encoded URL and keyboard focus. A delayed Close right action must leave the reopened tab intact after the active tab changes.

| Change removed in isolation | Expected failure |
| --- | --- |
| #88 at 2632566 | Reopens in the wrong workspace |
| #93 at 5a9810c | Background match missing from open search |
| #118 at bff38db | Composed query misses decomposed title |
| #119 at 0ad40ce | Stale close removes two tabs |

Both query cases passed on local copies of 3d84eea and b68d057 with the four renderer diffs applied to renderer.js and renderer-tabs.js respectively. All eight omission checks failed as expected. The workspace-40, tab-search-selection, reopen-group and tab-cleanup suites also passed on each combination. Repeat against the final candidate after coordinator review. No production changes are included here.

Astra 6 isolated #152 integration: four verified owner renderer hunks reconciled on edf5d672 without conflicts; exact individual test blobs retained plus exact combined fixture. Native and the combined Chrome test are separate verification-only gates. No main, version, or #96 changes; coordinator decides final merge.
## Astra 3 · Restore hidden toolbar buttons from the command palette

In the regular browser, press Ctrl+K, search for the translated Customise toolbar command and press Enter. From Close, press Shift+Tab three times to reach Reset to default. Press Enter, Tab twice and Enter to save. The command uses the existing editor and is omitted from the decoy palette.

Run `node test/palette.js <Chromium path> --all-languages`. The fixture starts recovery with every optional toolbar button hidden. It dispatches the mapped hotkey through the simulated bridge, checks that the command occurs once and verifies keyboard navigation, the restored layout and return of address field focus. On Windows, repeat with the physical shortcut and Narrator.
## Astra 3 · Toolbar reorder boundaries

The first Up and last Down buttons expose their unavailable state and drop out of the Tab sequence. A move to either end retains focus on the activating button. Dragging, rebuilding and resetting the list also refresh the boundaries. This change is independent of #147, which handles Save.

Run `node test/toolbar-order.js <Chromium path>` and `node test/toolbar.js <Chromium path>`. On Windows, check that Narrator announces the new position and unavailable direction after moving a row to each end.
## Astra 3 · Keyboard focus in Customise toolbar

Saving keeps the Save button focusable while guarding against duplicate submissions. A failed write leaves keyboard retry available. If a successful save hides the toolbar opener, focus falls back to the address field. An unchanged opener still receives focus normally.

Run `node test/toolbar.js <Chromium path>` for pending, duplicate, retry and opener checks. The browser test uses simulated settings writes. On Windows, open the editor from Home using the keyboard, hide Home and save. Verify Narrator announces the address field.
