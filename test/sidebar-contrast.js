// Run static contrast checks: node test/sidebar-contrast.js
// Also exercise actual computed styles: node test/sidebar-contrast.js <Chromium executable>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stylesheet = path.join(__dirname, '../styles.css');
const css = fs.readFileSync(stylesheet, 'utf8');

// Read the explicitly authored base rules, without pretending to evaluate a browser cascade.
function declarations(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = css.match(new RegExp('^' + escaped + '\\s*\\{([^}]*)\\}', 'm'))?.[1];
  assert(body, 'Missing CSS rule: ' + selector);
  return Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()]));
}
function rgb(color) {
  if (/^#[\da-f]{6}$/i.test(color)) return color.slice(1).match(/../g).map(s => parseInt(s, 16));
  const channels = color.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
  assert(channels, 'Expected opaque colour, got ' + color);
  return channels.slice(1).map(Number);
}
function contrast(a, b) {
  const luminance = color => rgb(color).map(x => x / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + .05) / (lo + .05);
}
function resolve(value, tokens) {
  const name = value?.match(/^var\((--[\w-]+)\)$/)?.[1];
  return name ? resolve(tokens[name], tokens) : value;
}
function staticChecks() {
  const dark = declarations(':root');
  const light = { ...dark, ...declarations('html[data-shell-theme=light]') };
  const failures = [];
  for (const [theme, tokens] of Object.entries({ dark, light })) {
    for (const selector of ['.side-btn', '.side-btn.paused']) {
      const fg = resolve(declarations(selector).color, tokens);
      const bg = resolve(tokens['--ink'], tokens);
      const ratio = contrast(fg, bg);
      console.log(`${theme} ${selector}: ${ratio.toFixed(2)}:1`);
      if (ratio < 3) failures.push(`${theme} ${selector}: ${ratio.toFixed(2)} < 3:1`);
    }
  }
  assert.deepEqual(failures, [], 'Sidebar icon and paused-state contrast against the base chrome');
}
async function browserChecks(browser) {
  const page = await browser.newPage();
  try {
    await page.setContent('<aside class="sidebar"><button class="side-btn">A</button><button class="side-btn paused">B</button><button class="side-btn active">C</button></aside>');
    await page.addStyleTag({ path: stylesheet });
    // The decoy is always dark in the app. Never combine its plain class with light theme tokens.
    for (const [theme, plain] of [['dark', false], ['light', false], ['dark', true]]) {
      await page.evaluate(({ theme, plain }) => {
        document.documentElement.dataset.shellTheme = theme;
        document.body.classList.toggle('plain', plain);
      }, { theme, plain });
      const colors = await page.evaluate(() => {
        const bg = getComputedStyle(document.querySelector('.sidebar')).backgroundColor;
        return ['.side-btn', '.side-btn.paused'].map(s => [getComputedStyle(document.querySelector(s)).color, bg]);
      });
      for (const [fg, bg] of colors) assert(contrast(fg, bg) >= 3, `${plain ? 'decoy' : theme}: ${fg} on ${bg}`);
    }
    await page.evaluate(() => { document.body.classList.remove('plain'); document.documentElement.dataset.shellTheme = 'light'; });
    const session = await page.createCDPSession();
    await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    assert(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => ({
      focused: document.activeElement.matches('.side-btn:focus-visible'),
      outline: getComputedStyle(document.activeElement).outlineWidth,
      selected: getComputedStyle(document.querySelector('.side-btn.active')).borderBottomStyle,
    }));
    assert.deepEqual(state, { focused: true, outline: '2px', selected: 'double' });
  } finally { await page.close(); }
}
if (require.main === module) (async () => {
  staticChecks();
  if (process.argv[2]) {
    const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
    try { await browserChecks(browser); } finally { await browser.close(); }
    console.log('PASS computed sidebar colors and forced-color focus/selection');
  } else console.log('PASS static sidebar contrast (computed browser checks not run)');
})().catch(err => { console.error(err); process.exitCode = 1; });
module.exports = { staticChecks, browserChecks };
