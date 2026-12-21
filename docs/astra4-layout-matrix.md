# Astra 4 — Sultan layout and keyboard checks

21 December 2026. Headless Chromium, simulated Electron APIs, device scale factor 1.5, default left sidebar. Dimensions are CSS pixels. A pass refers only to the interaction in the column. The app shell still overflows at 573 px.

| Language | Viewport | #45 palette | #42 searches | #40 focus | #46 title change | Shell width, #45 / #42 |
|---|---|---|---|---|---|---|
| English | 860 × 520 | Pass | Pass | Pass | Pass | 860 / 860 |
| English | 573 × 347 | Pass | Pass | Pass | Pass | 650 / 617 |
| Arabic | 860 × 520 | Pass | Pass | Pass | Pass | 860 / 860 |
| Arabic | 573 × 347 | Pass | Pass | Pass | Pass | 650 / 617 |
| Hebrew | 860 × 520 | Pass | Pass | Pass | Pass | 860 / 860 |
| Hebrew | 573 × 347 | Pass | Pass | Pass | Pass | 650 / 617 |

## Reproduction and limits

- #45 (5c29677 on #43): add 14 tabs titled ZXCase 0 through 13. Filter for ZXCase, press Up, Down and then Down 11 times. The scrolled list showed option 11 fully, and Enter activated ZXCase 11. Arabic category height was 30 px vs 15 px in English and Hebrew. At 573 px wide the Arabic list scrolled 437 px.
- #42 (68b2410): in both Settings search and the shortcut filter, type Ctrl + 1 through Ctrl + 9 separately. The Ctrl+1–9 row matched each. Ctrl + 10 did not match that row.
- #40 (cb69b2a): using the #42 UI snapshot with #40 settings-layout.js, enter ctrl+pageup in each search and press Enter. Focus moved to the matching shortcut row. One Hebrew 860 navigation timeout passed on retry.
- #44 (16ad5b6) **fails syntax**. Never use as a passing build. Its replacement #46 (7209503) has renderer blob 6e3e6668847d12c2c4c7477bc6c6bdd4afbac0a1, identical to the locally restored file tested with the #44 UI fixtures. Filter two tabs for Report, arrow to Report One, rename Report Two to Dashboard without refreshing the search, then press Enter. Report One became active.
- At 573 × 347, before opening the palette on #45, the Arabic toolbar tools reached x=650. Snapshot reached x=617 and Quick setup x=650. The palette wrapping change does not address this. Recheck toolbar sizing, address field minimum and supported native minimum width before changing shared CSS.
- Native Windows, Electron smoke, Narrator and full translation build were not run. No production changes in this report.
