# Sultan Browser architecture

Start with the process that owns the change. A drawer filter belongs in the shell. Opening a downloaded file needs the main process. Editing a web page selection involves a guest page, which has a different lifetime from the shell.

## From launch to a visible tab

1. Electron starts [main.js](../main.js). It owns windows, sessions, settings, storage, downloads, native dialogs and IPC handlers.
2. [preload.js](../preload.js) exposes named methods and event subscriptions on `window.sultan`. Follow each channel string to the corresponding handler in main.
3. [index.html](../index.html) defines the shell and loads classic scripts. They share a global scope. Check script order before adding top-level initializers. The renderer loads History, Downloads, Find, Palette and Snapshot scripts on first use. Download tracking and the badge start immediately. Toolbar and bookmark modules still initialize with the window to render the configured bars.
4. The boot function in [renderer.js](../renderer.js) requests initial state through `init`. [tab-restore.js](../tab-restore.js) helps restore the strip. Follow `newTab`, `activate`, `sleepTab`, `wakeTab` and `closeTab` for the lifetime of a tab and its webview. A sleeping tab can still have a strip entry.
5. [start.html](../start.html) and [start.js](../start.js) implement the start page. The shell's own controls live outside guest content.

## Where to make changes

| Feature | Entry points | What to preserve |
| --- | --- | --- |
| Drawers | `togglePanel`, `openPanel`, `closePanel` in renderer | Register cleanup in `panelCleanup`. Guard late results when a user changes panels. Restore keyboard focus. |
| Bookmarks | [bookmarks-ui.js](../bookmarks-ui.js), [bookmarks.js](../bookmarks.js) | Route changes through `changeBookmark`. Handle cancellation in import and export. |
| History | [history-ui.js](../history-ui.js) | Use local calendar boundaries. Confirm the selected visits and preserve visits arriving later. |
| Downloads | [downloads-ui.js](../downloads-ui.js), [download-actions.js](../download-actions.js) | Use a tracked ID for `download:action`. Removing a row leaves the saved file intact. Preserve focus during progress updates. |
| Toolbar and commands | [toolbar-ui.js](../toolbar-ui.js), [toolbar.js](../toolbar.js), [palette.js](../palette.js) | Keep IDs stable. Check reset defaults, hidden buttons and keyboard access. |
| Find and capture | [find-ui.js](../find-ui.js), [find-page.js](../find-page.js), [snapshot-ui.js](../snapshot-ui.js), [snapshot.js](../snapshot.js) | Follow `page:find-ranges` and `page:snapshot` through preload. Recheck the target after asynchronous work. |
| Appearance | [theme.js](../theme.js), [styles.css](../styles.css), [sounds.js](../sounds.js), [ui-access.js](../ui-access.js) | Exercise both sidebar positions, all densities, reduced motion, keyboard navigation and RTL. |

## Trace a setting

For toolbar customization, follow the save handler in toolbar-ui.js into `saveSetting` in renderer.js. It awaits `window.sultan.setSettings(patch)`. The `settings:set` handler checks the caller and mode, applies `sanitizeSettings`, saves and applies the accepted values. The renderer uses the returned state in `onSettings`. When adding a preference, check defaults, validation, restoration and reset behavior together.

Keep native operations behind narrow preload methods. Validate the sender, input and current target in main. Treat guest text as data. Use textContent for titles and names. Keep credentials, private URLs and history out of test fixtures and logs.

## Translation and packaging

Use `T()` with the exact English key. Append new keys in [i18n-src/en.txt](../i18n-src/en.txt). Add the matching line number and translation as `number|text` in each other source file. Run `node tools/i18n-build.js` and inspect the generated dictionaries. [i18n-core.js](../i18n-core.js) defines the language list and [i18n-dom.js](../i18n-dom.js) handles DOM translation.

Check the build file list in [package.json](../package.json) when adding runtime modules. Include renderer scripts in index.html and check that a packaged build can resolve the same files.

## Verification

Run from the repository root with dependencies installed.

```sh
node --test test/downloads.js test/toolbar.js
node test/history.js "$CHROMIUM"
node test/rtl-layout.js "$CHROMIUM"
node test/accessibility.js "$CHROMIUM" "$AXE_MIN_JS"
```

Set CHROMIUM to a Chromium executable and AXE_MIN_JS to a local axe-core script. [test/feature-views.js](../test/feature-views.js) shares shell fixtures with simulated Electron APIs. These checks cover DOM behavior. Use real Electron for webview lifecycle, IPC, OS dialogs and native fullscreen. See [the handoff log](../HANDOFF-LOG.md) for feature-specific checks and limitations.
