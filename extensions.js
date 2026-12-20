// Read a manifest as data only. No path, script or HTML is sent to the UI for execution.
const fs = require('node:fs/promises');
const path = require('node:path');
const limit = 1024 * 1024;

function text(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) throw Error('Invalid manifest string');
  return value;
}

function strings(values = []) {
  if (!Array.isArray(values)) throw Error('Expected a list');
  return [...new Set(values.map(text))];
}

async function readManifest(directory) {
  const file = path.join(directory, 'manifest.json');
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.size > limit) throw Error('Invalid manifest file');
  const handle = await fs.open(file, 'r');
  let raw;
  try {
    const current = await handle.stat();
    if (!current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev ||
        current.size !== stat.size) throw Error('Manifest changed');
    const buf = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buf.length) {
      const { bytesRead } = await handle.read(buf, offset, buf.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== stat.size) throw Error('Manifest changed');
    raw = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, offset));
  } finally { await handle.close(); }
  const m = JSON.parse(raw);
  if (![2, 3].includes(m.manifest_version) || !/^\d{1,5}(\.\d{1,5}){0,3}$/.test(text(m.version))) {
    throw Error('Unsupported manifest');
  }
  const scripts = m.content_scripts === undefined ? [] : m.content_scripts;
  if (!Array.isArray(scripts)) throw Error('Invalid content scripts');
  const groups = {
    permissions: strings(m.permissions),
    host_permissions: strings(m.host_permissions),
    'content_scripts.matches': strings(scripts.flatMap(script => {
      if (!Array.isArray(script.matches)) throw Error('Missing matches');
      return strings(script.matches);
    })),
    optional_permissions: strings(m.optional_permissions),
    optional_host_permissions: strings(m.optional_host_permissions),
  };
  if (Object.values(groups).flat().length > 2000) throw Error('Too many entries');
  return { name: text(m.name), version: m.version, groups };
}

module.exports = { readManifest };
