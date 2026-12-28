// JOBS-330. Native: PART=1..4 node test/native-reader-day.js (five local pages per part).
// Also run all pages outside Electron: node test/native-reader-day.js --chromium <executable>
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { errorDetail } = require('./error-detail');
const { setTimeout: sleep } = require('node:timers/promises');

const first = 'At sunrise the ferry crossed the inlet, carrying six bicycles and a box of maps. From the upper deck we could see the path along the shore.';
const second = 'We stopped at the old station to ask about the missing bridge. A volunteer showed us a safer route through the gardens, past the canal.';
const third = 'When we reached the lighthouse the clouds lifted. Our notebook now has a sketch of the valley and directions for the return journey.';
const photo = '<img src="./shore.svg" alt="The shore" width="160" height="90">';
const p = s => '<p>' + s + '</p>';
const chapters = n => Array.from({ length:n }, (_, i) => p('Stage ' + (i + 1) + '. ' + [first, second, third][i % 3])).join('');
const promo = 'Book a premium cabin today. Offer expires Friday.';
const cases = [
  ['news', p(first) + '<div data-ad-slot="middle">' + p(promo) + '</div>' + p(second) + p(third)],
  ['recipe', p('To make the soup, rinse the lentils in a bowl and chop the onions finely. Allow forty minutes for a gentle simmer, stirring occasionally.') +
    photo + '<ul><li>Two onions</li><li>Red lentils</li><li>Water</li></ul>' +
    '<ol><li>Soften the onions in oil.</li><li>Add lentils and water.</li><li>Cook until tender and serve with a slice of toast.</li></ol>'],
  ['blog', [first,second,third].map(s => '<div>' + s + '</div>').join('')],
  ['forum', [first,second,third].map((s,i) => `<section><h2>Reply ${i+1}</h2>${p(s)}</section>`).join('')],
  ['manual', chapters(36) + '<pre><code>let sum = 0;\nfor (const n of data) sum += n;</code></pre>' +
    '<table><thead><tr><th>Leg</th><th>Miles</th></tr></thead><tbody><tr><td>Canal</td><td>16</td></tr></tbody></table>' + chapters(12)],
  ['parts', '<section>' + p(first) + '</section><section>' + p(second) + '</section><section>' + p(third) + '</section>'],
  ['rtl', Array.from({ length:6 }, (_,i) => p('في صباح اليوم رقم ' + (i+1) + ' مشينا بمحاذاة النهر، ثم عبرنا الجسر القديم حتى وصلنا إلى مكتبة المدينة قبل الظهر.')).join('')],
  ['japanese', Array.from({ length:8 }, (_,i) => p('旅の' + (i+1) + '日目、静かな海辺の道を歩いて古い駅に着いた。地図を開くと、山を越える小さな道が見えた。')).join('')],
  ['formula', p(first) + '<p>Area = πr<sup>2</sup>. Water is H<sub>2</sub>O.</p><math><mi>x</mi><mo>=</mo><mn>9</mn></math>' + p(second)],
  ['notes', p(first + ' <a id="ref" href="#note">[1]</a>') + chapters(25) +
    '<p id="note">[1] From the harbour records. <a href="#ref">Back</a></p>'],
  ['caption', p(first) + '<figure>' + photo + '<figcaption>Low tide, looking east.</figcaption></figure>' + p(second)],
  ['video', p(first) + '<video controls preload="none"></video>' + p(second) + p(third)],
  ['late', chapters(5)],
  ['brief', p(first) + p('The crossing will reopen on Monday morning after a final inspection by the harbour engineers.')],
  ['directory', '', false],
  ['responsive', p(first) + '<div class="small-only">' + p(second) + '</div>' + p(second) + p(third)],
  ['references', p(first) + '<p>Consult the <a href="../map?area=1">route map</a> and the <a href="./hours">timetable</a>.</p>' + p(third)],
  ['gallery', p(first) + '<picture><source srcset="./shore.svg">' + photo + '</picture>' + p(second) + photo.replace('src=', 'loading="lazy" src=') + p(third)],
  ['interview', '<h2>What did you see?</h2><blockquote>' + p(first) + '</blockquote><h2>Where next?</h2>' + p(second) + p(third)],
  ['live', '<time>06:00</time>' + p(first) + '<time>10:00</time>' + p(second) + '<time>12:30</time>' + p(third)],
].map(([name, text, article = true]) => ({ name, text, article }));

