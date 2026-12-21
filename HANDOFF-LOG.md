# Sultan UI handoff

The six UI commits build on 9562ae7. The supplied archive matched the files on main at that commit. No version bump, release, engine, credentials, vault, web permissions, blocking or authentication changes.

## B3 · Keyboard shortcuts

Settings > Shortcuts has five groups, a local filter and global Settings search. Only the original panic and boss key controls are editable. New en.txt lines 820–824. Companion history, downloads and snapshot bindings appear when their handlers are present. Check the palette after integrating that feature.

B1 correction: the native Back/Forward handler consumes Alt+Left/Right. Speed dial reordering now uses Ctrl+Shift+Left/Right like tab reordering. The speed-dial tests exercise these keys. test/shortcuts.js checks the actual hotkeyFor mapping and the local Chromium UI with simulated services. Check global key registration and focused webviews in Electron on Windows.

## B2 · Tab preview cards

Hover an inactive tab or focus it and press Down. The card shows the title, site and an available renderer working-set reading. A shared process may show the same number on more than one tab. Sleep is guarded during media playback and split view. Existing background muting and the separate audio assignment remain unchanged. No new en.txt lines.

Run test/tab-cards.js with Chrome. It simulates Electron metrics and guest views. Verify actual process numbers, native pointer transitions and media in Windows.

## B1 · Start page and speed dial

Reused the Add a site tile and existing bookmark controls. Drag or use Alt+Left/Right to reorder the first 12 links across folders, retaining their folder IDs and leaving later links alone. Recently closed uses the in-memory list and stable tab IDs. No new language keys. Run test/speed-dial.js with Chrome, then verify webview messages, right-click, saved order after unlock and live clearing on Windows. The local Chromium test simulates Electron services.

## User guide and draft release notes

- Added eight linked how-to pages, the ten Settings categories and updated shortcuts in the README and draft 2.5.0 notes. Companion feature guidance was checked against astra/snapshot and its underlying toolbar, history and downloads changes. Ctrl+K remains marked planned until there is code to verify.
- Checked all 16 relative links, script references, shortcut mappings and the UI regressions. Confirm feature availability, palette shortcut and final wording after combining both queues. No release or package version change.

## Per-site zoom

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

## G6 · Session restore performance

- tab-restore.js builds the tab strip and selects the foreground tab once. renderer.js now creates the guest and its listeners on first use, avoids duplicate mute writes, drops sleeping previews and indexes tab elements for island updates. A restored sleeping tab can have a null view until first use. Call wakeTab before using it. Existing live-tab sleep behavior is preserved.
- index.html and the package file list load the helper. No settings, storage, main process, version or release changes. test/appearance.js shares its simulated services with test/performance.js and test/restore.js.
- See test/PERFORMANCE.md for the 1, 10 and 30 tab results, methodology and outstanding Windows checks. The measurements cover Chromium renderer startup and JS heap with simulated Electron services. No total Windows memory or native launch figures were obtained. npm start and node test/smoke.js could not open the first Electron window on this Linux host.

## A · Interface sounds

- Follow-up in sounds.js, test/sounds.js. The lock window now accepts its first focus event within 750 ms of loading, while keeping the five-second expiry. The deterministic timing tests passed. Please check the sound by ear on Windows. No new settings. The native startup block below still applies.
- Added sounds.js to the browser and lock window and the package.json file list. Updated renderer.js, styles.css, main.js settings, and the translation sources and output. The English master in this archive is i18n-src/en.txt.
- Reused uiSounds (boolean, default false). Added uiSoundVolume (integer 0–100, default 35). The volume is independent of video limits. The mute button, lost focus, cover and decoy mode suppress cues.
- The lock button and menu leave a one-use local volume and time for the arriving lock window, valid for five seconds. Automatic and panic locks are deliberately silent. Unlock plays in the new browser window. No delay or password code change.
- The Linux host blocks the sockets Electron needs on startup. npm start and node test/smoke.js could not start Sultan, including on the original source. Tested the actual renderer in headless Chromium with substitute Electron methods in English, German and Arabic. Verified default silence, switch, volume, tab, hover, blocked popup, error, download, mute and lock cue events. Translation build passed.
- Claude should check the sound balance, window focus on manual lock and Web Audio on unlock on Windows, then run the native tests.

## B · Motion

- Follow-up in renderer.js, styles.css, test/appearance.js. Clear entrance styles after completion or cancellation on tabs, the unlock logo and settings headings. The Chromium test now switches motion off and on and checks both existing and new tabs. No new settings. The native startup block below still applies.
- Updated renderer.js, styles.css, theme.js, start.html, start.js, main.js settings and translations. Added animations = full (default), reduced or off. Reduced keeps short fades. The operating system's reduced-motion preference disables animation even in Full mode.
- Tabs, panels, settings, notifications and buttons use short CSS feedback. The arriving window animates the crest after unlock. Closing destroys the view immediately and animates an inert copy of the tab. New Sultan pages stop living wallpaper motion in Reduced and Off.
- Translation build and three-language Chromium checks passed, including system preference changes and immediate tab removal. Native startup remains blocked. Please check the unlock transition with a real Windows window manager.

## C · Layout and patterns

