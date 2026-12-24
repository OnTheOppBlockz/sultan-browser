'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { assertHosted, exactRows, exactPage, createFixture, listen, verifyFile, required,
  finishedBody, activeBody, prefix } = require('./download-native-clear.cjs');

test('only the exact hosted Windows verification lane and expected file target', () => {
  const env = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted',
    GITHUB_REF: 'refs/heads/verify/windows/astra7-native-download-clear' };
  assert.doesNotThrow(() => assertHosted('win32', env));
  assert.throws(() => assertHosted('linux', env));
  for (const key of Object.keys(env)) assert.throws(() => assertHosted('win32', { ...env, [key]: 'no' }));
  const base = path.join(os.tmpdir(), 'app.asar');
  assert(exactPage(pathToFileURL(path.join(base, 'index.html')).href, base, 'index'));
  assert(!exactPage(pathToFileURL(path.join(os.tmpdir(), 'index.html')).href, base, 'index'));
  assert(!exactPage('http://127.0.0.1/index.html', base, 'index'));
});
test('local HTTP fixture holds a real stream open until released', { timeout: 10000 }, async () => {
  const fixture = createFixture();
  try {
    assert.throws(() => fixture.release());
    const port = await listen(fixture.server);
    const url = 'http://127.0.0.1:' + port;
    const complete = await fetch(url + '/finished');
    assert.equal(complete.headers.get('content-disposition'), 'attachment; filename="fixture-finished.txt"');
    assert.deepEqual(Buffer.from(await complete.arrayBuffer()), finishedBody);
    let bytes = 0, ended = false, chunks = [], resolvePrefix;
    const first = new Promise(resolve => { resolvePrefix = resolve; });
    const output = new Promise((resolve, reject) => {
      http.get(url + '/active', res => {
        assert.equal(Number(res.headers['content-length']), activeBody.length);
        res.on('data', chunk => {
          chunks.push(chunk); bytes += chunk.length;
          if (bytes >= prefix.length) resolvePrefix();
        });
        res.on('end', () => { ended = true; resolve(Buffer.concat(chunks)); });
        res.on('error', reject);
      }).on('error', reject);
    });
    await first;
    assert.equal(bytes, prefix.length);
    assert.equal(ended, false);
    assert.equal(fixture.state.activeClosed, false);
    assert.equal(fixture.state.released, false);
    fixture.release();
    assert.deepEqual(await output, activeBody);
    assert.equal(fixture.state.sent, activeBody.length);
    assert.throws(() => fixture.release());
  } finally { await fixture.close(); }
});
test('wrong file bytes and missing, duplicate, reordered, failed evidence cannot pass', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'real-download-contract-'));
  try {
    fs.writeFileSync(path.join(directory, 'fixture.txt'), finishedBody);
    assert.equal(verifyFile(directory, 'fixture.txt', finishedBody).bytes, finishedBody.length);
    assert.throws(() => verifyFile(directory, 'fixture.txt', activeBody));
    const wrong = Buffer.from(finishedBody); wrong[0] ^= 0xff;
    assert.throws(() => verifyFile(directory, 'fixture.txt', wrong));
    const rows = required.map(name => ({ name, status: 'pass' }));
    assert.doesNotThrow(() => exactRows(rows));
    assert.throws(() => exactRows(rows.slice(1)));
    assert.throws(() => exactRows([...rows, rows[0]]));
    assert.throws(() => exactRows([rows[1], rows[0], ...rows.slice(2)]));
    assert.throws(() => exactRows([{ ...rows[0], status: 'fail' }, ...rows.slice(1)]));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
