'use strict';
// Address lookups (DNS). The chosen provider serves both ordinary lookups and
// the search for disguised trackers, so no second company sees any address.
const servers = { cloudflare: 'https://cloudflare-dns.com/dns-query', quad9: 'https://dns.quad9.net/dns-query' };
const valid = id => id === 'system' || Object.hasOwn(servers, id);
const resolver = id => id === 'system'
  ? { secureDnsMode: 'automatic', secureDnsServers: [] }
  : { secureDnsMode: 'secure', secureDnsServers: [servers[id] || servers.cloudflare] };

// RFC 1035 message asking for one CNAME record.
function question(host) {
  const labels = host.split('.').map(label => {
    const bytes = Buffer.from(label, 'ascii');
    if (!bytes.length || bytes.length > 63) throw Error('Bad host name');
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
  });
  return Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...labels, Buffer.from([0, 0, 5, 0, 1])]);
}
function name(message, start) {
  const labels = [];
  let at = start, end = 0;
  // Compression pointers can loop. A name never needs more than 128 steps.
  for (let steps = 0; steps < 128; steps++) {
    const size = message.readUInt8(at);
    if (!size) return { text: labels.join('.').toLowerCase(), end: end || at + 1 };
    if ((size & 192) === 192) {
      end ||= at + 2;
      at = message.readUInt16BE(at) & 0x3fff;
    } else {
      labels.push(message.toString('ascii', at + 1, at + 1 + size));
      at += size + 1;
    }
  }
  throw Error('Bad DNS name');
}
function cnames(message) {
  const out = [];
  let at = 12;
  for (let i = message.readUInt16BE(4); i > 0; i--) at = name(message, at).end + 4;
  for (let i = message.readUInt16BE(6); i > 0; i--) {
    at = name(message, at).end;
    if (message.readUInt16BE(at) === 5) out.push(name(message, at + 10).text);
    at += 10 + message.readUInt16BE(at + 8);
  }
  return out;
}
async function lookup(id, host, fetch) {
  if (id === 'system') {
    try { return (await require('node:dns').promises.resolveCname(host)).map(x => x.toLowerCase()); }
    catch (e) { if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return []; throw e; } // most sites have no CNAME
  }
  const reply = await fetch(servers[id] || servers.cloudflare, { method: 'POST', body: question(host),
    headers: { accept: 'application/dns-message', 'content-type': 'application/dns-message' } });
  return reply.ok ? cnames(Buffer.from(await reply.arrayBuffer())) : [];
}
module.exports = { valid, resolver, question, cnames, lookup };
