# Sultan UI handoff

See the [architecture guide](docs/ARCHITECTURE.md) for entry points and test setup. The first seven Astra 2 features were merged through `7fa46f7`. The follow-up PRs below are listed in dependency order. A Chromium result uses simulated Electron APIs unless an entry specifies otherwise.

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

- Follow-up in renderer.js, start.js, test/appearance.js. Refresh the clock and colours on local start pages without reloading. The Chromium test checks that search text survives, external pages get no preview, and a personal picture waits for a new page. No new settings. The native startup block below still applies.
- Added cornerStyle = sharp (default), soft or round, uiDensity = compact, normal (default) or roomy, and sidebarPosition = left (default) or right. Extended wallpaper with orbit, weave and dunes. Defaults and allowed values are the only main.js edits in A–C.
- Updated theme.js, renderer.js, styles.css, start.html, start.js and translations. Shared the wallpaper picker between Settings and Quick setup. Existing personal pictures still come from the original preload when a new page opens. The new patterns are static CSS with a live local preview.
- English, German and Arabic Chromium checks passed for the controls, all three patterns, right-hand drawer alignment and resizing a pinned panel. Translation build passed. Native startup remains blocked. Check the right sidebar beside Windows title bar buttons and a real pinned site.

### D · Keyboard and readability

- Follow-up in renderer.js, test/appearance.js. Retain buttons during progress updates and label each progress bar with the filename. The Chromium test checks pause, resume, completion and unknown totals. Please check Narrator on Windows and coordinate renderDownloads with G5. No new settings. The native startup block below still applies.
- Updated renderer.js, theme.js, styles.css, index.html, lock.html, error.html, start.html, start.js and start-decoy.html. Added ui-access.js to the UI pages and the packaging list. No settings added. lock.js is unchanged.
- Added translated icon and field names, focus indicators, dialog focus containment and return, keyboard access to the menu, tab strip, tab search, password visibility buttons, resize handles and list reordering. Kept the toast status region mounted. Corrected low-contrast swatches, small text and accent text.
- Added test/appearance.js for headless Chromium with substitute Electron methods. Run with node test/appearance.js followed by the path to Chrome. This supplements the native smoke test.
- Chromium checks passed in English, German and Arabic, including 860 × 520 layout checks. Automated axe checks found no remaining violations in tested views. Some surfaces, including gradients, require visual judgment. No screen-reader certification. Please verify with Narrator, native window controls and a real guest tab on Windows. The native startup limitation still applies.

### E · Translation review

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
