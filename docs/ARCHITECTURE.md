# Sultan Browser architecture

Start with the process that owns the change. A drawer filter belongs in the shell. Opening a downloaded file needs the main process. Editing a web page selection involves a guest page, which has a different lifetime from the shell.

## From launch to a visible tab

1. Electron starts [main.js](../main.js). It owns the lock, the vault, settings and windows, and loads the other parts of the main process (table below). They share its state through `ctx`: read `ctx.name` each time you need it, never a copy, because the value changes.
2. [preload.js](../preload.js) exposes named methods and event subscriptions on `window.sultan`. Follow each channel string to the corresponding handler in main.
3. [index.html](../index.html) defines the shell and loads classic scripts. They share a global scope, and `defer` runs them in the order listed. A function may call into any file, but code that runs while a file loads may only use files above it. `ui-start.js` stays last because it starts the window. The renderer loads History, Downloads, Find, Palette and Snapshot scripts on first use. Download tracking and the badge start immediately. Toolbar and bookmark modules still initialize with the window to render the configured bars.
4. The boot function in [ui-start.js](../ui-start.js) requests initial state through `init`. [tab-restore.js](../tab-restore.js) helps restore the strip. Follow `newTab`, `activate`, `sleepTab`, `wakeTab` and `closeTab` for the lifetime of a tab and its webview. A sleeping tab can still have a strip entry.
5. [start.html](../start.html) and [start.js](../start.js) implement the start page. The shell's own controls live outside guest content.

## Which file

| Window | What it holds |
| --- | --- |
| [renderer.js](../renderer.js) | Shared state, toasts, sound and mute |
| [ui-tabs.js](../ui-tabs.js), [ui-tab-tools.js](../ui-tab-tools.js), [ui-tab-select.js](../ui-tab-select.js) | Tabs, previews, search in tabs; several tabs at once, memory of tabs you left; extension buttons, islands, workspaces, split screen |
| [ui-address-bar.js](../ui-address-bar.js), [ui-video-tools.js](../ui-video-tools.js), [ui-logins.js](../ui-logins.js) | Address bar and suggestions; video tools; saved logins |
| [ui-panels.js](../ui-panels.js), [ui-control.js](../ui-control.js), [ui-sidebar.js](../ui-sidebar.js) | Dialogs and drawers; Sultan Control; sidebar and its sites |
| [ui-settings.js](../ui-settings.js), [ui-look.js](../ui-look.js), [ui-menu.js](../ui-menu.js) | Settings and welcome guide; theme, cover, shortcuts; Sultan menu and media |
| [ui-page-tools.js](../ui-page-tools.js), [ui-start.js](../ui-start.js) | Printing, reader, translation, permissions and page questions; starting the window |

| Main process | What it holds |
| --- | --- |
| [ad-blocking.js](../ad-blocking.js), [ad-hiding.js](../ad-hiding.js), [hiding-preload.js](../hiding-preload.js) | Lists, fingerprint protection, pop-up rules, scam sites; hiding leftover ad boxes |
| [web-session.js](../web-session.js), [page-guard.js](../page-guard.js) | What each request may do, downloads; redirects, pop-ups and sign-in windows |
| [page-menu.js](../page-menu.js), [page-services.js](../page-services.js) | Right-click menu; spell check, printing, translation, reader, autofill |
| [saved-tabs.js](../saved-tabs.js) | Tabs saved under a name (window side: [saved-tabs-ui.js](../saved-tabs-ui.js)) |
| [spaces.js](../spaces.js) | Staying signed in, and workspaces with sign-ins of their own. Every engine session is made here and goes through the same set-up |
| [saved-logins.js](../saved-logins.js), [login-import.js](../login-import.js) | Logins, reading password files, bookmark import |
| [backup-sync.js](../backup-sync.js), [folder-sync.js](../folder-sync.js) | Encrypted backup (and how saved things are read and stored); sync through a folder |
| [private-videos.js](../private-videos.js), [private-video-files.js](../private-video-files.js), [unfinished.js](../unfinished.js) | Encrypted videos: the player and the list; writing the files; cleaning up half-written ones |
| [extension-host.js](../extension-host.js), [extensions.js](../extensions.js), [extension-calls.js](../extension-calls.js), [extension-files.js](../extension-files.js), [extension-rules.js](../extension-rules.js) | Chrome extensions: switching them on; running them; what they can call; their packages; their blocking rules |
| [site-permissions.js](../site-permissions.js), [languages.js](../languages.js), [updates.js](../updates.js) | Camera, location and other permissions; Sultan's language; updates and engine age |
| [replace-file.js](../replace-file.js), [key-file.js](../key-file.js), [stop-notes.js](../stop-notes.js) | Safe saving: replaces a file even when an antivirus holds it for a moment (used by five files, not a leftover); the key file and its copy; why Sultan stopped or locked by itself |

