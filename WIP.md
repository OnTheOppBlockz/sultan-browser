# Work in progress: Sultan 2.4 (not released)

Branch `wip-2.4` holds unreleased work. `main` is unchanged (still 2.3.4).

## Done
- PDF viewer in tabs, printing (Ctrl+P), spell check, page translation (Google, only on click),
  reader mode, address/card autofill (CVC never stored).
- Sultan UI translated: 55 Chromium locales planned. Finished: de fr es es-419 it pt-BR pt-PT en-GB nl pl
  ru uk tr ja zh-CN zh-TW ko sv da nb fi cs sk sl hr sr bg ro hu el et lv lt ca id ms vi th.
- Tests drive116 (features) and drive117 (German UI) pass.

## Left
- Translations: fil sw af ar he fa ur hi bn gu kn ml mr ta te am
  (write i18n-src/<code>.txt, 758 lines "N|text", then `node tools/i18n-build.js <code>`).
- Add drive116/drive117 to regress.sh, run full regression, README, version bump to 2.4.0, release.
- User wishes for later: turn the "start muted" default off, original UI sounds, more animations,
  code signing (user buys certificate), extensions, sync, accessibility.
