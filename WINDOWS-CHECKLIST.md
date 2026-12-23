# Sultan Browser Windows verification

Run against the combined candidate on a Windows PC. Record the revision, Windows and engine versions, display scale, language and tester. Start each row unchecked. Record the observed result and a reproducible example for every failure. An unavailable device or service leaves its check pending.

The task labels follow [the handoff](HANDOFF-LOG.md). Astra 4 coordinates the Windows run and covers the earlier tab, Settings and review entries that have no named author. The feature owners handle failures in their own areas.

## Setup and automated checks

Use a clean checkout or the unpacked source folder, Windows PowerShell, Node.js 22 and Chrome or Chromium. Close installed copies before testing. Run from the repository root. Set the executable path for this PC. Use the same terminal for the commands below. Each command must exit with zero. Record failures individually.

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
if (!(Test-Path $chrome)) { throw "Set the installed Chromium path" }
npm ci
node node_modules/electron/install.js
Get-ChildItem *.js,tools/*.js,test/*.js,build/*.js -File | ForEach-Object {
  node --check $_.FullName
  if ($LASTEXITCODE) { throw $_.Name }
}
node tools/i18n-build.js
node test/i18n-completeness.js
node test/sounds.js
node test/settings-validation.js
node test/bookmarks.js
node test/downloads.js
node test/toolbar.js "$chrome"
```

| Done | Task and reviewer | Pass condition for the commands above |
| --- | --- | --- |
| [ ] | Astra 4 · E, F | The engine installs, syntax passes and the build reports no missing lines. Each of the 55 languages covers the 19 appearance entries. |
| [ ] | Astra 4 · A, settings validation | Both sound and settings tests agree on retaining the previous level for invalid input. Only the video limit clamps out-of-range numbers. |
| [ ] | Astra 1 · G3, G5 and Astra 2 · Toolbar | Bookmarks, download actions and all four toolbar tests finish without failures or skips. |

Run these browser checks with the installed engine still closed. Each name below maps to a row in the [test report](HANDOFF-LOG.md#ui-polish--docs--release-readiness--astra-4). The shared feature views run through the last three UI checks.

```powershell
$checks = @(
  'appearance','bookmarks-ui','compact-tabs','download-states','find','history',
  'lazy-panels','media-sources','palette','panel-lifetime','reader','reopen-group',
  'restore','settings-layout','shortcuts','site-info','site-zoom','snapshot',
  'speed-dial','speed-feedback','tab-audio','tab-cards','tab-cleanup','tab-duplicate',
  'tab-groups','tab-overflow','tab-search-selection','translation-picker','rtl-layout'
)
$failed = @()
foreach ($suite in $checks) {
  node "test/$suite.js" "$chrome"
  if ($LASTEXITCODE) { $failed += $suite }
}
if ($failed.Count) { Write-Warning ($failed -join ', ') }
$tools = Join-Path $env:TEMP "sultan-qa-$(New-Guid)"
npm install --prefix "$tools" --no-save --ignore-scripts axe-core@4.14.1
node test/accessibility.js "$chrome" "$tools\node_modules\axe-core\axe.min.js"
node test/visual-regression.js "$chrome" "$tools\screens"
node test/appearance.js "$chrome" --all-languages
node test/smoke.js
```

| Done | Task and reviewer | Pass condition |
| --- | --- | --- |
| [ ] | Astra 4 · B5–B7 and F, all feature owners | No failed suites, no reported axe violations or RTL layout errors. Review the 30 screenshots at actual size for clipping, readable gradients and visible focus. All 55 appearance runs pass. |
| [ ] | Astra 4 · F, native smoke | The actual castLabs window completes first start, local browsing and blocking, tab creation, lock and second unlock with the saved favorite intact. The test prints **All checks passed**. |
| [ ] | Astra 4 · G6 | Run the [renderer comparison](test/PERFORMANCE.md#50-tab-stress-test) on the same PC. Record both medians, investigate any 50 versus 30 ratio above 2 and attach the separate native timings described below. |

## Manual checks

Use a disposable local profile and harmless sample pages, files and accounts. Keep the path and reuse it for restart checks. For an older profile, use a separate disposable copy of a known test profile. Keep real browsing data out of screenshots and logs.

```powershell
$profileDir = Join-Path $env:TEMP "sultan-ui-$(New-Guid)"
Write-Output $profileDir
npm start -- "--user-data-dir=$profileDir"
```

### Astra 4 · Interface and native integration

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | A · Manual lock | Settings > Look and feel > Interface sounds. Check the initial level, enable audio and open and close tabs. Lock from the button, then repeat from the menu. Switch away and back. | Off and 35% initially. Cues are balanced against media and use their own level. A promptly focused lock plays once. Delayed focus or returning to the lock window never replays it. Fresh unlock stays silent. |
| [ ] | A · Privacy | With sounds enabled, try Alt+M, switching apps with the cover enabled, Ctrl+Shift+B and a test decoy session. Return to normal between checks. Trigger idle lock, then Ctrl+Shift+X from another app. | No suppressed cue leaks. The previous mute choice and level survive. Automatic and panic locks are silent. Panic leaves no restored regular tabs. |
| [ ] | B, C · Motion | Quick setup > New tabs open > Sultan page. Try each wallpaper and change the clock and accent while typing. Settings > Look and feel > Animations. Try all three modes. In Windows Settings > Accessibility > Visual effects, switch Animation effects off while Sultan is open. Lock and unlock. | Search text stays, personal pictures wait for a new page and Orbit, Weave and Dunes stay still. Reduced leaves brief fades, Off and system reduction stop motion. No stuck tab or heading, stale guest input, flash or lingering unlock logo. |
| [ ] | C, B6 · Layout | Windows Settings > System > Display > Scale > 150%. Try Arabic and Hebrew at 860 × 520 and maximized. Switch sidebar sides and all three densities. Sidebar … > Add this page, open the site and pin the panel. Drag or use Left/Right on the edge nearest the page. | Drawer, panel and handle stay together and avoid the window controls. Right-side Left widens by 20 px, Right narrows. Text, menus, bookmark bar and focus fit. Minimize, restore and maximize remain usable. |
| [ ] | D, B5 · Narrator | Press Ctrl+Windows+Enter. In English, German and Arabic, Tab through all eleven Settings categories, password visibility, menus, toolbar, tabs, search and confirmations. Try Shift+Tab, arrows, Enter, Space and Esc. Reorder unfiltered Favorites and Watch later with Ctrl+Shift+Up/Down. | Controls have useful names and visible focus. Dialogs contain focus and restore it on dismissal. Search selection, progress, errors and completion are announced. Inspect gradient contrast and new screens by eye too. |
| [ ] | E, B7 · Language review | Settings > Language and writing > Language. Ask native speakers to review menus, Quick setup, Settings, Find and download labels in their languages. | Labels fit and make sense, with no unintended English captions or changed product names. Check whether Browser (O) and Browser (OG) in the bookmarks importer are understandable. Record language and corrections separately. |
| [ ] | B3, B10 · Keys | Settings > Shortcuts. Filter for Ctrl+PageUp, press Enter, remap boss and panic on the test profile and restore Default. With a guest focused try Ctrl+Tab, Ctrl+9, Ctrl+L, Alt+Left/Right and F11 twice. | Search reaches the correct row. Global keys register outside Sultan, guest shortcuts run once and fullscreen exits cleanly. |
| [ ] | G6 · Restore | Settings > Tabs and interface > Reopen my tabs after unlocking. Follow [Windows measurements](test/PERFORMANCE.md#windows-measurements-still-needed) with 1, 10, 30 and 40 local web tabs. Compare with the original checkout. Try muted media, sleeping tabs, pins, workspaces and split view. | Record sample counts, median launch, unlock and memory before and after visiting all tabs. Only the selected regular page loads initially. Background pages wake on demand, mute choices work and the expected tabs return within the save limit. |
| [ ] | B1 · Start page | Right-click a speed dial, drag another, then use Ctrl+Shift+Left/Right. Lock and unlock. Close a tab, then clear the recent list in Sultan Control > Cleaner. | The menu acts on the correct favorite. The first 12 links retain order and folder membership across unlock. Recent items clear on open local pages. |
| [ ] | B2 · Preview cards | Hover an active page, a media tab and a sleeping tab. Move into the card and use Sleep. Compare with Sultan Control. | The card tracks the correct site and media state, reports plausible live memory or Asleep and stays open while its controls are used. |
| [ ] | C1–C4 · Crowded tabs | Settings > Tabs and interface > Compact tabs. Open 30 tabs, use the chevron and drag tabs and groups several times at high DPI. Right-click a sleeping web tab > Duplicate tab. Try Close duplicate tabs and Close tabs to the left/right with pins and another workspace. Restart. | Drop position stays stable on release. The chevron and close buttons remain accessible. The source stays asleep. Cleanup spares pins and other workspaces. Compact mode persists and disabling restores normal width. |
| [ ] | Groups, C5 | Right-click an unpinned tab > Add to new group. Add members, name, colour and fold it. Try split view and lock/restore. Choose Close group and reopen via Ctrl+Shift+T, Ctrl+Space or the start page in separate trials. | Native menu labels are correct. A reopened group keeps its order, colour, selected page and mute state. A recent entry cannot survive Cleaner, Fresh start, lock or restart. |
| [ ] | Site information and zoom | On two test domains, use the sliders left of the address. Review connection and blocked items. Block a permission, restore Default and reload. Toggle Pause blocking on this site. Use +, −, Ctrl+0 and Reset. Repeat after changing pages, unlocking and restarting. | Real prompts, focus, counts and reload follow the loaded site. Zoom agrees with keyboard controls. With remembering on, the correct domain keeps its value. Late responses never overwrite a new page. |
| [ ] | B4 · Reader | On an article choose Sultan menu > Reader mode. Try Georgia, Arial and Consolas, change spacing, width, size and theme. Open another article on the site after unlocking. Under Settings > Video and sound, disable remembering and then use Forget on sample data. | Fonts or readable fallbacks render. Reader controls do not interfere with page controls. Only saved site choices return. Disabled, forgotten and decoy cases use defaults. |
| [ ] | C33 · Translate | On a public test page open Sultan menu > Translate page. Cancel once, then choose a language and confirm. Restore the original, change source language and try the address-bar button. | Opening or cancelling the picker leaves the page unchanged. A confirmed target is remembered for its source language in that window. The address-bar action keeps the default. |
| [ ] | C34 · Panels | On fresh launches, time first and second opens of History, Downloads, Find, the palette and Snapshot. Switch drawers quickly during loading and close one before it finishes. | Record timings and any stalls. The last requested panel wins, late responses stay closed and no controls or listeners appear twice. |

### Astra 1 · Saved data and file actions

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | G3 · Favorites | Ctrl+D > Favorites > New folder. Edit, nest, drag and reorder with Ctrl+Shift+Up/Down. Turn on Settings > Bookmarks > Bookmarks bar. Use Import bookmarks for a test browser file and an HTML export. Export bookmarks, cancel once and then save to a test folder. Repeat HTML import in the packaged app. | Old links stay at the root. Folders and order survive. Duplicate addresses are skipped. The bar follows density. File dialogs can cancel safely and the packaged HTML parser works. Export is readable unencrypted HTML. |
| [ ] | G3 · Compatibility | Open an older disposable test profile. Check favorites, lock, reopen and restart. In Settings > Lock and wipe > Backup, save a test backup and restore it to a separate test profile. | The original links, folders, nested links and speed dials survive. The encrypted backup restores the intended entries. |
| [ ] | G4, B8 · History | Press Ctrl+H from a guest. With Narrator, filter visits by date and title, cancel a single deletion with Esc and confirm a filtered deletion while another visit arrives. Restart with Keep history on, then turn it off and lock. | Date ranges use local midnight. Confirmation has keyboard focus. Only selected visits disappear. New visits remain. Retained deletions survive restart and memory-only history clears on lock. |
| [ ] | G5, B9 · Transfers | With Narrator, start two named test downloads. Open Ctrl+J. Pause and resume each, cancel one and select Try again. Include a transfer without a known size. Try Save and cancel. | Filename labels stay with the right transfer, progress never drops focus, unknown totals avoid a false percentage, rates update and a successful retry produces the correct file. |
| [ ] | G5, B9 · Explorer and guard | Use Open and Show in folder for a harmless completed text file and drag it to the desktop. Remove one list item, then Clear finished and Sultan Control > Cleaner with a transfer active. Check Settings > Downloads > Block risky downloads using an inert test file with a blocked suffix. | Explorer points to the right file. Cleanup preserves files and active transfers. Failure and empty states are clear. The risky file remains blocked, including on retry where available. Never run a test executable. |

### Astra 2 · Toolbar, page tools and media

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | Toolbar | Right-click the toolbar outside the address field. Toggle buttons, reorder by drag and arrow controls, cancel a drag, then Cancel, Save and restart. Try a long media title and change it during playback. Try Reset > Save. | Cancel discards changes. Saved order persists, mandatory site controls remain usable and reset restores defaults. The mute notice and mini-player title update without crowding the address field. |
| [ ] | Palette | Press Ctrl+K inside a real web page, repeat while loading and try a command, switch, favorite and tab with Narrator. Press Esc. Repeat in decoy and boss modes. | One palette opens or closes per request. Narrator announces selection and switch state. Choosing a tab focuses its button. Switches keep it open, Esc returns focus and private data stays out of decoy mode. Boss mode closes it. |
| [ ] | Find | Ctrl+F on a page with several matching words. Toggle Match case, Whole words and Highlight all. Navigate between matches, switch tabs and press Esc. Repeat with focus in an input and on a protected page. Check a delayed result with Narrator. | Native counts and selected matches update, old results do not leak across pages and focus returns to the guest. With no result after two seconds, Find reports unavailability. A matching late reply can replace the notice. Narrator reads counts and status. |
| [ ] | Snapshot | Press Ctrl+Shift+S. Try Visible area, Select region and Full page on a long page. Mark with Pen and Arrow, Undo, copy to Paint and Save to PNG. Try Cancel and change tabs mid-capture. Repeat with a sticky header, different zoom and DPI, Narrator and Block screenshots and screen sharing enabled. | The preview contains only the intended guest. Scroll position returns and long captures indicate truncation. Narrator announces capture notices. Undo clears the last mark. Cancel Save and reopen a saved PNG. Paste and saved PNG match the preview. No implicit save occurs. Verify Windows capture protection separately with Snipping Tool. |
| [ ] | Tab audio, C22–C24 | Play test media on two tabs at the same host and a sidebar site. Toggle a speaker, right-click > Mute site, use Alt+M and try split view, focus loss and boss mode. Cycle mini-player sources, pause and resume. Try Alt+[ and Alt+], unplug a separate USB headset, then try Fresh start, manual and automatic lock and unlock in separate trials. | Playback and mute remain independent. Other suppression reasons still apply. Session host mutes clear on Fresh start and both locks. The selected source, localized speed hints and actual audio agree. Audible media stays awake under limiters. With pause on unplug enabled there is no speaker spill. |

### Owner · Packaging and signing, coordinated by Astra 4

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | F · Candidate package | In the owner’s configured Windows build environment run `npm run dist`. Use the resulting installer on a test PC and repeat the packaged G3 import and startup checks. | The installer starts, the engine and interface load and the packaged parser works. Keep local packaging separate from publishing. |
| [ ] | F · Widevine | For a production-signed candidate inspect the build’s **Widevine VMP signing with castLabs EVS** step and run `python -m castlabs_evs.vmp verify-pkg dist/win-unpacked` with the owner’s configured tooling. In the installed app open Settings > About, then play authorized protected test media. | Production signing and verification succeed, Widevine becomes ready and playback works. A skipped signing step or development signature leaves production playback unverified. Keep credentials out of the report. |

Attach observations to the handoff. Reconcile any subsequent feature handoffs and rerun affected checks. The repository owner decides when to change the version and authorize publication.

### Astra 4 · P5 Settings and Reader

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | 35–40 | Run `node test/settings-recovery.js "$chrome"`. In Settings, scroll down, use a Japanese IME in both search fields, clear a query with no results and switch categories. Try a duplicate boss or panic shortcut on the test profile. | Partial composition preserves the previous list. Counts follow confirmed text. Clearing search and returning to a category restores position. A rejected shortcut leaves the previous binding active. Check Narrator focus and feedback. |
| [ ] | 41–44 | Run `node test/large-type.js "$chrome"`. In Reader use Arabic and Japanese articles in a narrow split. Try all fonts at 34 px and double spacing. Change themes while halfway down. | No missing glyphs, horizontal clipping, lost focus or jump to the beginning. |

### Astra 4 · P10 Print and export accessibility (pending)

| Done | Task | Command or click path | Pass condition |
| --- | --- | --- | --- |
| [ ] | 85–88 | In an unlocked synthetic web page, focus the address bar and use Ctrl+P. Repeat through the keyboard-operated browser menu. Tab and Shift+Tab around the dialog. With Narrator, enter 2-1, then 1,3-5; Escape and reopen. | Initial Pages focus, logical tab loop, return to the opener, one meaningful invalid-range announcement, clear invalid state and re-enabled Print/PDF after correction; HTML remains available for the web page. No jobs when cancelled. |
| [ ] | 89–94 | Run `node test/print-accessibility.js "$chrome"` and `node test/visual-matrix.js "$chrome" "$work\p10"`. Review new print views. On Windows check 200% display scaling and the narrowest supported shell, German and Arabic, both themes, and high contrast/forced colours. Repeat on the local start page. | No horizontal clipping, controls can be reached by scrolling, numerals remain readable, keyboard focus is visible, invalid/disabled cues remain distinguishable without colour, and export actions appear only on eligible web pages. Compare screenshots and record browser, display scale and Narrator result. |

## #91 confirmed PiP check (pre-#112 behavior)

## Native video picture-in-picture (Astra 2, C21)

- [ ] With local sample videos in a top-level page and an embedded player, use Alt+P and the toolbar. Check that the floating window opens and closes once per action. Repeat with PiP disabled and confirm no false success message.
- [ ] Pause the floating video, start a second video in another frame and toggle PiP again. Check that the original floating window closes.
- [ ] Activate the boss key during opening and again after opening. Check for any visible video above the hidden browser. Repeat with lock and unlock.
- [ ] Resize the floating window, move it near each work-area edge and reopen it. Repeat after disconnecting a second monitor and switching display scale. Record the observed size and position. Chromium controls native video PiP bounds. Sultan does not currently enforce size restoration or snapping.
