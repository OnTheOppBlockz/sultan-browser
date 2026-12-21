# Sultan visual review, 21 December 2026

Chromium 158 on Linux, simulated Electron APIs and synthetic content. The shell checks use #62 on #60. Other branches listed below were tested separately against 7ebd719. Retest the combined build before signing off.

## Ranked findings

1. **Keyboard focus could leave the reader.** At 360 × 520 in Arabic, tab past the final article link. Focus escaped into the covered document. #64 cycles through reader controls and returns to the opener on Escape. Tested at 34 px with double spacing in Arabic, Hebrew and Japanese.
2. **Toolbar controls fell outside the window.** At 573 × 347 with default English controls the toolbar exceeded its width by 77 px. #62 wraps the controls. The scaling fixture covers five scales and three window sizes in English, Arabic and Hebrew.
3. **Light site status failed contrast.** Open site information with the light theme. Green and amber on white measured 1.65 and 1.59 to 1. This patch raises them to 7.01 and 7.49 to 1. The visual test checks both colours against both panel backgrounds. Inspect ar-site-light.png and he-site-dark.png in the local output.
4. **Missing translation keys remain.** Of 856 unique source keys, 12 related to mute and credits are absent in each of af, am, ar, bn, fa, fil, gu, he, hi, kn, ml, mr, sw, ta, te and ur. English is used for these strings. The en-GB dictionary separately uses English fallback for 758 keys. These counts describe the source at 7ebd719.

## Reproduction

Run these commands from the repository root with puppeteer-core installed. Supply a local Chromium executable and new output directories. Keep screenshots outside the repository.

```sh
node test/appearance-locales.js "$CHROME"
node test/visual-regression.js "$CHROME" ../visual-first
node test/visual-regression.js "$CHROME" ../visual-second ../visual-first
```

All 55 language settings passed the horizontal overflow check on visible appearance rows, labels, buttons and navigation at 860 × 520, device scale 1.5 and shell scales 100% and 150%. The check does not measure native dropdown text or hidden categories. The visual runner captures 14 views each in en-US, de, ar and he. Compare only with the same fonts, platform and browser build.

## Remaining verification

On Windows check actual guest page zoom, title bar buttons, High Contrast, Narrator and pointer dragging. Verify the once-per-action speech for #63 independently of DOM event counts. Real Windows scaling, font fallback and native dialogs remain unverified. No release sign-off is implied.