- Follow-up in renderer.js, start.js, test/appearance.js. Refresh the clock and colours on local start pages without reloading. The Chromium test checks that search text survives, external pages get no preview, and a personal picture waits for a new page. No new settings. The native startup block below still applies.
- Added cornerStyle = sharp (default), soft or round, uiDensity = compact, normal (default) or roomy, and sidebarPosition = left (default) or right. Extended wallpaper with orbit, weave and dunes. Defaults and allowed values are the only main.js edits in A–C.
- Updated theme.js, renderer.js, styles.css, start.html, start.js and translations. Shared the wallpaper picker between Settings and Quick setup. Existing personal pictures still come from the original preload when a new page opens. The new patterns are static CSS with a live local preview.
- English, German and Arabic Chromium checks passed for the controls, all three patterns, right-hand drawer alignment and resizing a pinned panel. Translation build passed. Native startup remains blocked. Check the right sidebar beside Windows title bar buttons and a real pinned site.

## D · Keyboard and readability

- Follow-up in renderer.js, test/appearance.js. Retain buttons during progress updates and label each progress bar with the filename. The Chromium test checks pause, resume, completion and unknown totals. Please check Narrator on Windows and coordinate renderDownloads with G5. No new settings. The native startup block below still applies.
- Updated renderer.js, theme.js, styles.css, index.html, lock.html, error.html, start.html, start.js and start-decoy.html. Added ui-access.js to the UI pages and the packaging list. No settings added. lock.js is unchanged.
- Added translated icon and field names, focus indicators, dialog focus containment and return, keyboard access to the menu, tab strip, tab search, password visibility buttons, resize handles and list reordering. Kept the toast status region mounted. Corrected low-contrast swatches, small text and accent text.
- Added test/appearance.js for headless Chromium with substitute Electron methods. Run with node test/appearance.js followed by the path to Chrome. This supplements the native smoke test.
- Chromium checks passed in English, German and Arabic, including 860 × 520 layout checks. Automated axe checks found no remaining violations in tested views. Some surfaces, including gradients, require visual judgment. No screen-reader certification. Please verify with Narrator, native window controls and a real guest tab on Windows. The native startup limitation still applies.

## E · Translation review

- Follow-up in renderer.js, test/appearance.js. Reuse existing translations for three English-only captions in the menu, Settings and Quick setup. No dictionary changes. The Chromium test checks all three labels and accepts --all-languages for a full run. No new settings. The native startup block below still applies.
- Updated renderer.js and i18n-src, then regenerated i18n with node tools/i18n-build.js. No settings added. All 55 languages include the new settings. Each has the same 19 new entries (786–804). English (US) uses the source directly.
- Corrected old directions that assumed the sidebar was on the left. Removed third-party comparisons from the old introductory copy. The two related external bookmark sources use Browser (O) and Browser (OG) in the interface, with their original importer IDs unchanged. Check that these abbreviations are clear enough.
- Reviewed wording for the appearance controls, translation settings and other messages in selected languages including German, Arabic, French and Spanish. Checked all language files for the exact spelling of Sultan, Google, Widevine and Netflix. This is a targeted review. Native speakers can still improve the translations.
- Translation build and three-language Chromium checks passed. Native startup remains blocked.

## F · Documentation and final checks

- Follow-up in README.md. Added a PowerShell walkthrough for the language build, Chromium tests, native smoke test and manual review in a fresh profile. The colour picker is now described by its rainbow border. The Windows commands still need a Windows run. No new settings. The native startup block below still applies.
- Updated README.md with a guide to Look and feel, instructions for seeing the new backgrounds and keyboard shortcuts. Drafted release-notes/2.5.0.md. No settings added. The version is still 2.4.0. The separate 2.4.1 notes are untouched.
- JavaScript syntax, translation rebuild and the English, German and Arabic Chromium tests passed. All nine requested cues produced audio in an offline rendering check. The new settings accepted valid values and rejected invalid choices. Volume stayed in the 0–100 range. Tests of solid accent colours passed the 4.5:1 contrast threshold.
- Windows review is still needed. Run npm start and node test/smoke.js in a Windows checkout, check manual lock and unlock sound timing by ear, and try the right sidebar, keyboard and Narrator with real pages. The Linux environment blocked Electron startup before a window could open.
- The six commits are included here. Do not reapply the offline patch. If 2.4.1 must ship with the default language change alone, use the pre-UI commit 9562ae7 as the starting point for that work.

## G3 · Bookmarks

- Favorites now doubles as a bookmark manager. The bar is optional under Look and feel. The only new setting, bookmarksBar, is a boolean and defaults to false. The bar follows UI density.
- The same favorites array carries links and folder records in display order. Old links without folderId stay at the root. A folder has type "folder", an id, a title and an optional folderId. The import destination is marked imported. Folder deletion promotes children. The first 12 links remain the speed dials. Adding another page no longer truncates imports at 200 entries.
- bookmarks.js handles edits and interchange. main.js uses the existing saveVault call and the favorites portion of backup merging. Vault loading, encryption and password handling are unchanged. Import uses parse5 only for HTML and accepts HTTP(S) links from files up to 64 MiB. Export requires a Save dialog and creates unencrypted HTML. No separate bookmark database.
- bookmarks-ui.js, preload.js, index.html, styles.css, package files and the favorites, suggestions and settings sections of renderer.js connect the UI. Added seven translated labels in i18n-src and rebuilt i18n. Updated README.md.
- node test/bookmarks.js checks old data, nested imports, duplicate URLs, HTML round trips, ordering, retention past 200 entries and simulated IPC. node test/bookmarks-ui.js with Chrome and --all-languages exercises the manager. Chromium checks passed in 55 languages. Dragging, keyboard changes and automated accessibility scans were checked in English, German and Arabic.
- npm start and node test/smoke.js could not open Electron on this host. Please check native file dialogs, lock and reopen with an old profile, encrypted backup restoration and the packaged HTML parser on Windows.
