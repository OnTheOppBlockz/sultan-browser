'use strict';
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const shell = pathToFileURL(path.join(__dirname, 'index.html')).href;
const valid = n => Number.isInteger(n) && n > 0 && n <= 32768;
const size = (width, height) => valid(width) && valid(height) ? { width, height } : null;

function place({ frame, work, scale }, saved) {
  const extent = saved || { width:frame.width / scale, height:frame.height / scale };
  const factor = Math.min(scale, work.width / extent.width, work.height / extent.height);
  const width = Math.max(1, Math.round(extent.width * factor));
  const height = Math.max(1, Math.round(extent.height * factor));
  function snap(value, lo, hi) {
    const distance = Math.min(value - lo, hi - value);
    return distance > 16 * scale ? value : value - lo <= hi - value ? lo : hi;
  }
  return { x:snap(frame.x, work.x, work.x + work.width - width),
    y:snap(frame.y, work.y, work.y + work.height - height), width, height };
}

function matches({ frame, client, scale }, reported) {
  return [frame, client].some(r => Math.abs(r.width / scale - reported.width) <= 2 &&
    Math.abs(r.height / scale - reported.height) <= 2);
}

function install({ ipcMain, BaseWindow, app }, open, clock = globalThis) {
  const preferences = new WeakMap();
  let api, active;
  const isShell = host => host && !host.isDestroyed() && host.getType() === 'window' && host.getURL() === shell;
  ipcMain.on('pip:preference', (event, width, height) => {
    const host = event.sender;
    const saved = size(width, height);
    if (saved && isShell(host) && event.senderFrame === host.mainFrame) preferences.set(host, saved);
  });

  function stop() {
    if (!active) return;
    clock.clearInterval(active.timer);
    active.sender.removeListener('destroyed', stop);
    active = null;
  }
  app.on('before-quit', stop);
  ipcMain.on('pip:left', event => {
    if (active && event.sender === active.sender && event.senderFrame === active.source) stop();
  });
  ipcMain.on('pip:entered', (event, width, height) => {
    const sender = event.sender, source = event.senderFrame;
    const reported = size(width, height);
    if (!reported || !source || sender.getType() !== 'webview') return;
    const host = sender.hostWebContents;
    if (!isShell(host)) return;
    stop();
    try { api ||= open(); } catch { return; }
    let handle, last, applied, attempts = 0;
    function tick() {
      try {
        if (!isShell(host) || sender.isDestroyed() || source.detached || sender.hostWebContents !== host) return stop();
        const excluded = new Set(BaseWindow.getAllWindows().map(w => w.getNativeWindowHandle().readBigUInt64LE()));
        if (handle === undefined) {
          const candidates = api.handles().filter(h => {
            if (excluded.has(BigInt(h))) return false;
            const view = api.read(h);
            return view && matches(view, reported);
          });
          if (candidates.length !== 1) {
            if (++attempts >= 8) stop();
            return;
          }
          handle = candidates[0];
        }
        if (excluded.has(BigInt(handle))) return stop();
        const view = api.read(handle);
        if (!view || !size(view.work.width, view.work.height) || !size(view.frame.width, view.frame.height)) return stop();
        if (view.moving) { last = undefined; return; }
        // Wait for two matching samples. Chromium can adjust the requested
        // dimensions. Adopt its result instead of fighting it on every tick.
        const key = JSON.stringify([view.frame, view.scale, view.work]);
        if (last !== key) { last = key; return; }
        if (applied === key) return;
        const box = place(view, applied === undefined ? preferences.get(host) : null);
        const changed = Object.keys(box).some(k => box[k] !== view.frame[k]);
        if (changed && !api.apply(handle, box)) return stop();
        const actual = changed ? api.read(handle) : view;
        if (!actual) return stop();
        applied = JSON.stringify([actual.frame, actual.scale, actual.work]);
        const saved = size(Math.round(actual.frame.width / actual.scale), Math.round(actual.frame.height / actual.scale));
        const old = preferences.get(host);
        if (saved && (old?.width !== saved.width || old?.height !== saved.height)) {
          preferences.set(host, saved);
          host.send('pip:remember', saved.width, saved.height);
        }
      } catch { stop(); }
    }
    active = { sender, source, timer:clock.setInterval(tick, 160) };
    sender.once('destroyed', stop);
    tick();
  });
}
module.exports = { install, place, matches };