`node test/ipc-senders.js` fails if a channel into the main process never looks at who is asking. [notices.html](../notices.html) is big on purpose: the licenses of every part have to ship with Sultan (`node tools/notices.js` writes it).

The styles load in order from [styles.css](../styles.css) to [styles-pages.css](../styles-pages.css), then trace.css and glow.css. A new file goes into index.html (or a `require`) and into `build.files` in package.json. `node test/file-layout.js` fails if one is missing or a file grows too big. Tests that read source use `require('./source')('main.js')`, which joins the parts.

## Where to make changes

| Feature | Entry points | What to preserve |
| --- | --- | --- |
| Drawers | `togglePanel`, `openPanel`, `closePanel` in ui-panels.js | Register cleanup in `panelCleanup`. Guard late results when a user changes panels. Restore keyboard focus. |
| Bookmarks | [bookmarks-ui.js](../bookmarks-ui.js), [bookmarks.js](../bookmarks.js) | Route changes through `changeBookmark`. Handle cancellation in import and export. |
| History | [history-ui.js](../history-ui.js) | Use local calendar boundaries. Confirm the selected visits and preserve visits arriving later. |
| Downloads | [downloads-ui.js](../downloads-ui.js), [download-actions.js](../download-actions.js) | Use a tracked ID for `download:action`. Removing a row leaves the saved file intact. Preserve focus during progress updates. |
| Toolbar and commands | [toolbar-ui.js](../toolbar-ui.js), [toolbar.js](../toolbar.js), [palette.js](../palette.js) | Keep IDs stable. Check reset defaults, hidden buttons and keyboard access. |
| Find and capture | [find-ui.js](../find-ui.js), [find-page.js](../find-page.js), [snapshot-ui.js](../snapshot-ui.js), [snapshot.js](../snapshot.js) | Follow `page:find-ranges` and `page:snapshot` through preload. Recheck the target after asynchronous work. |
| Download destination and checks | [download-folder-ui.js](../download-folder-ui.js), [download-actions.js](../download-actions.js), [web-session.js](../web-session.js), [virus-check.js](../virus-check.js) | Follow the folder choice into `will-download`. A completed transfer can still be waiting for Defender. Check current item identity before applying a late result. |
| Appearance | [theme.js](../theme.js), [styles.css](../styles.css), [sounds.js](../sounds.js), [ui-access.js](../ui-access.js) | Exercise both sidebar positions, all densities, reduced motion, keyboard navigation and RTL. |

## Trace a setting

For toolbar customization, follow the save handler in toolbar-ui.js into `saveSetting` in ui-settings.js. It awaits `window.sultan.setSettings(patch)`. The `settings:set` handler checks the caller and mode, applies `sanitizeSettings`, saves and applies the accepted values. The renderer uses the returned state in `onSettings`. When adding a preference, check defaults, validation, restoration and reset behavior together.

Keep native operations behind narrow preload methods. Validate the sender, input and current target in main. Treat guest text as data. Use textContent for titles and names. Keep credentials, private URLs and history out of test fixtures and logs.

## Translation and packaging

Use `T()` with the exact English key. Append new keys in [i18n-src/en.txt](../i18n-src/en.txt). Add the matching line number and translation as `number|text` in each other source file. Run `node tools/i18n-build.js` and inspect the generated dictionaries. [i18n-core.js](../i18n-core.js) defines the language list and [i18n-dom.js](../i18n-dom.js) handles DOM translation.

Check the build file list in [package.json](../package.json) when adding runtime modules. Include renderer scripts in index.html and check that a packaged build can resolve the same files.

## Verification

Run from the repository root with dependencies installed. Set CHROMIUM to a Chromium executable and AXE_MIN_JS to a local axe-core script.

```sh
node --test test/downloads.js test/toolbar.js
node test/history.js "$CHROMIUM"
node test/rtl-layout.js "$CHROMIUM"
node test/accessibility.js "$CHROMIUM" "$AXE_MIN_JS"
```

[test/feature-views.js](../test/feature-views.js) shares shell fixtures with simulated Electron APIs. These checks cover DOM behavior. Use real Electron for webview lifecycle, IPC, OS dialogs and native fullscreen. See [the handoff log](../HANDOFF-LOG.md) for feature-specific checks and limitations.
