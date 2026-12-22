# P10 print and export evidence

Review only. Keep the captures off the product branch. Both original passes use offline synthetic pages with simulated Electron services on Linux x64 and HeadlessChrome 138.0.7204.0, Puppeteer Core 26.1.0, UTC. No real print job or Windows desktop was involved.

| Check | Result |
| --- | --- |
| Print inventory and repeat | 48 of 48 matched in both passes |
| Full matrix | 159 of 160 matched |
| Hebrew site panel, dark, 1100 × 760 at DPR 1 | Two pixels changed, largest channel difference 1 |

The bounds of the two differences are x 262–297 and y 66–71. Both are in the site button region. The original matrix exited with code 1. See [the comparison report](report.json) and [all original SHA-256 hashes](SHA256SUMS).

## Source and replay

Start with main 3d84eea7148c0494f55b08f701900c363b3e81f4. The local candidate used the JavaScript and CSS changes from the following revisions. No branches were merged.

- #87 a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113
- #102 c5a03544f4ba55b61be268f5e03cf47d8779ffa0
- #130 5d63550e812bcc5182f94c3e54a1524a758ef09c

```sh
node test/visual-matrix.js "$CHROME" "$OUT/full" --repeat=2
node test/print-visual-evidence.js "$OUT/full" --repeat=2
```

## Inspect the original runs

Extract into an empty working directory on a filesystem that supports hard links. Repeated files share storage. Treat the extracted files as read-only. The first pass is in full and the second in full/repeat-2. Open full/repeat-2/index.html locally to compare both sets.

```sh
cd evidence/p10
echo '3b93abe34cdf16a84c9752963a57564494767b621260e27dfb23422fa855f131  original.tar.gz' | sha256sum -c -
out=$(mktemp -d)
tar -xzf original.tar.gz -C "$out"
(cd "$out" && sha256sum -c -) < SHA256SUMS
```

## Separate diagnostic

With Chromium launched using `--disable-partial-raster`, all 160 pairs matched and five focused Hebrew site-dark captures matched. Nine first-pass images differed between launch configurations. Do not mix their baselines. This observation does not establish a cause or change the original verdict. The archive contains only the original configuration.