function fixture({ name, text, article }) {
  const title = 'Harbour journal about ' + name;
  const story = name === 'late' ? `<template>${text}</template><script>
    document.querySelector('button').onclick = () => setTimeout(() => {
      const t = document.querySelector('template'); t.replaceWith(t.content);
    }, 500);
  </script>` : text;
  return `<!doctype html><html ${name === 'rtl' ? 'dir="rtl" lang="ar"' : name === 'japanese' ? 'lang="ja"' : ''}>
    <meta charset="utf-8"><title>${title}</title>
    <style>body{min-height:3200px;font:18px/1.5 sans-serif}header{height:400px} @media(min-width:300px){.small-only{display:none}}</style>
    <header><button>${name === 'late' ? 'Read full article' : 'Contents'}</button></header>
    ${article ? `<main><article><h1>${title}</h1>${story}</article></main>` :
      '<nav><a href="/map">Map</a><a href="/hours">Hours</a></nav><form><input type="search"></form>'}
    <footer>All rights reserved</footer></html>`;
}
function serve(req, res) {
  const fixtureCase = cases.find(c => req.url === '/journal/' + c.name);
  if (req.url === '/journal/shore.svg') {
    res.setHeader('content-type','image/svg+xml');
    return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><path fill="blue" d="M0 0h160v90H0z"/></svg>');
  }
  if (req.url === '/map?area=1' || req.url === '/journal/hours') return res.end('Harbour information');
  if (!fixtureCase) { res.writeHead(404); return res.end(); }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(fixture(fixtureCase));
}

async function wait(fn, label) {
  const end = Date.now() + 4000;
  let last;
  while (Date.now() < end) {
    if (await Promise.resolve().then(fn).catch(e => { last = e; return false; })) return;
    await sleep(100);
  }
  throw last || new Error('Timed out waiting for ' + label);
}

// Inspect the closed root via the local test debugger. No app hooks or page-visible bridge.
async function inspect(page) {
  const session = await page.createCDPSession();
  try {
    const { root } = await session.send('DOM.getDocument', { depth:0 });
    const { nodeId } = await session.send('DOM.querySelector', { nodeId:root.nodeId, selector:'#__sultan_reader' });
    const { node } = await session.send('DOM.describeNode', { nodeId, depth:1, pierce:true });
    const shadow = node.shadowRoots.find(r => r.shadowRootType === 'closed');
    const { object } = await session.send('DOM.resolveNode', { backendNodeId:shadow.backendNodeId });
    const { result, exceptionDetails } = await session.send('Runtime.callFunctionOn', {
      objectId:object.objectId, returnByValue:true, awaitPromise:true,
      functionDeclaration: (async function () {
        const main = this.querySelector('main');
        const body = this.querySelector('.body');
        const links = [...body.querySelectorAll('a[href]')];
        const images = [...body.querySelectorAll('img')];
        for (const img of images) {
          img.scrollIntoView({ block:'center' });
          await img.decode();
        }
        let jumped = null;
        const note = body.querySelector('#note');
        const ref = body.querySelector('#ref');
        const back = links.find(a => a.hash === '#ref');
        if (note && ref && back) {
          ref.click();
          await new Promise(resolve => setTimeout(resolve, 100));
          const box = note.getBoundingClientRect(), view = main.getBoundingClientRect();
          jumped = main.scrollTop > 0 && box.top >= view.top && box.bottom <= view.bottom + 1;
          back.click();
          await new Promise(resolve => setTimeout(resolve, 100));
          jumped = jumped && this.activeElement === ref && ref.getBoundingClientRect().bottom <= view.bottom;
        }
        main.scrollTop = main.scrollHeight;
        return {
          title:this.querySelector('h1').innerText, text:body.innerText,
          links:links.map(a => a.href), images:images.map(i => i.naturalWidth && i.currentSrc),
          dir:getComputedStyle(this.querySelector('article')).direction, jumped,
          structured:!!body.querySelector('pre code') && !!body.querySelector('table td'),
          math:!!body.querySelector('math mi') && !!body.querySelector('sup') && !!body.querySelector('sub'),
        };
      }).toString(),
    });
    if (exceptionDetails) throw new Error(result.description || exceptionDetails.text);
    return result.value;
  } finally { await session.detach(); }
}

