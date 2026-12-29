// An ordered list in the existing favorites store. Links keep their URL identity.
// A missing folderId means the root. Folder records never have a URL.
'use strict';
const folder = item => item.type === 'folder';
const key = item => folder(item) ? item.id : item.url;
const parent = item => item.folderId || '';
const clean = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
// An empty list has no record to carry a preference. Remember it only for
// this particular live list until a real bookmark or folder can hold it.
const emptyRootImports = new WeakSet();
function keepRootImports(items) {
  if (!items.length) emptyRootImports.add(items);
  else if (!items.some(f => f.importToRoot)) items[0] = { ...items[0], importToRoot: true };
}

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
    const next = [...items, { type: 'folder', id: crypto.randomUUID(), folderId, title: clean(title) }];
    if (emptyRootImports.has(items)) keepRootImports(next);
    return next;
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
  // Moving a favorite must not rewrite its title, URL, or preview metadata.
  if (op === 'move') return folder(item) ? null : items.map(f => f === item ? { ...f, folderId } : f);
  if (op === 'delete') {
    // Deleting a folder lifts its children one level, never discards them.
    const next = items.filter(f => f !== item).map(f =>
      folder(item) && parent(f) === item.id ? { ...f, folderId: parent(item) } : f);
    // The automatic folder was explicitly removed. Keep that choice on a
    // surviving record, without adding a fake bookmark or an empty folder.
    if (item.imported || item.importToRoot) keepRootImports(next);
    return next;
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

class ImportError extends Error {
  constructor(code) {
    super(code === 'format' ? 'Unsupported bookmark format' : 'Damaged bookmark file');
    this.code = code;
  }
}

// Resolve HTML entities, quoted and unquoted attributes, and optional end
// tags using an inert parser. No browser, resource loads or script execution.
function htmlTree(text) {
  const { parseFragment } = require('parse5');
  let brokenRows = 0, hasList = false, hasLink = false;
  // A missing closing quote can swallow the following row, even with HTML
  // error recovery. Drop an unfinished opening tag at the next markup boundary.
  const source = text.replace(/<a(?=\s)[^<]*/gi, (part, offset) => {
    let quote = '';
    for (let i = 2; i < part.length; i++) {
      const c = part[i];
      if (quote) { if (c === quote) quote = ''; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === '>') return part;
    }
    if (offset + part.length === text.length) throw new ImportError('damaged');
    brokenRows++;
    return '';
  });
  const links = [];
  const skip = new Set(['script', 'style', 'template', 'noscript']);
  const block = new Set(['h3', 'dl', 'dt', 'dd', 'a', 'p']);
  // A malformed heading can contain the next list. Read its inline label
  // only, but still visit all following links and folders. Avoid recursive
  // traversal of arbitrarily deep markup.
  function label(node) {
    const value = [];
    const stack = [...(node.childNodes || [])].reverse();
    while (stack.length) {
      const n = stack.pop();
      if (block.has(n.tagName)) break;
      if (n.nodeName === '#text') value.push(n.value);
      else if (!skip.has(n.tagName)) {
        for (let i = n.childNodes?.length - 1; i >= 0; i--) stack.push(n.childNodes[i]);
      }
    }
    return value.join('');
  }
  // parse5 normally repairs a cut-off file. Require complete lists, while
  // allowing omitted row end tags and recoverable errors between links.
  const fragment = parseFragment(source, {
    sourceCodeLocationInfo: true,
    onParseError({ code }) {
      if (code.startsWith('eof-')) throw new ImportError('damaged');
    },
  });
  const stack = [{ node: fragment, list: links }];
  let pending = null;
  while (stack.length) {
    let { node, list } = stack.pop();
    if (!node) { pending = null; continue; }
    if (skip.has(node.tagName)) continue;
    const loc = node.sourceCodeLocation;
    if ((node.tagName === 'h3' || node.tagName === 'a') && loc?.endOffset === source.length && !loc.endTag) {
      throw new ImportError('damaged');
    }
    if (node.tagName === 'h3') {
      pending = { type: 'folder', name: label(node), children: [] };
      list.push(pending);
    } else if (node.tagName === 'dl') {
      if (!loc?.endTag) throw new ImportError('damaged');
      hasList = true;
      if (pending) list = pending.children;
      pending = null;
      stack.push({}); // clear any unused heading at the end of this list
    } else if (node.tagName === 'a') {
      pending = null;
      const url = node.attrs.find(a => a.name === 'href')?.value;
      if (url) {
        hasLink = true;
        list.push({ type: 'url', name: label(node), url });
      } else brokenRows++;
    }
    for (let i = node.childNodes?.length - 1; i >= 0; i--)
      stack.push({ node: node.childNodes[i], list });
  }
  if (!hasLink && brokenRows) throw new ImportError('damaged');
  if (!hasList && !hasLink) {
    throw new ImportError(/<!doctype\s+netscape-bookmark|<dt\b/i.test(text) ? 'damaged' : 'format');
  }
  Object.defineProperty(links, 'brokenRows', { value: brokenRows });
  return links;
}

function read(text) {
  // Also check the bytes read in case the file grew after the IPC stat.
  if (Buffer.byteLength(text, 'utf8') > 64 * 1024 * 1024) throw new RangeError('Bookmark import exceeds 64 MiB');
  const raw = text.trimStart();
  if (raw.startsWith('{') || raw.startsWith('[')) {
    let data;
    try { data = JSON.parse(raw); }
    catch { throw new ImportError('damaged'); }
    if (!Object.hasOwn(data, 'roots')) throw new ImportError('format');
    const { roots } = data;
    if (!roots || typeof roots !== 'object' || Array.isArray(roots)) throw new ImportError('damaged');
    return Object.values(roots);
  }
  if (/<(?:!doctype\s+netscape-bookmark|(?:dl|dt|h3|a)\b)/i.test(raw)) return htmlTree(raw);
  throw new ImportError('format');
}

// Reuse matching destination folders on repeat imports. Dedupe URLs across
// the entire collection, including previously saved links without a slash.
function merge(items, nodes, importedName) {
  const result = items.slice();
  const urls = new Set();
  const paths = new Map();
  const occurrences = new Map();
  const pathKey = (id, name) => JSON.stringify([id, name]);
  for (const f of items) {
    if (folder(f)) {
      const path = pathKey(parent(f), f.title);
      if (!paths.has(path)) paths.set(path, []);
      paths.get(path).push(f);
    } else urls.add(address(f.url));
  }
  const ensure = (folderId, title, imported = false) => {
    const path = pathKey(folderId, title);
    // A browser can have several siblings with the same name. Pair up
    // equal-name siblings by occurrence in file order, not name alone.
    const ordinal = occurrences.get(path) || 0;
    occurrences.set(path, ordinal + 1);
    let matches = paths.get(path);
    if (!matches) paths.set(path, matches = []);
    let entry = matches[ordinal];
    if (!entry) {
      entry = { type: 'folder', id: crypto.randomUUID(), folderId, title };
      if (imported) entry.imported = true;
      matches.push(entry);
      result.push(entry);
    }
    return entry.id;
  };
  let root = '';
  if (importedName && !emptyRootImports.has(items) && !items.some(f => f.importToRoot)) {
    root = items.find(f => folder(f) && f.imported && !parent(f))?.id || ensure('', importedName, true);
  }
  let added = 0, foldersAdded = 0;
  const summary = { added: 0, foldersAdded: 0, same: 0, different: 0, invalid: nodes.brokenRows || 0 };
  const existingLinks = new Map(items.filter(f => !folder(f)).map(f => [address(f.url), f]));
  const importTitle = value => String(value || '').replace(/\s+/g, ' ').trim();
  const fresh = new Set(), needed = new Set(); // new folders, and those that hold something new or are empty in the file too
  function walk(children, folderId, depth) {
    let useful = !children.length;
    if (depth > 256) throw new Error('Folders nested too deeply');
    for (const child of children) {
      if (!child || typeof child !== 'object') { summary.invalid++; continue; }
      if (child.type === 'folder' && Array.isArray(child.children)) {
        const name = importedName ? importTitle(child.name) : clean(child.name);
        if (!name || name.length > 200) { summary.invalid++; if (walk(child.children, folderId, depth + 1) && child.children.length) useful = true; continue; }
        const count = result.length;
        const id = ensure(folderId, name, !importedName && child.imported);
        if (result.length > count) { foldersAdded++; fresh.add(id); } else summary.same++;
        if (walk(child.children, id, depth + 1)) { needed.add(id); useful = true; }
      } else if (child.type === 'url') {
        const url = address(child.url);
        if (!url) { summary.invalid++; continue; }
        const title = (importedName ? importTitle(child.name) : clean(child.name)) || url;
        if (importedName && title.length > 200) { summary.invalid++; continue; }
        if (urls.has(url)) {
          const old = existingLinks.get(url);
          summary[old && old.title === title && parent(old) === folderId ? 'same' : 'different']++;
          continue;
        }
        urls.add(url);
        const item = { title, url, folderId };
        result.push(item); existingLinks.set(url,item);
        added++; useful = true;
      } else summary.invalid++;
    }
    return useful;
  }
  walk(nodes, root, 0);
  // Every link of it is somewhere else already: no empty copy of the folder
  if (importedName) for (let i = result.length - 1; i >= 0; i--) {
    if (fresh.has(result[i].id) && !needed.has(result[i].id)) { result.splice(i, 1); foldersAdded--; }
  }
  summary.added = added; summary.foldersAdded = foldersAdded;
  if (importedName && !added && !foldersAdded) return { items, added, root: items.some(f => f.id === root) ? root : '', summary };
  if (emptyRootImports.has(items)) keepRootImports(result);
  return { items: result, added, root, summary };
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
  // Keep the next sibling for each open list without using the JS call stack.
  const stack = [tree(items).values()];
  lines.push('<DL><p>');
  while (stack.length) {
    const { value: n, done } = stack.at(-1).next();
    if (done) {
      lines.push('</DL><p>');
      stack.pop();
    } else if (folder(n)) {
      lines.push('<DT><H3>' + escape(n.name) + '</H3>', '<DL><p>');
      stack.push(n.children.values());
    } else lines.push('<DT><A HREF="' + escape(n.url) + '">' + escape(n.name) + '</A>');
  }
  return lines.join('\r\n') + '\r\n';
}

module.exports = { change, read, merge, tree, html, address, ImportError };
