# Sultan visual review, 22 December 2026

Astra 3 checked P3 items 19–24 on `3d84eea` with headless Chromium 138 on Linux, simulated Electron APIs and synthetic content. The changes below are in separate draft branches. No combined Windows build was tested.

## Ranked findings

The four PNGs are in the private project board’s Files tab. Both examples use English (US), light mode, 860 × 520 CSS pixels, device scale 1 and the default accent.

1. **Close Sultan becomes hard to read on hover.** Open the Sultan menu and point at Close Sultan without clicking. The red text on the tinted panel falls below the 4.5 to 1 text target. Compare `astra3-p3-menu-main.png` with `astra3-p3-menu-menufix.png`. The latter uses #114 with the test-only change in #122. The fixture measures at least 5.86 to 1 for the tested light backgrounds. The warning icon and border also passed the 3 to 1 control threshold.
2. **The unpressed Find case control is faint.** Open Find with Ctrl+F. Leave Aa unselected and move the pointer away. The text measured 3.07 to 1 on white. Compare `astra3-p3-find-main.png` with `astra3-p3-find-findfix.png` from #92 at `8905890`. That branch uses the muted foreground and passed 80 axe checks across both themes.
3. **The warning fixture could fail before measuring hover.** On #114 at `b403c5a`, run `node test/alert-contrast.js "$chrome"`. The button is under the pointer, but the standalone hover selector fails in quirks mode. #122 adds the same doctype as the application. Three consecutive runs passed with unchanged thresholds.

## Verification and limits

- Two runs of `test/visual-regression.js` matched all 56 views at 1100 × 760 in English (US), German, Arabic and Hebrew. The #102 comparator at `c5a0354` detected deliberate changes. Its English and Hebrew dark site panel cases matched across three runs. Earlier intermittent differences remain worth checking on the integration build.
- The translation check passed 55 languages. The #120 appearance audit checked all 55 at 100% and 150% with no horizontal clipping. The 12 omissions reported for 16 locales in the earlier review are retired strings.
- Keyboard, forced-colour focus and the 40 default-theme axe checks passed on main. Sidebar contrast passed on #99 at `44a0d0b`, group contrast and radio focus on #113 at `3b47dac`, and preview scaling on #115 at `86e6727`.
- Appearance passed in English (US), German and Arabic. Start layout passed in English (US), Arabic and Hebrew. These cover reduced motion, old tabs staying still when full motion returns and the system override for theme transitions.
- **Before Windows sign-off**, repeat with the integrated app at 90–150% shell scale. Verify native page zoom, High Contrast and a single Narrator utterance for each tab action. The Linux environment denied Electron’s single-instance socket. No Windows, native speech or real guest results are claimed.
