// JOBS-335 #1: real shell DOM with simulated Electron, no actual account or site.
// PART=1..4 node test/workspace-appearance-335.js /path/to/chromium
// One look per part (57-second watchdog); 900px, 125/150/175%, English/Arabic.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
async function run() {
  const part = Number(process.env.PART || 1);
  assert(Number.isInteger(part) && part >= 1 && part <= 4);
  const theme = ['trace', 'trace light', 'dark', 'light'][part - 1];
  const puppeteer = require('puppeteer-core');
  const { installUIStubs } = require('./appearance');
  const { LANGUAGES } = require('../i18n-core');
  const browser = await puppeteer.launch({ executablePath: process.argv[2] || process.env.CHROMIUM, headless: true, pipe: true });
  const errors = [];
  try {
    for (const lang of ['en-US', 'ar']) {
      const page = await browser.newPage();
      try {
        page.on('pageerror', e => errors.push(e.message));
        await page.setViewport({ width: 900, height: 900 });
        await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'ar' ? require('../i18n/ar.json') : {}, LANGUAGES);
        await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
        await page.waitForSelector('#tabs .tab-select');
        await page.evaluate(() => {
          workspaces = [{ id: 1, name: 'WorkWithAVeryLongWorkspaceName', own: true }, { id: 2, name: 'حساب العمل والمشروع الطويل' }];
          currentWs = 1; drawWorkspaces();
          // Tests confirm visual state only, never invoke real session-changing IPC.
          window.ownCalls = [];
          setOwnSignIns = async (id, on) => { window.ownCalls.push([id, on]); workspaces.find(w => w.id === id).own = on; drawWorkspaces(); };
          removeWorkspace = id => { window.ownCalls.push(['remove', id]); workspaces = workspaces.filter(w => w.id !== id); if (currentWs === id) currentWs = 0; drawWorkspaces(); drawSideSetup(); };
        });
        for (const scale of [1.25, 1.5, 1.75]) {
          await page.evaluate((theme, scale) => {
            document.documentElement.dataset.shellTheme = theme;
            document.documentElement.style.setProperty('--shell-scale', scale);
            workspaces[0].own = true; currentWs = 1; drawWorkspaces();
            sideSetup.hidden = true;
          }, theme, scale);
          await page.focus('#btn-sidesetup'); await page.keyboard.press('Enter');
          await page.waitForSelector('.ws-current', { visible: true });
          const own = '[data-setup-key="workspace-own:1"]';
          await page.focus(own);
          await page.keyboard.press('Space'); // request off, without changing state
          const info = await page.evaluate(() => {
            const ask = document.querySelector('.ws-ask:not([hidden])');
            const b = document.querySelector('.ws-btn.active');
            const panel = sideSetup.getBoundingClientRect();
            const r = ask.getBoundingClientRect();
            const row = sideSetup.querySelector('.ws-row .label');
            return { current: sideSetup.querySelector('.ws-current bdi').textContent,
              checked: sideSetup.querySelector('[data-setup-key="workspace-own:1"]').checked,
              named: !!document.getElementById(ask.getAttribute('aria-labelledby')),
              described: !!document.getElementById(ask.getAttribute('aria-describedby')),
              cancelFocused: document.activeElement === ask.querySelector('button'),
              status: b.getAttribute('aria-pressed'), accessibleName: b.getAttribute('aria-label'),
              dot: getComputedStyle(b, '::before').backgroundColor,
              width: panel.width, within: panel.left >= 0 && panel.right <= innerWidth + 1,
              askWithin: r.left >= panel.left && r.right <= panel.right + 1,
              nameFits: row.scrollWidth <= row.clientWidth + 1,
              calls: window.ownCalls.length };
          });
          assert.equal(info.current, 'WorkWithAVeryLongWorkspaceName');
          assert(info.checked && info.named && info.described && info.cancelFocused);
          assert.equal(info.status, 'true'); assert(info.accessibleName.includes('WorkWithAVeryLongWorkspaceName'));
          if (theme === 'trace light') assert.notEqual(info.dot, 'rgb(255, 255, 255)'); else assert.equal(info.dot, 'rgb(255, 255, 255)'); // white on white would be no dot
          assert(info.within && info.askWithin && info.nameFits, JSON.stringify(info));
          await page.keyboard.press('Escape');
          assert.equal(await page.evaluate(() => document.activeElement.dataset.setupKey), 'workspace-own:1');
          assert.equal(await page.evaluate(() => !!sideSetup.querySelector('.ws-ask:not([hidden])')), false);
          await page.keyboard.press('Space'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
          await page.waitForFunction(() => workspaces[0].own === false && document.activeElement.dataset.setupKey === 'workspace-own:1');
          assert.equal(await page.evaluate(() => window.ownCalls.length), info.calls + 1);
          await page.evaluate(() => { workspaces[0].own = true; drawSideSetup(); drawWorkspaces(); });
          await page.focus('[data-setup-key="workspace:1"]'); await page.keyboard.press('Enter');
          assert.equal(await page.evaluate(() => sideSetup.querySelector('.ws-ask:not([hidden]) .label[hidden]') === null), true);
          await page.keyboard.press('Escape');
          assert.equal(await page.evaluate(() => document.activeElement.dataset.setupKey), 'workspace:1');
          console.log(JSON.stringify({theme, lang, scale, ...info}));
          await page.evaluate(() => { sideSetup.hidden = true; sideSetupBtn.classList.remove('active'); });
        }
        // Confirm removal moves focus to the workspace add field (stubbed operation).
        await page.evaluate(() => { drawSideSetup(); sideSetup.hidden = false; });
        await page.focus('[data-setup-key="workspace:1"]'); await page.keyboard.press('Enter');
        await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.setupKey), 'workspace-input');
      } finally { await page.close(); }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
const watchdog = setTimeout(() => { console.error('workspace appearance part exceeded 57s'); process.exit(1); }, 57000);
run().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => clearTimeout(watchdog));