async function check({ name, article }, page, toggle, url) {
  await wait(() => page.evaluate(u => location.href === u && document.readyState === 'complete', url), 'loaded');
  await sleep(700);
  if (name === 'late') {
    assert((await toggle())?.none, 'no article before the text loads');
    await page.click('button');
    await wait(() => page.evaluate(() => !!document.querySelector('article p')), 'late article');
  }
  const expected = await page.evaluate(() => {
    document.querySelector('button').focus();
    window.scrollTo(0, 360);
    const copy = document.querySelector('article')?.cloneNode(true);
    copy?.querySelectorAll('h1,script,[data-ad-slot],.small-only').forEach(n => n.remove());
    return {
      title:document.title, text:copy?.textContent,
      links:[...copy?.querySelectorAll('a[href]') || []].map(a => a.href),
      images:[...copy?.querySelectorAll('img') || []].map(i => i.src), y:scrollY,
    };
  });
  assert(expected.y > 0, 'start partway down the page');
  const status = await toggle();
  await sleep(400);
  assert(article ? status?.opened : status?.none, 'expected explicit reader result');
  const opened = () => page.evaluate(() => !!document.getElementById('__sultan_reader'));
  assert.equal(await opened(), article, 'Reader availability');
  let actual;
  if (article) {
    try { actual = await inspect(page); }
    finally { await toggle(); await wait(async () => !await opened(), 'Reader close'); }
  }
  const after = await page.evaluate(() => ({ y:scrollY, url:location.href, focus:document.activeElement.tagName }));
  const issues = [];
  if (after.url !== url || Math.abs(after.y - expected.y) > 1 || after.focus !== 'BUTTON') issues.push('return position, URL or focus');
  if (article) {
    // MathML renders a plain x as mathematical italic 𝑥 in innerText.
    const compact = s => s.normalize('NFKC').replace(/\s+/g,'');
    if (actual.title !== expected.title || compact(actual.text) !== compact(expected.text)) {
      issues.push('article text/order (' + compact(actual.text).length + '/' + compact(expected.text).length + ')');
    }
    if (actual.text.includes(promo)) issues.push('advertisement');
    if (JSON.stringify(actual.links) !== JSON.stringify(expected.links)) issues.push('link destinations');
    for (const href of expected.links) {
      const target = new URL(href);
      assert.equal(target.origin, new URL(url).origin);
      if (!target.hash) {
        const reply = await fetch(href, { redirect:'error' });
        assert.equal(await reply.text(), 'Harbour information');
      }
    }
    if (JSON.stringify(actual.images) !== JSON.stringify(expected.images)) issues.push('image sources');
    if (name === 'notes' && !actual.jumped) issues.push('footnote jump');
    if (name === 'manual' && !actual.structured) issues.push('code/table');
    if (name === 'formula' && !actual.math) issues.push('math structure');
    if (name === 'rtl' && actual.dir !== 'rtl') issues.push('text direction');
  }
  assert(!issues.length, issues.join(', '));
}

async function run() {
  const cmd = process.argv.indexOf('--chromium');
  const part = Number(process.env.PART || 1);
  assert(Number.isInteger(part) && part >= 1 && part <= 4);
  const batch = cmd < 0 ? cases.slice((part - 1) * 5, part * 5) : cases;
  assert.equal(new Set(cases.map(c => c.name)).size, 20);
  const server = http.createServer(serve);
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let app, folder, shell, browser, readability, failed = 0;
  try {
    if (cmd < 0) {
      folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-reader-day-'));
      app = await require('./app').start(folder);
      shell = await app.unlock('reader-local-only!', true);
      await sleep(400);
    } else {
      console.log('Standalone Chromium, no Electron or IPC');
      readability = fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8');
      browser = await require('puppeteer-core').launch({ executablePath:process.argv[cmd + 1] });
    }
    for (const c of batch) {
      const url = origin + '/journal/' + c.name;
      let page, toggle;
      try {
        if (app) {
          await shell.evaluate(u => {
            const old = tabs.map(t => t.id);
            newTab(u);
            for (const id of old) closeTab(id);
          }, url);
          const target = await app.browser.waitForTarget(t => t.type() === 'webview' && t.url() === url, { timeout:5000 });
          page = await target.page();
          toggle = () => shell.evaluate(() => window.sultan.readerToggle(current().view.getWebContentsId()));
        } else {
          page = await browser.newPage();
          await page.goto(url);
          const realm = page.mainFrame().isolatedRealm();
          await realm.evaluate(readability);
          toggle = () => realm.evaluate(require('../reader').script(1, page.url(), 'en-US', s => s, null));
        }
        await check(c, page, toggle, url);
        console.log('PASS', c.name);
      } catch (e) {
        failed++;
        console.error('FAIL', c.name, errorDetail(e));
      } finally { if (browser && page) await page.close(); }
    }
    if (app) assert.deepEqual(app.errors, [], 'shell errors');
    console.log(batch.length - failed + '/' + batch.length + ' passed');
    if (failed) process.exitCode = 1;
  } finally {
    server.close();
    if (browser) await browser.close();
    if (app) await app.kill();
    if (folder) fs.rmSync(folder, { recursive:true, force:true, maxRetries:3 });
  }
}
run().catch(e => { console.error(errorDetail(e)); process.exitCode = 1; });
