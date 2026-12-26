// node --test test/site-question-lifecycle.js. Exercise existing question routing with mock IPC.
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const settle = () => new Promise(setImmediate);

function setup() {
  const app = new EventEmitter(), ipcMain = new EventEmitter(), calls = [], mod = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../page-asks'), 'utf8'), {
    require: id => id === 'electron' ? { ipcMain } : require(id), module: mod, URL,
  });
  const window = { isDestroyed: () => false, webContents: { send(name, msg) { calls.push(msg); } } };
  const prompts = mod.exports({ app, win: () => window, fromUI: e => e.sender === window.webContents });
  function tab(id, url) {
    const wc = Object.assign(new EventEmitter(), { id, getURL: () => url, getType: () => 'webview',
      mainFrame: { origin: new URL(url).origin } });
    prompts.watchTab(wc);
    return wc;
  }
  function ask(sender, senderFrame = sender.mainFrame) {
    const e = { sender, senderFrame };
    ipcMain.emit('sultan:dialog', e, 'prompt', 'Example', '');
    return e;
  }
  const answer = (n, value) => ipcMain.emit('ask-answer', { sender: window.webContents }, calls[n].id, { value });
  return { tab, ask, answer, calls, prompts };
}

test('simultaneous questions from different tabs keep their own sites and answers', async () => {
  const { tab, ask, answer, calls } = setup();
  const first = ask(tab(1, 'https://alpha.example/path'));
  const second = ask(tab(2, 'https://bücher.example/'));
  assert.deepEqual(calls.map(c => [c.wcId, c.site]), [[1, 'alpha.example'], [2, 'xn--bcher-kva.example']]);
  answer(1, 'second'); answer(0, 'first');
  await settle();
  assert.equal(first.returnValue, 'first');
  assert.equal(second.returnValue, 'second');
});

test('a different-origin subframe cannot add a page message to a top-level prompt', async () => {
  const { tab, ask, answer, calls } = setup();
  const wc = tab(2, 'https://news.example/'), first = ask(wc);
  const frame = ask(wc, { origin: 'https://frame.example' });
  assert.equal(frame.returnValue, null);
  assert.equal(calls.length, 1);
  answer(0, 'original');
  await settle();
  assert.equal(first.returnValue, 'original');
});

test('forget cancels pending prompts on lock and late answers stay cancelled', async () => {
  const { tab, ask, answer, prompts } = setup();
  const wc = tab(1, 'https://docs.example/');
  const pending = [ask(wc), ask(tab(2, 'https://shop.example/'))];
  prompts.forget();
  await settle();
  assert.equal(prompts.talking(wc), false);
  answer(0, 'late'); answer(1, 'late');
  await settle();
  assert.deepEqual(pending.map(e => e.returnValue), [null, null]);
});

test('a navigation starts a fresh page dialog state', async () => {
  const { tab, ask, answer, prompts, calls } = setup();
  const wc = tab(4, 'https://first.example/page');
  ask(wc);
  wc.getURL = () => 'https://second.example/';
  wc.mainFrame = { origin: 'https://second.example' };
  wc.emit('did-navigate');
  assert.equal(prompts.talking(wc), false);
  const second = ask(wc);
  assert.equal(calls[1].site, 'second.example');
  answer(0, 'first');
  await settle();
  assert.equal(second.returnValue, undefined);
  assert.equal(prompts.talking(wc), true);
  answer(1, 'next');
  await settle();
  assert.equal(second.returnValue, 'next');
});
