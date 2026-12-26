'use strict';
// Address lookups (DNS). The chosen provider serves both ordinary lookups and
// the search for disguised trackers, so no second company sees any address.
const servers = { cloudflare: 'https://cloudflare-dns.com/dns-query', quad9: 'https://dns.quad9.net/dns-query' };
const valid = id => id === 'system' || Object.hasOwn(servers, id);
const resolver = id => id === 'system'
  ? { secureDnsMode: 'automatic', secureDnsServers: [] }
  : { secureDnsMode: 'secure', secureDnsServers: [servers[id] || servers.cloudflare] };

const { domainToASCII } = require('node:url');
const MAX_MESSAGE = 65535;
const LOOKUP_TIMEOUT = 3000; // the page's existing 350 ms decision in web-session.js is unchanged
function hostname(host) {
  if (typeof host !== 'string' || /[\s\x00-\x1f\x7f/:@?#\\%]/u.test(host)) throw Error('Bad host name');
  const ascii = domainToASCII(host.replace(/\.$/, '')).toLowerCase();
  if (!ascii || ascii.length > 253 || ascii.split('.').some(l => !/^[a-z0-9_-]{1,63}$/.test(l))) throw Error('Bad host name');
  return ascii;
}

// RFC 1035 message asking for one CNAME record.
function question(host) {
  const labels = hostname(host).split('.').map(label => {
    const bytes = Buffer.from(label, 'ascii');
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
  });
  return Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...labels, Buffer.from([0, 0, 5, 0, 1])]);
}
function name(message, start) {
  const labels = [];
  let at = start, end = 0, length = 1;
  // Bounds apply before reading each label or pointer, including the final one.
  for (let steps = 0; steps < 128; steps++) {
    const size = message.readUInt8(at);
    if (!size) return { text: labels.join('.').toLowerCase(), end: end || at + 1 };
    if ((size & 192) === 192) {
      end ||= at + 2;
      const to = message.readUInt16BE(at) & 0x3fff;
      if (to < 12 || to >= at) throw Error('Bad DNS name');
      at = to;
    } else {
      length += size + 1;
      if (size > 63 || length > 255 || at + size >= message.length) throw Error('Bad DNS name');
      const label = message.subarray(at + 1, at + 1 + size);
      if (!label.every(c => c < 128) || !/^[a-z0-9_-]+$/i.test(label.toString('ascii'))) throw Error('Bad DNS name');
      labels.push(label.toString('ascii'));
      at += size + 1;
    }
  }
  throw Error('Bad DNS name');
}
function cnames(message, expectedHost) {
  if (!Buffer.isBuffer(message) || message.length < 12 || message.length > MAX_MESSAGE) throw Error('Bad DNS response');
  const flags = message.readUInt16BE(2), qd = message.readUInt16BE(4);
  if (expectedHost !== undefined && (message.readUInt16BE(0) !== 0 || !(flags & 0x8000) || flags & 0x7a00 || qd !== 1)) throw Error('Unexpected DNS response');
  let at = 12;
  for (let i = qd; i > 0; i--) {
    const q = name(message, at); at = q.end;
    if (at + 4 > message.length) throw Error('Bad DNS question');
    if (expectedHost !== undefined && (q.text !== expectedHost || message.readUInt16BE(at) !== 5 || message.readUInt16BE(at + 2) !== 1)) throw Error('Unexpected DNS question');
    at += 4;
  }
  if (expectedHost !== undefined && (flags & 15)) {
    if ((flags & 15) === 3) return []; // NXDOMAIN
    throw Error('DNS lookup failed');
  }
  const out = [], records = new Map();
  for (let i = message.readUInt16BE(6); i > 0; i--) {
    const owner = name(message, at); at = owner.end;
    if (at + 10 > message.length) throw Error('Bad DNS record');
    const type = message.readUInt16BE(at), cls = message.readUInt16BE(at + 2), end = at + 10 + message.readUInt16BE(at + 8);
    if (end > message.length) throw Error('Bad DNS record');
    if (type === 5 && cls === 1) {
      const target = name(message, at + 10);
      if (target.end !== end || !target.text) throw Error('Bad CNAME record');
      out.push(target.text);
      if (!records.has(owner.text)) records.set(owner.text, target.text);
    }
    at = end;
  }
  if (expectedHost === undefined) return out;
  const chain = [], seen = new Set([expectedHost]);
  let current = expectedHost;
  while (records.has(current) && chain.length < 4) {
    current = records.get(current);
    if (seen.has(current)) break;
    seen.add(current); chain.push(current);
  }
  return chain;
}
async function readReply(reply) {
  if (Number(reply.headers?.get('content-length')) > MAX_MESSAGE) throw Error('DNS reply too large');
  if (!reply.body?.getReader) {
    const data = Buffer.from(await reply.arrayBuffer());
    if (data.length > MAX_MESSAGE) throw Error('DNS reply too large');
    return data;
  }
  const reader = reply.body.getReader(), chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > MAX_MESSAGE) { await reader.cancel(); throw Error('DNS reply too large'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
}
async function lookup(id, host, fetch, { timeoutMs = LOOKUP_TIMEOUT } = {}) {
  if (!valid(id)) throw Error('Unknown DNS provider');
  const target = hostname(host), controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(Error('DNS lookup timed out')); }, timeoutMs);
  });
  async function ask() {
    if (id === 'system') {
      try { return (await require('node:dns').promises.resolveCname(target)).map(hostname); }
      catch (e) { if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return []; throw e; }
    }
    const reply = await fetch(servers[id], { method: 'POST', body: question(target), signal: controller.signal,
      headers: { accept: 'application/dns-message', 'content-type': 'application/dns-message' } });
    if (!reply.ok) throw Error('DNS lookup failed');
    return cnames(await readReply(reply), target);
  }
  try { return await Promise.race([ask(), timeout]); }
  finally { clearTimeout(timer); }
}
module.exports = { valid, resolver, question, cnames, lookup };
