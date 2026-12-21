// An ordered list in the existing favorites store. Links keep their URL identity.
// A missing folderId means the root. Folder records never have a URL.
'use strict';
const folder = item => item.type === 'folder';
const key = item => folder(item) ? item.id : item.url;
const parent = item => item.folderId || '';
const clean = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
function address(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch { /* skip non-web links */ }
  return '';
}

function change(items, action) {
  const { op, target, folderId = '', title, url } = action;
  const folders = new Map(items.filter(folder).map(f => [f.id, f]));
  const item = items.find(f => key(f) === target);
  if (folderId && !folders.has(folderId)) return null;
  if (op === 'folder' && clean(title)) {
    return [...items, { type: 'folder', id: crypto.randomUUID(), folderId, title: clean(title) }];
  }
  if (op === 'dial-order') {
    // Replace only the first twelve link slots. Folder records, membership and the tail stay intact.
    const dials = new Map(items.filter(f => !folder(f)).slice(0, 12).map(f => [f.url, f]));
    const order = action.order;
    if (!Array.isArray(order) || order.length !== dials.size || new Set(order).size !== order.length ||
        !order.every(url => dials.has(url))) return null;
    let i = 0;
    return items.map(f => !folder(f) && i < order.length ? dials.get(order[i++]) : f);
  }
  if (op === 'order') {
    const siblings = new Map(items.filter(f => parent(f) === folderId).map(f => [key(f), f]));
    const order = action.order;
    if (!Array.isArray(order) || siblings.size !== order.length || new Set(order).size !== order.length ||
        !order.every(id => siblings.has(id))) return null;
    let i = 0;
    return items.map(f => parent(f) === folderId ? siblings.get(order[i++]) : f);
  }
  if (!item) return null;
  if (op === 'delete') {
    // Deleting a folder lifts its children one level, never discards them.
    return items.filter(f => f !== item).map(f => folder(item) && parent(f) === item.id ? { ...f, folderId: parent(item) } : f);
  }
  if (op !== 'edit' || !clean(title)) return null;
  const updated = { ...item, title: clean(title), folderId };
  if (folder(item)) {
    const seen = new Set([item.id]);
    for (let id = folderId; id; id = parent(folders.get(id))) {
      if (seen.has(id) || !folders.has(id)) return null;
      seen.add(id);
    }
  } else {
    updated.url = address(url);
    if (!updated.url || items.some(f => f !== item && !folder(f) && address(f.url) === updated.url)) return null;
    if (updated.url !== item.url) delete updated.pic;
  }
  return items.map(f => f === item ? updated : f);
}

// Resolve HTML entities, quoted and unquoted attributes, and optional end
// tags using an inert parser. No browser, resource loads or script execution.
function htmlTree(text) {
  const { parseFragment } = require('parse5');
  const root = parseFragment(text);
  const links = [];
  const label = node => (node.childNodes || []).map(n => n.nodeName === '#text' ? n.value : label(n)).join('');
  let pending = null;
  function walk(node, list) {
    if (node.tagName === 'h3') {
      pending = { type: 'folder', name: label(node), children: [] };
      list.push(pending);
      return;
    }
    if (node.tagName === 'dl') {
      if (pending) list = pending.children;
      pending = null;
    }
    if (node.tagName === 'a') {
      pending = null;
      list.push({ type: 'url', name: label(node), url: node.attrs.find(a => a.name === 'href')?.value });
      return;
    }
    for (const n of node.childNodes || []) walk(n, list);
    if (node.tagName === 'dl') pending = null;
  }
  walk(root, links);
  return links;
}

function read(text) {
  const raw = text.trimStart();
  if (raw.startsWith('{')) {
    const { roots } = JSON.parse(raw);
    if (roots && typeof roots === 'object') return Object.values(roots);
  } else if (raw.startsWith('<')) return htmlTree(raw);
  throw new Error('Unsupported bookmark format');
}

// Reuse matching destination folders on repeat imports. Dedupe URLs across
// the entire collection, including previously saved links without a slash.
function merge(items, nodes, importedName) {
  const result = items.slice();
  const urls = new Set();
  const paths = new Map();
  const pathKey = (id, name) => JSON.stringify([id, name]);
  for (const f of items) {
    if (folder(f)) paths.set(pathKey(parent(f), f.title), f);
    else urls.add(address(f.url));
  }
  const ensure = (folderId, title, imported = false) => {
    const path = pathKey(folderId, title);
    let entry = paths.get(path);
    if (!entry) {
      entry = { type: 'folder', id: crypto.randomUUID(), folderId, title };
      if (imported) entry.imported = true;
      paths.set(path, entry);
      result.push(entry);
    }
    return entry.id;
  };
  let root = '';
  if (importedName) {
    root = items.find(f => folder(f) && f.imported && !parent(f))?.id || ensure('', importedName, true);
  }
  let added = 0;
  function walk(children, folderId, depth) {
    if (depth > 256) throw new Error('Folders nested too deeply');
    for (const child of children) {
      if (!child || typeof child !== 'object') continue;
      if (child.type === 'folder' && Array.isArray(child.children)) {
        const name = clean(child.name);
        walk(child.children, name ? ensure(folderId, name, child.imported) : folderId, depth + 1);
      } else if (child.type === 'url') {
        const url = address(child.url);
        if (!url || urls.has(url)) continue;
        urls.add(url);
        result.push({ title: clean(child.name) || url, url, folderId });
        added++;
      }
    }
  }
  walk(nodes, root, 0);
  return { items: importedName && !added ? items : result, added, root };
}

function tree(items) {
  const links = new Map();
  for (const item of items) {
    if (!folder(item)) continue;
    links.set(item.id, { type: 'folder', name: item.title, imported: item.imported, children: [] });
  }
  const root = [];
  for (const item of items) {
    const list = links.get(parent(item))?.children || root;
    if (folder(item)) list.push(links.get(item.id));
    else if (address(item.url)) list.push({ type: 'url', name: item.title, url: item.url });
  }
  return root;
}

function html(items, title) {
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>' + escape(title) + '</TITLE>', '<H1>' + escape(title) + '</H1>'];
  function emit(nodes) {
    lines.push('<DL><p>');
    for (const n of nodes) {
      if (folder(n)) {
        lines.push('<DT><H3>' + escape(n.name) + '</H3>');
        emit(n.children);
      } else lines.push('<DT><A HREF="' + escape(n.url) + '">' + escape(n.name) + '</A>');
    }
    lines.push('</DL><p>');
  }
  emit(tree(items));
  return lines.join('\r\n') + '\r\n';
}

module.exports = { change, read, merge, tree, html, address };
