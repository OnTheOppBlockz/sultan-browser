# Astra 4 regression evidence and remaining work — 22 December 2026

Scope: Crosswalk P2–P10 (13–94) and accessibility/visual polish. Main verified at `3d84eea7148c0494f55b08f701900c363b3e81f4`. This is a coverage and handoff ledger, **not a new full test run or release sign-off**. Prior Chromium runs used synthetic pages and simulated Electron APIs; passing those does not prove native Windows behavior.

## Integrated evidence (P2–P9)

PRs #66, #72, #74, #76, #79 and #81 are merged; #68 and #83 are integration PRs. Their recorded test results, `HANDOFF-LOG.md`, `docs/astra4-visual-review.md` and the test source support the entries below. Use the same host/browser/fonts for image comparisons. The currently available runner lacks a usable local Chromium executable, Electron and puppeteer-core; do not describe the historical results as fresh tests of 3d84eea.

| Crosswalk IDs | Fixture(s) to rerun (see script headers for required arguments) | Historical coverage and remaining limits |
| --- | --- | --- |
| 13, 15, 17–18 | `forced-colors`, `panel-keys`, `large-type`, `rtl-layout`, `accessibility` (also pass local axe path) | Forced colors, keyboard focus, reader/site reflow, bidi layouts and axe checks reported previously. #99 adds sidebar selection and light contrast; exact revised browser fixture pending. Actual Narrator and high contrast remain open. |
| 14, 16 | `shell-scale`, `panel-keys`, `tab-overflow`, `accessibility` | Shell scaling, tab announcements and UI layout have synthetic coverage. Native guest zoom isolation and one spoken announcement per tab action remain separate checks. |
| 19–24 | `visual-regression`, `appearance-locales`, `i18n-completeness`, `appearance`, `forced-colors`, `accessibility` | Existing visual review records ranked defects/steps, languages and viewports. Repeat on current merged tree; native scaling/Narrator and reduced-motion transitions require targeted recheck. Current language build/completeness passed, not visual clipping. |
| 25–28 | `strip-integration`, `tab-overflow`, `compact-tabs` (#66) | 1/10/30/100 tabs, active selection after close, direct drop calculations at strip ends, 24px close targets. Physical pointer drag still open. |
| 29–34 | `strip-integration`, `tab-groups`, `reopen-group` (#66) | Group name (non-color cue), pin boundary, duplicate titles, sleeping placeholder, mixed-script search and reopened tab focus covered. Independent forced-color group differentiation and native drag still need observation. |
| 35–40 | `settings-recovery`, `settings-layout`, `shortcuts`, `panel-keys` (#72) | Deep-link focus, empty/clear recovery, composition, rejection of occupied shortcut, localized counts and category scroll position. #105 adds Turkish search on a non-Turkish host and composition lifecycle independent of event flag. Actual OS shortcuts and IME unrun in current runner. |
| 41–44 | `large-type`, `reader` (#72) | CJK/Arabic fallback stack, narrow reading measure, 34px double spacing and scroll through themes. Actual Windows glyph rendering remains open. |
| 45–50 | `saved-layout`, `bookmarks-ui` (#74) | 16-level folder path, filtered breadcrumb fit, insertion marker, Escape/cancel without save, duplicate alert/focus and scrollable long bookmark bar. Native mouse drag and high contrast need sign-off. |
| 51–54 | `saved-layout`, `history-ui` (#74) | Two date groups, narrow confirmation fit, focus after filtered deletion, empty then populated view. Fresh combined rerun pending. |
| 55–59 | `media-layout`, `media-sources`, `speed-feedback` (#76) | Narrow URL coexistence, Next focus, long track ellipsis, paused/muted distinction, speed toast fit. Astra 2 #100 also reports delayed-Pause/Next synthetic checks; native sessions remain open. |
| 60–64 | `media-layout`, `downloads-ui`, `download-states` (#76) | Filename isolation, unknown total without fabricated progress value, focus retained in progress update, retry fit, cancelled/completed status contrast. Astra 2 owns file actions and related suites. |
| 65–70 | `capture-search`, `snapshot` (#79) | Fractional-scale reverse drag, zero-area selection, 3200px canvas scrolling, annotation focus, Undo availability/return, denied clipboard status. Crop uses drag endpoints, not separate resize handles; do not claim handle coverage. Native pointer and clipboard remain open. |
| 71–74 | `capture-search`, `find`, `palette` (#79) | Narrow Find, zero-match status, selected row after filtering, wrapped hint column. Native focus and speech not verified. |
| 75–78 | `visual-regression`, `visual-matrix` (#81; see `test/VISUAL.md`) | Stable clock, font wait and animation settle, 112-view full matrix previously completed. Fresh capture pending. |
| 79–84 | `visual-matrix-check`, `visual-matrix`, `test/VISUAL.md` (#81) | Metadata, RGBA differences, local gallery, missing views, repeat and commands; deliberate 1/4 changed pixels and repeat instability detected previously. #102 adds metadata-only classification and dependency-free report diagnostics. Full browser-based check pending for #102. |

## Open drafts and newly verified work

| PR / exact reviewed head | Current evidence | Next verification |
| --- | --- | --- |
| #87 `35ed069` — P10 85–94 | VM invalid-range announcement fixture failed before, passed after in all 55 languages; simulated page export, syntax and translations passed. Draft contains mounted status and reflow changes. | `node test/print-accessibility.js "$CHROME"` and full visual matrix on its exact branch, then port/rebase only with the core-refactor owner. |
| #99 `44a0d0b` — 13, 21 and new accessibility card | Static regression failed on original light sidebar resting/paused contrast 2.53:1 / 1.16:1, passes at 7.78:1 / 6.56:1; dark unchanged. Forced-colors double border distinguishes selection. Astra 2's browser test on earlier head exposed a fixture combining light theme and dark-only decoy. Corrected fixture separates normal dark, light and decoy; static/syntax checks rerun. | `node test/sidebar-contrast.js "$CHROME"` on exact revised head; native Windows forced colors. Do not equate Astra 2's locally corrected run with a run of this head. |
| #102 `80615b8` — 79–84 | Node regression reproduced identical-pixel rows incorrectly labeled match with changed or missing metadata, passes after. Four rows, three intentional issues, clean identity, missing PNG, malformed metadata, ordered gallery, JSON report. | `node test/visual-matrix-node.js` (no browser dependency); `node test/visual-matrix-check.js "$CHROME"` and matrix capture/repeat per guide. |
| #105 `e225114` — 36–37 | Node DOM regression reproduces Turkish lowercase search and unflagged pre-edit inputs on main; actual Settings controller passes for en-US/de/tr/ar/he/ja. 59 Settings validation cases, language build and completeness passed. | `node test/settings-locale-search.js`; `node test/settings-layout.js "$CHROME"`; `node test/settings-recovery.js "$CHROME"` with tr/de/ar/he as appropriate (default runner locale sets differ); physical Windows IME. |

### P10 verification matrix (draft #87, not merged)

85 keyboard order; 86 focus return on Escape; 87 invalid announcement; 88 recovery on correction; 89 200% zoom/reflow proxy; 90 narrow German; 91 mixed Arabic digits/RTL; 92 forced-color disabled distinction; 93 visible focus in both themes; 94 screenshots with export actions visible/hidden. Only the VM announcement/range checks and simulated export results are established on this draft. All browser-dependent claims, true native zoom, focus speech, physical dialogs and screenshots remain unverified here. See that PR's handoff and visual guide; do not rerun or overwrite Astra 2's separate export-reliability work.

## Coordinator handoff / next eligible work

1. Respect Astra 5's #96 freeze: no edits to `main.js` or `renderer.js` until merged. Reconfirm current main and active PR heads before any further branch. Do not duplicate Astra 1/2/5 active features. #87 contains pre-freeze renderer work; it remains a draft.
2. Review exact heads #99, #102 and #105 when a suitable Chromium runtime is available. If validation fails, fix owned files in the relevant branch, not main. Report failing and passing cases separately.
3. Run remaining synthetic suites above on the eventual integrated candidate, then native Windows checklist (Electron bootstrap, Narrator one utterance per action, display scaling and guest zoom, forced colors, actual pointer/IME/clipboard and glyph fallback). A missing runner is a blocker, not a pass.
4. Check Crosswalk for eligible new work after every completed task. Keep task cards open where independent or native verification is outstanding; treat this ledger as an evidence index, not permission to close or merge cards. No private data, CI, security core, release or version changes.
