// node --test test/dns-lookup.js          LIVE_DNS=1 also asks the real providers
const test = require('node:test');
const assert = require('node:assert/strict');
const dns = require('../dns-lookup');

const wire = host => Buffer.concat([...host.split('.').map(l => Buffer.from([l.length, ...Buffer.from(l)])), Buffer.from([0])]);
const record = (type, data) => Buffer.concat([Buffer.from([0xc0, 12, 0, type, 0, 1, 0, 0, 0, 60, 0, data.length]), data]);
function reply(host, ...records) {
  const message = Buffer.concat([dns.question(host), ...records]);
  message.writeUInt16BE(records.length, 6);
  return message;
}

test('reads CNAME answers, with and without name compression, and skips other records', () => {
  const host = 'metrics.site.test';
  const compressed = Buffer.from([1, 120, 0xc0, 20]); // "x" + pointer to "site.test"
  assert.deepEqual(dns.cnames(reply(host, record(5, wire('Track.Example')), record(1, Buffer.from([1, 2, 3, 4])), record(5, compressed))),
    ['track.example', 'x.site.test']);
  assert.deepEqual(dns.cnames(reply(host)), []);
});

test('damaged and looping replies throw instead of hanging', () => {
  const loop = reply('a.test', record(5, Buffer.from([0xc0, 36])));
  loop.writeUInt16BE(0xc000 | (loop.length - 2), loop.length - 2); // points at itself
  assert.throws(() => dns.cnames(loop));
  assert.throws(() => dns.cnames(reply('a.test', record(5, wire('b.test'))).subarray(0, 40)));
  assert.throws(() => dns.cnames(Buffer.alloc(3)));
  assert.throws(() => dns.question('a..test'));
});

test('the chosen provider, and only that one, is asked', async () => {
  for (const [id, host] of [['cloudflare', 'cloudflare-dns.com'], ['quad9', 'dns.quad9.net']]) {
    assert.equal(new URL(dns.resolver(id).secureDnsServers[0]).host, host);
    assert.equal(dns.resolver(id).secureDnsMode, 'secure');
    const asked = [];
    await dns.lookup(id, 'a.test', async url => { asked.push(new URL(url).host); return new Response(reply('a.test')); });
    assert.deepEqual(asked, [host]);
  }
  assert.deepEqual(dns.resolver('system'), { secureDnsMode: 'automatic', secureDnsServers: [] });
  for (const bad of ['', 'toString', undefined, 'https://evil.test']) assert.equal(dns.valid(bad), false);
});

test('the real providers answer', { skip: !process.env.LIVE_DNS }, async () => {
  for (const id of ['cloudflare', 'quad9', 'system']) {
    assert.ok((await dns.lookup(id, 'www.github.com', fetch)).includes('github.com'), id);
    assert.deepEqual(await dns.lookup(id, 'github.com', fetch), [], id);
  }
});
