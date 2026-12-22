# Astra 3 review for Thursday, 24 December 2026

Start with the two dependencies below. The checks cover local combinations of the revisions listed here. They do not certify the full team build.

- Review #85 with #145. The latter is a test-only child of #85. On #96 the original disk test failed while looking for loadSettings in main.js. The follow-up exercises the preferences factory with fresh state for each launch and retains the original path on main.
- Review #122 on top of #114 (`b403c5a`). The main-to-#122 diff already includes #114. Preserve both the Find rules from #92 and the warning rules from #114 in styles.css.
- Hold core changes for the #96 integration review. At `b68d057`, port only the renderer.js hunks of #88, #118 and #119 into renderer-tabs.js. The #117 key handler remains in renderer.js and the #85 session report remains in main.js. Review the shared handoff log separately to retain each entry.
- For #144, use the Chromium audit from #140. The isolated renderer model omits ui-access.js, where focus recovery runs. The browser audit went from 8/20 to 20/20 on both bases. Check that a late playback response leaves deliberately moved focus alone.

## Revisions in application order

| PR | Head | Review scope |
| --- | --- | --- |
| [#85](https://github.com/OnTheOppBlockz/sultan-browser/pull/85) | `6586f5e` | Keep the active tab when restoring large sessions and count pins separately |
| [#88](https://github.com/OnTheOppBlockz/sultan-browser/pull/88) | `2632566` | P3 22 · Reopen closed tabs in the correct workspace |
| [#89](https://github.com/OnTheOppBlockz/sultan-browser/pull/89) | `08d2807` | P3 21 · Stress-test nested bookmark imports and HTML export |
| [#90](https://github.com/OnTheOppBlockz/sultan-browser/pull/90) | `6787e19` | P1 · Verify all six tab management features at 1, 10 and 30 tabs |
| [#92](https://github.com/OnTheOppBlockz/sultan-browser/pull/92) | `8905890` | P1 · Improve light Find contrast and exercise all clock and tile pairs |
| [#117](https://github.com/OnTheOppBlockz/sultan-browser/pull/117) | `3640a6a` | Navigate crowded tab lists with Page Up and Page Down |
| [#118](https://github.com/OnTheOppBlockz/sultan-browser/pull/118) | `bff38db` | Find recently closed tabs by Unicode title and readable path |
| [#119](https://github.com/OnTheOppBlockz/sultan-browser/pull/119) | `0ad40ce` | Cancel stale bulk close commands after a tab switch |
| [#120](https://github.com/OnTheOppBlockz/sultan-browser/pull/120) | `5bd09b1` | Use active translation rules for appearance checks in all 55 languages |
| [#121](https://github.com/OnTheOppBlockz/sultan-browser/pull/121) | `aaa2d54` | Exercise long mixed-direction URLs in light and dark shell layouts |
| [#122](https://github.com/OnTheOppBlockz/sultan-browser/pull/122) | `7a86b45` | Run warning contrast tests in the same standards mode as Sultan |
| [#123](https://github.com/OnTheOppBlockz/sultan-browser/pull/123) | `250cd4d` | Record ranked P3 visual findings and Windows verification gaps |
| [#124](https://github.com/OnTheOppBlockz/sultan-browser/pull/124) | `d9b69cf` | Document keyboard access to site zoom and test focus return |
| [#144](https://github.com/OnTheOppBlockz/sultan-browser/pull/144) | `10d139f` | Recover mini-player keyboard focus during playback changes |
| [#145](https://github.com/OnTheOppBlockz/sultan-browser/pull/145) | `1197a3d` | Run the restore disk test with the extracted preferences factory |

## Local reproduction

Use separate disposable trees for main `3d84eea` and #96 `b68d057`. Apply each listed diff against `3d84eea` once, omitting HANDOFF-LOG.md. Use one line of context for #122 because #92 changes nearby CSS. Apply #145 against #85 instead. For #96 use the file mapping above. Add test/media-sources.js from #100 (`763ae8d`) and test/mini-player-keyboard-focus-audit.js from #140 (`d47ef8e`) for verification.

With the project test dependencies, set CHROMIUM to the browser executable and AXE to axe.min.js. Run from the repository root.

```sh
set -e
node tools/i18n-build.js
node test/i18n-completeness.js
node --test test/session-report.js test/settings-validation.js test/bookmark-stress.js
if test -f test/core-modules.js; then
  node --test test/core-modules.js
fi
for suite in restore workspace-40 tab-management start-layout rtl-layout alert-contrast \
  site-zoom mini-player-keyboard-focus-audit media-layout media-sources tab-search-selection \
  appearance-locales reopen-group tab-cleanup tab-overflow
do
  node "test/$suite.js" "$CHROMIUM"
done
node test/accessibility.js "$CHROMIUM" "$AXE"
```

Node passed 66/66 on the main combination and 68/68 including core modules on #96. Both passed all 16 browser scripts with Linux Chromium 138 and simulated Electron APIs, including 240 RTL checks and 80 accessibility checks per tree. Translation completeness covered 55 locales. The #145 change affects only the Node test.

## Remaining native checks

On the reviewed Windows candidate, use a temporary profile with restore enabled, one pin and 50 regular tabs. Select tab 48 in a second workspace, allow the session report to run, quit and reopen. Check the pin, tabs 1–39 and 48, selected workspace and appearance. Repeat with restore off. With Narrator, activate Play/Pause by keyboard, move away during a pending response and remove the last source. Confirm focus stays visible and announcements match the focused control. Record the candidate SHA, Windows version, scaling and outcome alongside the visual checks in #123.
